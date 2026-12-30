import nodemailer from "nodemailer";

/**
 * Two ways to send emails:
 * 1. Brevo, over HTTPS: BREVO_API_KEY and MAIL_FROM. This also works on the free plan of Render, which blocks SMTP.
 * 2. SMTP: SMTP_HOST, SMTP_USER and SMTP_PASS. SMTP_PORT (587) and MAIL_FROM are optional.
 */
const BREVO = "https://api.brevo.com/v3/smtp/email";

export const mailWay = () => {
  const { BREVO_API_KEY, MAIL_FROM, SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (BREVO_API_KEY && MAIL_FROM) return "brevo";
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) return "smtp";
  return "";
};
export const canSendMail = () => Boolean(mailWay());

/** One line for the log when the server starts. */
export const mailStatus = () => {
  if (mailWay()) return `Emails are sent with ${mailWay() === "brevo" ? "Brevo" : "SMTP"}`;
  return process.env.BREVO_API_KEY ? "No emails: BREVO_API_KEY is there, but MAIL_FROM is missing" : "No emails: no email service is set up";
};

/** "EventifyX <tickets@site.com>" or only "tickets@site.com" */
const readFrom = (from) => {
  const [, name, email] = from.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/) || [null, "", from];
  return { name: name.replace(/^"|"$/g, "") || "EventifyX", email: email.trim() };
};

const sendWithBrevo = async ({ to, subject, text, html, attachments = [] }) => {
  const from = readFrom(process.env.MAIL_FROM);
  // Brevo has no pictures inside the text. So the text says which file has the QR code.
  const body = html?.replace(/<img src="cid:([^"]+)"[^>]*>/g, (_, cid) => `The QR code is in the file ${attachments.find((a) => a.cid === cid)?.filename}.`);
  const res = await fetch(BREVO, {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: from,
      // Brevo changes the address of free senders like Gmail. Answers must still come to us.
      replyTo: from,
      to: [{ email: to }],
      subject,
      ...(body ? { htmlContent: body } : { textContent: text }),
      ...(attachments.length ? { attachment: attachments.map((a) => ({ name: a.filename, content: a.content })) } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) return;
  const answer = await res.json().catch(() => ({}));
  throw new Error(`Brevo ${res.status}: ${answer.message || answer.code || "no reason given"}`);
};

const sendWithSmtp = ({ to, subject, text, html, attachments }) => {
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer
    .createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
    })
    .sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html, attachments });
};

export const sendMail = (letter) => (mailWay() === "brevo" ? sendWithBrevo(letter) : sendWithSmtp(letter));

/** For emails that nobody waits for: a problem is written in the log and does not stop the work. */
export const trySend = async (letter) => {
  if (!canSendMail() || !letter?.to) return false;
  try {
    await sendMail(letter);
    return true;
  } catch (error) {
    console.error(`Could not send the email "${letter.subject}":`, error.message);
    return false;
  }
};
