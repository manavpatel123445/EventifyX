/** The words of all emails about events and tickets. */
import { showCode } from "./code.js";

const TYPE_NAMES = { early_bird: "Early bird", regular: "Regular", premium: "Premium", vip: "VIP" };
export const typeName = (t) => TYPE_NAMES[t] || t;
export const siteUrl = () => (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
export const ticketsUrl = (payment) => `${siteUrl()}/checkout-success?session_id=${payment.stripeSessionId}`;

const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Our own links in a line can be pressed. Words of a host stay plain words. */
const withLinks = (s) => safe(s).split(`${siteUrl()}/checkout-success`).join("\n").replace(/\n(\S*)/g, (_, rest) => `<br><a href="${siteUrl()}/checkout-success${rest}" style="color:#1c1014">Open these tickets</a>`);
const day = (d) => new Date(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: process.env.EVENT_TIME_ZONE || "Asia/Kolkata" });
const facts = (e) => [`${day(e.startDate)}, ${e.startTime}`, `${e.venue.name}, ${e.venue.address}, ${e.venue.city}`];
const money = (n) => `₹${n.toLocaleString("en-IN")}`;

const letter = ({ to, name, subject, lines, link, after = "", attachments }) => {
  const hello = name ? `Hello ${name},` : "Hello,";
  return {
    to,
    subject,
    text: [hello, "", ...lines, ...(link ? ["", `${link[0]}: ${link[1]}`] : []), "", "EventifyX"].join("\n"),
    html: `<div style="font:16px/1.5 Arial,sans-serif;color:#1c1014;max-width:560px"><p>${safe(hello)}</p>${lines.map((l) => `<p style="margin:0 0 8px">${withLinks(l)}</p>`).join("")}${link ? `<p style="margin:24px 0"><a href="${safe(link[1])}" style="background:#f0442e;color:#1c1014;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:4px;display:inline-block">${safe(link[0])}</a></p>` : ""}${after}<p style="color:#675c5f">EventifyX</p></div>`,
    attachments,
  };
};
const buyer = (p) => ({ to: p.metadata?.buyerDetails?.email, name: p.metadata?.buyerDetails?.name });

export const ticketLetter = (payment, event, tickets) =>
  letter({
    ...buyer(payment),
    subject: `Your ${tickets.length === 1 ? "ticket" : `${tickets.length} tickets`} for ${event.title}`,
    lines: [event.title, ...facts(event), ...tickets.map((t) => `${typeName(t.type)} ticket, number ${showCode(t.code)}`), payment.amount ? `You paid ${money(payment.amount)}.` : "This event is free.", "Show the QR code at the door."],
    link: ["Open my tickets", ticketsUrl(payment)],
    after: tickets.map((t, i) => `<p><b>${safe(typeName(t.type))}</b>, ${showCode(t.code)}<br><img src="cid:ticket${i}" width="220" height="220" alt="QR code ${showCode(t.code)}"></p>`).join(""),
    attachments: tickets.map((t, i) => ({ filename: `ticket-${showCode(t.code)}.png`, content: t.qrCode.split(",")[1], encoding: "base64", cid: `ticket${i}` })),
  });

export const findLetter = (to, payments) =>
  letter({ to, subject: "Your tickets on EventifyX", lines: ["You asked for your tickets. Here they are:", ...payments.map((p) => `${p.event.title}, ${day(p.event.startDate)}: ${ticketsUrl(p)}`), "If you did not ask for this, you can delete this email."] });

export const cancelLetter = (payment, event) =>
  letter({ ...buyer(payment), subject: `${event.title} is cancelled`, lines: [`We are sorry. The host cancelled ${event.title} on ${day(event.startDate)}.`, ...(event.cancelReason ? [`The host writes: ${event.cancelReason}`] : []), payment.amount ? `You get ${money(payment.amount)} back on your card. Your bank can need some days for this.` : "You do not need to do anything."], link: ["Find another event", `${siteUrl()}/events`] });

export const changeLetter = (payment, event) =>
  letter({ ...buyer(payment), subject: `${event.title}: new day, time or place`, lines: ["The host changed this event. Please look at the new details:", event.title, ...facts(event), "Your tickets still work."], link: ["Open my tickets", ticketsUrl(payment)] });

export const reminderLetter = (payment, event) =>
  letter({ ...buyer(payment), subject: `Tomorrow: ${event.title}`, lines: ["This is tomorrow:", event.title, ...facts(event), "Keep your QR code ready at the door."], link: ["Open my tickets", ticketsUrl(payment)] });

export const answerLetter = (request, accepted, slug) =>
  letter({ to: request.requestedBy?.email, name: request.requestedBy?.name, subject: accepted ? `${request.title} is online` : `About your event ${request.title}`, lines: [accepted ? "Your event is on the website now, and people can buy tickets." : "We cannot put this event online.", ...(request.adminNotes ? [`Our answer: ${request.adminNotes}`] : [])], link: accepted ? ["See the page", `${siteUrl()}/events/${slug}`] : ["See my requests", `${siteUrl()}/my-events`] });
