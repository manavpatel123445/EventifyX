import nodemailer from "nodemailer";

/** Emails need SMTP_HOST, SMTP_USER and SMTP_PASS. SMTP_PORT (587) and MAIL_FROM are optional. */
export const canSendMail = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

export const sendMail = ({ to, subject, text }) => {
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer
    .createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
    .sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
};
