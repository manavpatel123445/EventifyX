/**
 * Needs a MongoDB replica set that may be emptied:
 *   MONGODB_TEST_URL="mongodb://127.0.0.1:27017/eventifyx_test?replicaSet=rs0" npm test
 */
import assert from "node:assert/strict";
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
const buy = (event, tickets, u) => api.post("/api/payments/create-checkout-session").set(u ? bearer(u) : {}).send({ eventId: event._id, tickets, buyerDetails: { name: "Asha", email: "Asha@Example.com" } });
const hook = (session, id = "evt_1") => {
  const body = JSON.stringify({ id, object: "event", type: "checkout.session.completed", data: { object: { payment_status: "paid", payment_intent: null, ...session } } });
  return api.post("/api/payments/webhook").set("Content-Type", "application/json").set("stripe-signature", Stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_test" })).send(body);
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
