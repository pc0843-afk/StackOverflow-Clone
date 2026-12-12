import nodemailer from 'nodemailer';
import { db } from '../db.js';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

export async function sendEmail({ userId = null, to, subject, body, otpPreview = '', attachments = [] }) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO communications_log (user_id, channel, recipient, subject, body, otp_preview, created_at)
    VALUES (?, 'email', ?, ?, ?, ?, ?)
  `).run(userId, to, subject, body, otpPreview, now);

  const mailer = getTransporter();
  if (mailer) {
    try {
      await mailer.sendMail({
        from: process.env.SMTP_FROM || 'StackOverflow Community <noreply@devstack.io>',
        to,
        subject,
        text: body,
        attachments,
      });
    } catch (err) {
      console.error('[Mailer] SMTP send failed (logged locally):', err.message);
    }
  }
}

export async function sendSms({ userId = null, to, subject, body, otpPreview = '' }) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO communications_log (user_id, channel, recipient, subject, body, otp_preview, created_at)
    VALUES (?, 'sms', ?, ?, ?, ?, ?)
  `).run(userId, to, subject, body, otpPreview, now);
}
