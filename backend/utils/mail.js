import nodemailer from "nodemailer";

/** Emails need SMTP_HOST, SMTP_USER and SMTP_PASS. SMTP_PORT (587) and MAIL_FROM are optional. */
export const canSendMail = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

export const sendMail = ({ to, subject, text, html, attachments }) => {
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
