import nodemailer from "nodemailer";

const FROM_ADDRESS = process.env.MAIL_FROM?.trim() || "IMA Plomberie RH <rh@ima.dz>";

export function mailConfigured() {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export async function sendMail(args: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  if (!mailConfigured()) {
    throw new Error(
      "Email non configuré : renseignez SMTP_HOST, SMTP_USER et SMTP_PASS"
    );
  }

  const port = Number(process.env.SMTP_PORT || "587");
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: FROM_ADDRESS,
    to: args.to,
    subject: args.subject,
    html: args.html,
    text: args.text,
  });
}
