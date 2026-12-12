import crypto from 'node:crypto';
import { db } from '../db.js';
import { hashToken } from './auth.js';
import { sendEmail, sendSms } from './mailer.js';

export function maskTarget(channel, target) {
  if (!target) return '';
  if (channel === 'email') {
    const [local, domain] = target.split('@');
    if (!domain) return target;
    return `${local.slice(0, 2)}***@${domain}`;
  }
  return target.length > 4 ? `${'*'.repeat(target.length - 4)}${target.slice(-4)}` : target;
}

export async function createOtpChallenge({
  userId,
  purpose,
  channel,
  target,
  metadata = {},
  ttlMinutes = 10,
  subject,
  messagePrefix,
}) {
  const code = String(crypto.randomInt(100000, 1000000));
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();

  db.prepare(`
    INSERT INTO otp_challenges (
      id, user_id, purpose, channel, target, code_hash, metadata, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    purpose,
    channel,
    target,
    hashToken(`${id}:${code}`),
    JSON.stringify(metadata),
    expiresAt,
    now.toISOString()
  );

  const body = `${messagePrefix}\n\nYour One-Time Password (OTP) is: ${code}\nIt expires in ${ttlMinutes} minutes.`;
  if (channel === 'email') {
    await sendEmail({ userId, to: target, subject, body, otpPreview: code });
  } else {
    await sendSms({ userId, to: target, subject, body, otpPreview: code });
  }

  return {
    challengeId: id,
    channel,
    maskedTarget: maskTarget(channel, target),
    expiresAt,
    demoOtp: process.env.NODE_ENV === 'production' ? undefined : code,
  };
}

export function verifyOtpChallenge({ challengeId, code, purpose, userId = null }) {
  const row = db.prepare('SELECT * FROM otp_challenges WHERE id = ?').get(challengeId);
  if (!row) {
    return { ok: false, error: 'Invalid or expired OTP challenge.' };
  }
  if (row.purpose !== purpose) {
    return { ok: false, error: 'OTP challenge purpose mismatch.' };
  }
  if (userId !== null && row.user_id !== userId) {
    return { ok: false, error: 'Unauthorized OTP challenge.' };
  }
  if (row.verified) {
    return { ok: false, error: 'This OTP has already been used.' };
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false, error: 'OTP has expired. Please request a new one.' };
  }
  if (row.attempts >= 5) {
    return { ok: false, error: 'Too many invalid OTP attempts.' };
  }

  const expected = hashToken(`${row.id}:${String(code).trim()}`);
  const match = expected === row.code_hash;

  if (!match) {
    db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'Incorrect OTP code. Please try again.' };
  }

  db.prepare('UPDATE otp_challenges SET verified = 1 WHERE id = ?').run(row.id);
  return {
    ok: true,
    challenge: row,
    metadata: JSON.parse(row.metadata || '{}'),
  };
}
