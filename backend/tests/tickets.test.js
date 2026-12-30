/**
 * Needs a MongoDB replica set that may be emptied:
 *   MONGODB_TEST_URL="mongodb://127.0.0.1:27017/eventifyx_test?replicaSet=rs0" npm test
 */
import assert from "node:assert/strict";
import net from "node:net";
import { after, before, test } from "node:test";

const url = process.env.MONGODB_TEST_URL;
const skip = !url && "MONGODB_TEST_URL is not set";
if (url && !/_test(\?|$)/.test(url)) throw new Error("The name of the test database must end with _test, because it is emptied");
Object.assign(process.env, { JWT_SECRET: "test", JWT_REFRESH_SECRET: "test2", STRIPE_SECRET_KEY: "sk_test_none", STRIPE_WEBHOOK_SECRET: "whsec_test", CLIENT_URL: "http://site.test" });

const { default: mongoose } = await import("mongoose");
const { default: request } = await import("supertest");
const { default: Stripe } = await import("stripe");
const { default: jwt } = await import("jsonwebtoken");
const { default: app } = await import("../utils/app.js");
const [User, Event, Category, Payment, Ticket] = await Promise.all(["User", "Event", "Category", "payment", "Ticket"].map(async (m) => (await import(`../models/${m}.js`)).default));
const { stripe } = await import("../config/stripe.js");
const { completePayment, cleanupExpiredReservations, retryRefunds } = await import("../services/booking.js");
const { sendReminders } = await import("../utils/eventScheduler.js");
const { canSendMail, sendMail, trySend } = await import("../utils/mail.js");
const { ticketLetter } = await import("../utils/letters.js");
const { statusAt } = await import("../utils/eventScheduler.js");

const api = request(app);
const bearer = (u) => ({ Authorization: `Bearer ${jwt.sign({ id: u._id }, "test")}` });
const soon = new Date(Date.now() + 9 * 864e5);
let admin, host, other, guest, kind;
const makeEvent = (x = {}) =>
  Event.create({
    title: "Test night", description: "A night for tests", category: kind._id, startDate: soon, endDate: soon, startTime: "19:00", endTime: "22:00",
    venue: { name: "Hall", address: "Street 1", city: "Pune (West)", state: "MH", capacity: 50 },
    ticketPricing: [{ type: "regular", price: 500, quantity: 10 }, { type: "vip", price: 900, quantity: 2 }], eventManager: host._id, approvedBy: admin._id, ...x,
  });
let buyers = 0;
const buy = (event, tickets, u) => api.post("/api/payments/create-checkout-session").set("X-Forwarded-For", `10.0.0.${++buyers}`).set(u ? bearer(u) : {}).send({ eventId: event._id, tickets, buyerDetails: { name: "Asha", email: "Asha@Example.com" } });
const hook = (session, id = "evt_1") => {
  const body = JSON.stringify({ id, object: "event", type: "checkout.session.completed", data: { object: { payment_status: "paid", payment_intent: null, ...session } } });
  return api.post("/api/payments/webhook").set("Content-Type", "application/json").set("stripe-signature", Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_test" })).send(body);
};

/* A Stripe that only remembers what we asked it */
const shop = { made: [], ended: [], refunds: [], refundFails: false };
stripe.checkout.sessions.create = async (x) => (shop.made.push(x), { id: `cs_fake_${shop.made.length}`, url: "http://stripe.test/pay" });
stripe.checkout.sessions.expire = async (id) => shop.ended.push(id);
stripe.checkout.sessions.retrieve = async (id) => ({ id, payment_status: "unpaid" });
stripe.paymentIntents.retrieve = async () => ({});
stripe.refunds.create = async (x, o) => {
  if (shop.refundFails) throw new Error("Stripe is away");
  shop.refunds.push([x.payment_intent, o.idempotencyKey]);
  return { id: `re_${shop.refunds.length}` };
};

/* A small mail server on this computer */
const inbox = [];
const post = net.createServer((c) => {
  let mail = null;
  c.write("220 test\r\n");
  c.on("error", () => {});
  c.on("data", (d) => {
    const s = d.toString();
    if (mail !== null) {
      mail += s;
      if (/\r\n\.\r\n$/.test(mail)) (inbox.push(mail), (mail = null), c.write("250 ok\r\n"));
    } else if (/^EHLO/i.test(s)) c.write("250-test\r\n250 AUTH PLAIN\r\n");
    else if (/^AUTH/i.test(s)) c.write("235 ok\r\n");
    else if (/^DATA/i.test(s)) ((mail = ""), c.write("354 go\r\n"));
    else if (/^QUIT/i.test(s)) c.end("221 bye\r\n");
    else c.write("250 ok\r\n");
  });
});
const withMail = async (work) => {
  await new Promise((r) => post.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(post.address().port), SMTP_USER: "tickets@site.test", SMTP_PASS: "test" });
  try {
    await work();
  } finally {
    for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"]) delete process.env[k];
    await new Promise((r) => post.close(r));
  }
};
const letterTo = async (n) => {
  for (let i = 0; i < 100 && inbox.length < n; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(inbox.length, n);
  return inbox.at(-1);
};

before(async () => {
  if (!url) return;
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const person = (name, role) => User.create({ name, email: `${name}@test.dev`, password: "secret1", role });
  [admin, host, other, guest] = await Promise.all([person("admin", "admin"), person("host", "event_manager"), person("other", "event_manager"), person("asha", "user")]);
  kind = await Category.create({ name: "Arts" });
});
after(() => mongoose.disconnect());

test("free tickets are given at once, with a QR code each", { skip }, async () => {
  const event = await makeEvent({ ticketPricing: [{ type: "regular", price: 0, quantity: 3 }] });
  const res = await buy(event, [{ type: "regular", quantity: 2 }], guest);
  assert.equal(res.status, 200);
  assert.match(res.body.url, /^http:\/\/site\.test\/checkout-success\?session_id=free_/);
  const tickets = await api.get(`/api/payments/tickets/session/${res.body.id}`).set(bearer(guest));
  assert.equal(tickets.body.length, 2);
  assert.match(tickets.body[0].qrCode, /^data:image\/png/);
  assert.equal(tickets.body[0].event.startTime, "19:00");
  assert.equal((await Event.findById(event._id)).ticketPricing[0].sold, 2);
  assert.equal((await buy(event, [{ type: "regular", quantity: 2 }])).status, 409);
});

test("bad orders are refused", { skip }, async () => {
  const event = await makeEvent();
  for (const tickets of [[{ type: "regular", quantity: -1 }], [{ type: "regular", quantity: 1.5 }], [{ type: "gold", quantity: 1 }], [{ type: "vip", quantity: 2 }, { type: "vip", quantity: 1 }], [{ type: "regular", quantity: 10 }, { type: "vip", quantity: 3 }], []])
    assert.ok([400, 409].includes((await buy(event, tickets)).status), JSON.stringify(tickets));
  assert.equal((await buy(await makeEvent({ status: "cancelled" }), [{ type: "regular", quantity: 1 }])).status, 400);
});

test("a paid checkout makes the tickets one time only, also after the reservation expired", { skip }, async () => {
  const event = await makeEvent();
  await Payment.create({ user: guest._id, event: event._id, stripeSessionId: "cs_1", idempotencyKey: "cs_1", amount: 1900, status: "expired", metadata: { reservedTickets: [{ type: "regular", quantity: 2, price: 500 }, { type: "vip", quantity: 1, price: 900 }] } });
  assert.deepEqual((await Promise.all([hook({ id: "cs_1" }), hook({ id: "cs_1" }, "evt_2")])).map((r) => r.status), [200, 200]);
  assert.equal((await hook({ id: "cs_1" })).status, 200);
  assert.equal(await Ticket.countDocuments({ event: event._id }), 3);
  const now = await Event.findById(event._id);
  assert.deepEqual([now.totalRevenue, now.totalBookings, now.ticketPricing[0].sold, now.ticketPricing[1].sold], [1900, 3, 2, 1]);
});

test("Stripe can try again after a failure", { skip }, async () => {
  assert.equal((await hook({ id: "cs_late" }, "evt_late")).status, 500);
  const event = await makeEvent();
  await Payment.create({ event: event._id, stripeSessionId: "cs_late", idempotencyKey: "cs_late", amount: 500, status: "reserved", metadata: { reservedTickets: [{ type: "regular", quantity: 1, price: 500 }] } });
  assert.equal((await hook({ id: "cs_late" }, "evt_late")).status, 200);
  assert.equal(await Ticket.countDocuments({ event: event._id }), 1);
});

test("a host sees only their own payments, and nobody sees password hashes", { skip }, async () => {
  const mine = await api.get("/api/payments/logs").set(bearer(host));
  assert.ok(mine.body.data.length > 0);
  assert.equal((await api.get("/api/payments/logs").set(bearer(other))).body.data.length, 0);
  const all = await api.get("/api/payments/logs?status=succeeded").set(bearer(admin));
  assert.ok(all.body.data.length > 0);
  assert.doesNotMatch(JSON.stringify(all.body), /password|\$2[aby]\$/);
});

test("a host cannot change how many tickets are sold", { skip }, async () => {
  const event = await makeEvent({ ticketPricing: [{ type: "regular", price: 500, quantity: 10, sold: 4 }] });
  const put = (ticketPricing) => api.put(`/api/events/${event._id}`).set(bearer(host)).send({ ticketPricing });
  assert.equal((await put([{ type: "regular", price: 600, quantity: 20, sold: 0 }])).body.data.ticketPricing[0].sold, 4);
  assert.equal((await put([{ type: "regular", price: 600, quantity: 3 }])).status, 400);
  assert.equal((await put([{ type: "vip", price: 600, quantity: 3 }])).status, 400);
  assert.equal((await api.put(`/api/events/${event._id}`).set(bearer(host)).send({ startTime: "23:00" })).status, 400);
  assert.equal((await api.put(`/api/events/${event._id}`).set(bearer(other)).send({ title: "Mine now" })).status, 404);
});

test("the public event page does not show the email of the host", { skip }, async () => {
  const event = await makeEvent();
  const res = await api.get(`/api/events/${event.slug}`);
  assert.equal(res.body.data.eventManager.name, "host");
  assert.doesNotMatch(JSON.stringify(res.body), /@test\.dev/);
  assert.equal((await api.get("/api/events?city=Pune%20(West)")).status, 200);
  assert.equal((await api.get("/api/events?city=((")).status, 200);
});

test("an admin can change and delete kinds of events", { skip }, async () => {
  const made = await api.post("/api/admin/categories").set(bearer(admin)).send({ name: "Art" });
  assert.equal(made.status, 201, "Art and Arts are different");
  const path = `/api/admin/categories/${made.body.data._id}`;
  assert.equal((await api.put(path).set(bearer(admin)).send({ name: "Painting" })).body.data.name, "Painting");
  assert.equal((await api.delete(path).set(bearer(admin))).status, 200);
  assert.equal((await api.delete(`/api/admin/categories/${kind._id}`).set(bearer(admin))).status, 400);
});

test("login takes only text, and people cannot change their own role", { skip }, async () => {
  assert.equal((await api.post("/api/auth/login").send({ email: { $ne: null }, password: "secret1" })).status, 400);
  assert.equal((await api.post("/api/auth/register").send({ name: "Al", email: "al@test.dev", password: "secret1" })).status, 400);
  assert.equal((await api.post("/api/auth/login").send({ email: "ASHA@test.dev", password: "secret1" })).status, 200);
  assert.equal((await api.post("/api/auth/forgot-password").send({ email: "asha@test.dev" })).status, 503);
  const res = await api.put("/api/users/me").set(bearer(guest)).send({ name: "Asha P", role: "admin", email: "host@test.dev" });
  assert.deepEqual([res.body.user.name, res.body.user.role, res.body.user.email], ["Asha P", "user", "asha@test.dev"]);
});

test("people can save an event, and it counts one time only", { skip }, async () => {
  const event = await makeEvent();
  const path = `/api/users/me/saved/${event._id}`;
  assert.equal((await api.put(path)).status, 401);
  await Promise.all([api.put(path).set(bearer(guest)), api.put(path).set(bearer(guest))]);
  assert.deepEqual((await api.get("/api/users/me/saved").set(bearer(guest))).body.data, [String(event._id)]);
  assert.equal((await Event.findById(event._id)).saves, 1);
  await api.delete(path).set(bearer(guest));
  await api.delete(path).set(bearer(guest));
  assert.equal((await Event.findById(event._id)).saves, 0);
  assert.equal((await api.put("/api/users/me/saved/nothing").set(bearer(guest))).status, 404);
});

test("language, age and notes go from the request to the event", { skip }, async () => {
  const body = { title: "Kite night", description: "Kites with small lights", category: kind._id, startDate: soon, endDate: soon, startTime: "18:00", endTime: "21:00", venue: { name: "Park", address: "Road 1", city: "Surat", state: "GJ", capacity: 20 }, ticketPricing: [{ type: "regular", price: 0, quantity: 5 }], spoken: "Gujarati", minAge: 8, goodToKnow: ["Bring a jacket"] };
  const sent = await api.post("/api/events/request").set(bearer(guest)).send(body);
  assert.equal(sent.status, 201);
  assert.equal((await api.post("/api/events/request").set(bearer(guest)).send({ ...body, goodToKnow: Array(9).fill("x") })).status, 400);
  await api.post(`/api/events/admin/requests/${sent.body.data._id}/approve`).set(bearer(admin)).send({});
  const event = await Event.findOne({ title: "Kite night" });
  assert.deepEqual([event.spoken, event.minAge, [...event.goodToKnow]], ["Gujarati", 8, ["Bring a jacket"]]);
  const changed = await api.put(`/api/events/${event._id}`).set(bearer(await User.findById(guest._id))).send({ minAge: 10, goodToKnow: [] });
  assert.deepEqual([changed.body.data.minAge, changed.body.data.goodToKnow], [10, []]);
});

test("events start and end in the time of India", () => {
  const e = { startDate: new Date("2027-01-05T00:00:00Z"), endDate: new Date("2027-01-05T00:00:00Z"), startTime: "19:00", endTime: "22:00" };
  assert.equal(statusAt(e, new Date("2027-01-05T13:00:00Z")), "upcoming");
  assert.equal(statusAt(e, new Date("2027-01-05T13:31:00Z")), "ongoing");
  assert.equal(statusAt(e, new Date("2027-01-05T16:31:00Z")), "completed");
});

test("two buyers cannot pay for the same last ticket", { skip }, async () => {
  const event = await makeEvent({ ticketPricing: [{ type: "vip", price: 900, quantity: 1 }] });
  const both = await Promise.all([1, 2, 3, 4].map(() => buy(event, [{ type: "vip", quantity: 1 }])));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409, 409, 409]);
  assert.match(both.find((r) => r.status === 409).body.message, /Somebody is paying for the last VIP tickets/);
  assert.ok(shop.made.at(-1).expires_at * 1000 - Date.now() >= 30 * 60_000, "Stripe wants 30 minutes or more");

  const first = both.find((r) => r.status === 200).body.id;
  const again = await api.post("/api/payments/create-checkout-session").send({ eventId: event._id, tickets: [{ type: "vip", quantity: 1 }], buyerDetails: { name: "Asha", email: "asha@test.dev" }, instead: first });
  assert.equal(again.status, 200, "your own first order does not block you");
  assert.deepEqual(shop.ended.at(-1), first);
  assert.equal((await api.post(`/api/payments/session/${again.body.id}/release`)).body.released, true);
  assert.equal((await api.post(`/api/payments/session/${again.body.id}/release`)).body.released, false);

  const third = (await buy(event, [{ type: "vip", quantity: 1 }])).body.id;
  await Payment.updateOne({ stripeSessionId: third }, { holdUntil: new Date(Date.now() - 1000) });
  assert.equal((await buy(event, [{ type: "vip", quantity: 1 }])).status, 200, "a hold ends by itself");
  await cleanupExpiredReservations();
  assert.equal((await Payment.findOne({ stripeSessionId: third })).status, "expired");
});

test("a paid order cannot be released", { skip }, async () => {
  const event = await makeEvent();
  const { id } = (await buy(event, [{ type: "regular", quantity: 1 }])).body;
  assert.equal((await hook({ id }, "evt_paid")).status, 200);
  const stop = (await api.post(`/api/payments/session/${id}/release`)).body;
  assert.deepEqual([stop.released, stop.paid], [false, true]);
  assert.equal(await Ticket.countDocuments({ event: event._id, status: "active" }), 1);
});

test("a cancelled event gives the money back, one time, and tries again when Stripe is away", { skip }, async () => {
  const event = await makeEvent();
  const ids = [];
  for (const n of [1, 2]) {
    const { id } = (await buy(event, [{ type: "regular", quantity: n }])).body;
    await hook({ id, payment_intent: `pi_${n}` }, `evt_c${n}`);
    ids.push(id);
  }
  const late = (await buy(event, [{ type: "vip", quantity: 1 }])).body.id;
  assert.equal((await api.patch(`/api/events/${event._id}/cancel`).set(bearer(other)).send({})).status, 400);
  assert.equal((await api.patch(`/api/events/admin/${event._id}/soft-delete?force=true`).set(bearer(admin))).status, 400, "removing would forget the buyers");

  shop.refundFails = true;
  const res = await api.patch(`/api/events/${event._id}/cancel`).set(bearer(host)).send({ reason: "The hall is closed" });
  assert.deepEqual([res.status, res.body.data.refunded, res.body.data.waiting], [200, 0, 2]);
  assert.equal(await Ticket.countDocuments({ event: event._id, status: "active" }), 0);
  shop.refundFails = false;
  await retryRefunds();
  await retryRefunds();
  assert.deepEqual(shop.refunds.map((r) => r[0]).sort(), ["pi_1", "pi_2"]);
  assert.equal(await Ticket.countDocuments({ event: event._id, status: "refunded" }), 3);
  assert.equal((await Event.findById(event._id)).totalRevenue, 0);
  assert.equal((await Payment.findOne({ stripeSessionId: late })).status, "cancelled");

  await Payment.updateOne({ stripeSessionId: late }, { status: "expired" });
  await completePayment(late, { paymentIntentId: "pi_late" });
  assert.equal((await Payment.findOne({ stripeSessionId: late })).status, "refunded", "paid in the last second");
});

test("the door lets each ticket in one time", { skip }, async () => {
  const event = await makeEvent({ ticketPricing: [{ type: "regular", price: 0, quantity: 5 }] });
  const { id } = (await buy(event, [{ type: "regular", quantity: 2 }])).body;
  const [a, b] = (await api.get(`/api/payments/tickets/session/${id}`)).body;
  assert.match(a.code, /^[2-9A-HJ-NP-Z]{8}$/);
  const door = (code, u = host, e = event) => api.post(`/api/events/${e._id}/check-in`).set(bearer(u)).send({ code });
  assert.equal((await door(a.code, other)).status, 404);
  assert.equal((await door(a.code, await User.create({ name: "Visitor", email: "visitor@test.dev", password: "secret1" }))).status, 403);
  const scans = await Promise.all([door(a.code), door(a.code)]);
  assert.deepEqual(scans.map((r) => r.body.data.result).sort(), ["ok", "used"]);
  assert.equal(scans[0].body.data.ticket.name, "Asha");
  assert.equal((await door(`${b.code.slice(0, 4)}-${b.code.slice(4)}`.toLowerCase(), admin)).body.data.result, "ok");
  assert.equal((await door("HELLO")).body.data.result, "unknown");
  assert.equal((await door({ $ne: null })).body.data.result, "unknown");
  assert.equal((await door(a.code, host, await makeEvent())).body.data.result, "other");
  assert.equal((await api.get(`/api/events/${event._id}/guests`).set(bearer(host))).body.data.inside, 2);
  assert.equal((await api.delete(`/api/events/${event._id}/check-in/${a._id}`).set(bearer(host))).status, 200);
  assert.equal((await api.get(`/api/events/${event._id}/guests`).set(bearer(host))).body.data.inside, 1);
  await Ticket.updateOne({ _id: a._id }, { $unset: { code: 1 }, $set: { metadata: { ticketId: "old_regular_1" } } });
  assert.equal((await door(JSON.stringify({ ticketId: "old_regular_1", type: "regular" }))).body.data.result, "ok", "older tickets still work");
});

test("an account with the email of a guest does not get the tickets of this guest", { skip }, async () => {
  const event = await makeEvent({ ticketPricing: [{ type: "regular", price: 0, quantity: 5 }] });
  const { id } = (await buy(event, [{ type: "regular", quantity: 1 }])).body;
  const thief = (await api.post("/api/auth/register").send({ name: "Thief", email: "asha@example.com", password: "secret1" })).body.accessToken;
  const as = { Authorization: `Bearer ${thief}` };
  assert.equal((await api.get("/api/payments/tickets").set(as)).body.length, 0);
  const mine = () => api.get("/api/payments/tickets").set(bearer(guest));
  const had = (await mine()).body.length;
  assert.equal((await api.post(`/api/payments/tickets/session/${id}/claim`).set(bearer(guest))).status, 200);
  assert.equal((await mine()).body.length, had + 1);
  assert.equal((await api.post(`/api/payments/tickets/session/${id}/claim`).set(as)).status, 404);
  assert.doesNotMatch(JSON.stringify((await api.get(`/api/payments/tickets/session/${id}`)).body), /example\.com|test\.dev/);
});

test("a new password stops all older logins", { skip }, async () => {
  const u = await User.create({ name: "Mira", email: "mira@test.dev", password: "secret1" });
  const old = { Authorization: `Bearer ${jwt.sign({ id: u._id, iat: Math.floor(Date.now() / 1000) - 60 }, "test")}` };
  assert.equal((await api.get("/api/users/me").set(old)).status, 200);
  const res = await api.patch("/api/users/me/change-password").set(old).send({ currentPassword: "secret1", newPassword: "secret2" });
  assert.equal((await api.get("/api/users/me").set(old)).status, 401);
  assert.equal((await api.get("/api/users/me").set({ Authorization: `Bearer ${res.body.accessToken}` })).status, 200);
  assert.equal((await api.post("/api/auth/refresh").send({ refreshToken: res.body.refreshToken })).status, 200);
  assert.equal((await api.post("/api/auth/refresh").send({ refreshToken: jwt.sign({ id: u._id, iat: 1000 }, "test2", { expiresIn: "99y" }) })).status, 401);
});

test("an event may end after midnight on the next day", { skip }, async () => {
  const next = new Date(soon.getTime() + 864e5);
  assert.equal((await makeEvent({ startTime: "21:00", endTime: "02:00", endDate: next })).endTime, "02:00");
  await assert.rejects(makeEvent({ startTime: "21:00", endTime: "02:00" }), /End time/);
});

test("buyers get their tickets, news and a reminder by email", { skip }, () =>
  withMail(async () => {
    const event = await makeEvent({ title: "Mail <night>", startDate: new Date(Date.now() + 864e5), endDate: new Date(Date.now() + 864e5), ticketPricing: [{ type: "regular", price: 0, quantity: 5 }] });
    const { id } = (await buy(event, [{ type: "regular", quantity: 1 }])).body;
    const ticket = await letterTo(1);
    assert.match(ticket, /To: asha@example\.com/);
    assert.match(ticket, /Content-Id: <ticket0>/i);
    assert.match(ticket, /Mail &#60;night&#62;/, "titles cannot put HTML into the email");

    await api.put(`/api/events/${event._id}`).set(bearer(host)).send({ startTime: "18:00" });
    assert.match(await letterTo(2), /new day, time or place/);
    await api.put(`/api/events/${event._id}`).set(bearer(host)).send({ minAge: 12 });

    await Payment.updateOne({ stripeSessionId: id }, { completedAt: new Date(Date.now() - 3 * 864e5) });
    await sendReminders();
    await sendReminders();
    assert.match(await letterTo(3), /Subject: Tomorrow:/);

    assert.equal((await api.post("/api/payments/tickets/send").send({ email: "ASHA@example.com" })).status, 200);
    assert.match((await letterTo(4)).replace(/=\r\n/g, ""), /Your tickets on EventifyX[\s\S]*<a href=3D"http:\/\/site\.test\/checkout-success\?session_id=3Dfree_[\w-]+"/);
    assert.equal((await api.post("/api/payments/tickets/send").send({ email: "nobody@example.com" })).status, 200);

    await api.patch(`/api/events/${event._id}/cancel`).set(bearer(admin)).send({ reason: "Rain" });
    assert.match(await letterTo(5), /is cancelled/);
    assert.match(inbox.at(-1), /Rain/);
  }));

test("emails can go through Brevo, without SMTP", async () => {
  const real = globalThis.fetch;
  const sent = [];
  let status = 201;
  globalThis.fetch = async (url, o) => (sent.push({ url, key: o.headers["api-key"], ...JSON.parse(o.body) }), Response.json(status === 201 ? { messageId: "<1>" } : { code: "unauthorized", message: "Key not found" }, { status }));
  try {
    process.env.BREVO_API_KEY = "test-key";
    assert.equal(canSendMail(), false, "MAIL_FROM is missing");
    process.env.MAIL_FROM = "EventifyX <tickets@site.test>";
    const event = { title: "Mail <night>", startDate: soon, startTime: "19:00", venue: { name: "Hall", address: "Street 1", city: "Pune" } };
    const payment = { amount: 100, stripeSessionId: "cs_1", metadata: { buyerDetails: { name: "Asha", email: "asha@example.com" } } };
    assert.equal(await trySend(ticketLetter(payment, event, [{ type: "vip", code: "K7QX4MPA", qrCode: "data:image/png;base64,QUJD" }])), true);
    const [m] = sent;
    assert.deepEqual([m.url, m.key], ["https://api.brevo.com/v3/smtp/email", "test-key"]);
    assert.deepEqual([m.sender, m.replyTo, m.to], [{ name: "EventifyX", email: "tickets@site.test" }, { name: "EventifyX", email: "tickets@site.test" }, [{ email: "asha@example.com" }]]);
    assert.deepEqual(m.attachment, [{ name: "ticket-K7QX-4MPA.png", content: "QUJD" }]);
    assert.match(m.htmlContent, /The QR code is in the file ticket-K7QX-4MPA\.png/);
    assert.doesNotMatch(m.htmlContent, /cid:/);
    await sendMail({ to: "asha@example.com", subject: "New password", text: "Open this link" });
    assert.deepEqual([sent[1].textContent, sent[1].sender.email], ["Open this link", "tickets@site.test"]);
    status = 401;
    assert.equal(await trySend({ to: "asha@example.com", subject: "x", text: "x" }), false, "a problem does not stop the order");
    await assert.rejects(sendMail({ to: "asha@example.com", subject: "x", text: "x" }), /Brevo 401: Key not found/);
  } finally {
    globalThis.fetch = real;
    delete process.env.BREVO_API_KEY;
    delete process.env.MAIL_FROM;
  }
});

test("the health page says what is set up, and shows no key", async () => {
  const before = { key: process.env.STRIPE_SECRET_KEY, hook: process.env.STRIPE_WEBHOOK_SECRET };
  Object.assign(process.env, { STRIPE_SECRET_KEY: "sk_test_abc123", STRIPE_WEBHOOK_SECRET: "whsec_abc123" });
  try {
    const { body } = await api.get("/health");
    assert.deepEqual(body.setup, { payments: "test", paymentMessages: true, emails: "missing", website: "http://site.test" });
    assert.doesNotMatch(JSON.stringify(body), /abc123/);
  } finally {
    for (const [k, v] of [["STRIPE_SECRET_KEY", before.key], ["STRIPE_WEBHOOK_SECRET", before.hook]]) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
});

test("other websites cannot use the API from a browser", async () => {
  const from = async (origin) => (await api.get("/health").set("Origin", origin)).headers["access-control-allow-origin"];
  assert.equal(await from("https://localhost.evil.com"), undefined);
  assert.equal(await from("https://other-site.vercel.app"), undefined);
  assert.equal(await from("https://eventify-x-wqka.vercel.app"), "https://eventify-x-wqka.vercel.app");
  assert.equal(await from("http://localhost:5175"), "http://localhost:5175");
  assert.equal((await api.get("/api/nothing")).status, 404);
});
