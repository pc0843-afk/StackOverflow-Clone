import express from 'express';
import crypto from 'node:crypto';
import { db, hashPassword, verifyPassword } from '../db.js';
import {
  extractClientInfo,
  generateLettersOnlyPassword,
  generateOpaqueToken,
  getSessionTimeoutMinutes,
  hashToken,
  sanitizeUser,
} from '../utils/auth.js';
import { createOtpChallenge, verifyOtpChallenge } from '../utils/otp.js';
import { sendEmail } from '../utils/mailer.js';
import { checkAndAwardProfileCompletionBonus } from '../utils/reputation.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function createSessionForUser({ userRow, clientInfo, isTrusted }) {
  const sessionId = crypto.randomUUID();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO user_sessions (
      id, user_id, token_hash, device_fingerprint, browser, os, device_type,
      ip_address, location, is_trusted, is_active, created_at, last_active_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    sessionId,
    userRow.id,
    tokenHash,
    clientInfo.deviceFingerprint,
    clientInfo.browser,
    clientInfo.os,
    clientInfo.deviceType,
    clientInfo.ipAddress,
    clientInfo.location,
    isTrusted ? 1 : 0,
    now,
    now
  );

  return { sessionId, rawToken, createdAt: now };
}

function recordTrustedDevice(userId, clientInfo) {
  const now = new Date().toISOString();
  const label = `${clientInfo.browser} on ${clientInfo.os}`;
  db.prepare(`
    INSERT INTO trusted_devices (
      user_id, device_fingerprint, device_label, browser, os, last_used_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, device_fingerprint) DO UPDATE SET
      device_label = excluded.device_label,
      browser = excluded.browser,
      os = excluded.os,
      last_used_at = excluded.last_used_at
  `).run(
    userId,
    clientInfo.deviceFingerprint,
    label,
    clientInfo.browser,
    clientInfo.os,
    now,
    now
  );
}

function logLoginAttempt({ userId = null, identifier, status, clientInfo, isNewDevice = false, details = '' }) {
  db.prepare(`
    INSERT INTO login_activity_logs (
      user_id, identifier, status, browser, os, device_type, ip_address, location, is_new_device, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    identifier,
    status,
    clientInfo.browser,
    clientInfo.os,
    clientInfo.deviceType,
    clientInfo.ipAddress,
    clientInfo.location,
    isNewDevice ? 1 : 0,
    details,
    new Date().toISOString()
  );
}

function setSessionCookie(res, rawToken) {
  res.cookie('session_token', rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.post('/register', (req, res) => {
  const { username, email, phone, password, fullName = '', bio = '', location = '', skills = '' } = req.body || {};
  if (!username?.trim() || !email?.trim() || !phone?.trim() || !password) {
    return res.status(400).json({ error: 'Username, email, phone number, and password are required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = phone.trim();

  if (cleanUsername.length < 3) {
    return res.status(400).json({ error: 'Username must have at least 3 alphanumeric characters.' });
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ? OR phone = ?')
    .get(cleanUsername, cleanEmail, cleanPhone);
  if (existing) {
    return res.status(409).json({ error: 'Username, email, or phone number is already registered.' });
  }

  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO users (
      username, email, phone, password_hash, full_name, bio, location, skills, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cleanUsername,
    cleanEmail,
    cleanPhone,
    hashPassword(password),
    fullName.trim(),
    bio.trim(),
    location.trim(),
    skills.trim(),
    now
  );

  const userId = Number(result.lastInsertRowid);
  checkAndAwardProfileCompletionBonus(userId);
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);

  const clientInfo = extractClientInfo(req);
  recordTrustedDevice(userId, clientInfo);
  const { sessionId, rawToken } = createSessionForUser({
    userRow,
    clientInfo,
    isTrusted: true,
  });
  logLoginAttempt({
    userId,
    identifier: cleanEmail,
    status: 'success',
    clientInfo,
    isNewDevice: false,
    details: 'Initial registration & device trust',
  });

  setSessionCookie(res, rawToken);
  res.status(201).json({
    user: sanitizeUser(userRow),
    sessionId,
    token: rawToken,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.post('/login', async (req, res) => {
  const { identifier, password, rememberDevice = true, simulateNewDevice = false } = req.body || {};
  if (!identifier?.trim() || !password) {
    return res.status(400).json({ error: 'Email/username/phone and password are required.' });
  }

  const cleanId = identifier.trim();
  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?) OR phone = ?')
    .get(cleanId, cleanId, cleanId);

  const clientInfo = extractClientInfo(req);
  if (simulateNewDevice) {
    clientInfo.deviceFingerprint = crypto.randomBytes(16).toString('hex');
  }

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    logLoginAttempt({
      userId: userRow?.id || null,
      identifier: cleanId,
      status: 'failed',
      clientInfo,
      details: 'Invalid credentials',
    });
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  if (userRow.is_suspended) {
    const until = userRow.suspended_until ? new Date(userRow.suspended_until).getTime() : null;
    if (!until || until > Date.now()) {
      logLoginAttempt({
        userId: userRow.id,
        identifier: cleanId,
        status: 'failed',
        clientInfo,
        details: 'Attempted login while suspended',
      });
      return res.status(403).json({
        error: userRow.suspension_reason || 'Your account is currently suspended.',
      });
    }
    db.prepare(
      "UPDATE users SET is_suspended = 0, suspended_until = NULL, suspension_reason = '' WHERE id = ?"
    ).run(userRow.id);
  }

  const trustedCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM trusted_devices WHERE user_id = ?')
    .get(userRow.id).cnt;

  const isKnownTrusted = Boolean(
    db
      .prepare('SELECT id FROM trusted_devices WHERE user_id = ? AND device_fingerprint = ?')
      .get(userRow.id, clientInfo.deviceFingerprint)
  );

  // Unrecognized device if user already has trusted devices and this fingerprint is not among them,
  // OR if simulateNewDevice was requested.
  const isUnrecognizedDevice = simulateNewDevice || (trustedCount > 0 && !isKnownTrusted);

  if (isUnrecognizedDevice) {
    const challenge = await createOtpChallenge({
      userId: userRow.id,
      purpose: 'device_login',
      channel: 'email',
      target: userRow.email,
      metadata: {
        rememberDevice: Boolean(rememberDevice),
        clientInfo,
      },
      subject: 'Security Alert: Verify New Device Login',
      messagePrefix: `A login attempt was detected from an unrecognized device (${clientInfo.browser} on ${clientInfo.os}, ${clientInfo.deviceType}, IP ${clientInfo.ipAddress}).`,
    });

    logLoginAttempt({
      userId: userRow.id,
      identifier: cleanId,
      status: 'otp_required',
      clientInfo,
      isNewDevice: true,
      details: 'Unrecognized device triggered OTP challenge',
    });

    return res.status(200).json({
      requiresOtp: true,
      ...challenge,
      deviceInfo: {
        browser: clientInfo.browser,
        os: clientInfo.os,
        deviceType: clientInfo.deviceType,
        ipAddress: clientInfo.ipAddress,
        location: clientInfo.location,
      },
    });
  }

  // First device or recognized trusted device
  const isNewDevice = trustedCount === 0;
  if (rememberDevice) {
    recordTrustedDevice(userRow.id, clientInfo);
  }

  const { sessionId, rawToken } = createSessionForUser({
    userRow,
    clientInfo,
    isTrusted: Boolean(rememberDevice || isKnownTrusted),
  });

  logLoginAttempt({
    userId: userRow.id,
    identifier: cleanId,
    status: 'success',
    clientInfo,
    isNewDevice,
    details: isKnownTrusted ? 'Trusted device login' : 'First device login',
  });

  if (isNewDevice) {
    const nowFormatted = new Date().toISOString();
    await sendEmail({
      userId: userRow.id,
      to: userRow.email,
      subject: 'New Device Login Alert — StackOverflow Community',
      body: `Hello ${userRow.full_name || userRow.username},\n\nWe noticed a login to your account from a new device:\n- Browser: ${clientInfo.browser}\n- OS: ${clientInfo.os}\n- Device Type: ${clientInfo.deviceType}\n- IP Address: ${clientInfo.ipAddress}\n- Location: ${clientInfo.location}\n- Time: ${nowFormatted}\n\nIf this wasn't you, revoke the session immediately from your Security & Devices dashboard.`,
    });
    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, NULL, 'security', 'New device login detected', ?, '/profile?tab=security', ?)
    `).run(
      userRow.id,
      `Logged in from ${clientInfo.browser} on ${clientInfo.os} (${clientInfo.ipAddress})`,
      nowFormatted
    );
  }

  setSessionCookie(res, rawToken);
  res.json({
    requiresOtp: false,
    user: sanitizeUser(userRow),
    sessionId,
    token: rawToken,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.post('/verify-device-otp', async (req, res) => {
  const { challengeId, code, rememberDevice = true } = req.body || {};
  if (!challengeId || !code) {
    return res.status(400).json({ error: 'Challenge ID and OTP code are required.' });
  }

  const verified = verifyOtpChallenge({
    challengeId,
    code,
    purpose: 'device_login',
  });
  if (!verified.ok) {
    return res.status(400).json({ error: verified.error });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(verified.challenge.user_id);
  if (!userRow) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const clientInfo = verified.metadata?.clientInfo || extractClientInfo(req);
  const shouldTrust = Boolean(rememberDevice ?? verified.metadata?.rememberDevice);
  if (shouldTrust) {
    recordTrustedDevice(userRow.id, clientInfo);
  }

  const { sessionId, rawToken } = createSessionForUser({
    userRow,
    clientInfo,
    isTrusted: shouldTrust,
  });

  logLoginAttempt({
    userId: userRow.id,
    identifier: userRow.email,
    status: 'success',
    clientInfo,
    isNewDevice: true,
    details: 'OTP verified for unrecognized device',
  });

  const nowFormatted = new Date().toISOString();
  await sendEmail({
    userId: userRow.id,
    to: userRow.email,
    subject: 'New Device Login Confirmed — StackOverflow Community',
    body: `Hello ${userRow.full_name || userRow.username},\n\nA new device was verified via OTP and logged into your account:\n- Browser: ${clientInfo.browser}\n- OS: ${clientInfo.os}\n- Device Type: ${clientInfo.deviceType}\n- IP Address: ${clientInfo.ipAddress}\n- Location: ${clientInfo.location}\n- Time: ${nowFormatted}`,
  });

  db.prepare(`
    INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
    VALUES (?, NULL, 'security', 'New device verified & logged in', ?, '/profile?tab=security', ?)
  `).run(
    userRow.id,
    `${clientInfo.browser} on ${clientInfo.os} (${clientInfo.ipAddress})`,
    nowFormatted
  );

  setSessionCookie(res, rawToken);
  res.json({
    user: sanitizeUser(userRow),
    sessionId,
    token: rawToken,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.post('/logout', requireAuth, (req, res) => {
  const now = new Date().toISOString();
  db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE id = ?').run(
    now,
    req.session.id
  );
  res.clearCookie('session_token');
  res.json({ success: true });
});

router.get('/me', (req, res) => {
  if (!req.user) {
    return res.status(req.sessionError?.status || 200).json({
      user: null,
      sessionError: req.sessionError || null,
      sessionTimeoutMinutes: getSessionTimeoutMinutes(),
    });
  }
  res.json({
    user: req.user,
    currentSessionId: req.session.id,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.get('/sessions', requireAuth, (req, res) => {
  const sessions = db
    .prepare(`
      SELECT id, device_fingerprint, browser, os, device_type, ip_address, location,
             is_trusted, is_active, revoked_at, created_at, last_active_at
      FROM user_sessions
      WHERE user_id = ?
      ORDER BY is_active DESC, last_active_at DESC
      LIMIT 30
    `)
    .all(req.user.id)
    .map((s) => ({
      ...s,
      isCurrent: s.id === req.session.id,
      isTrusted: Boolean(s.is_trusted),
      isActive: Boolean(s.is_active),
    }));

  const trustedDevices = db
    .prepare('SELECT * FROM trusted_devices WHERE user_id = ? ORDER BY last_used_at DESC')
    .all(req.user.id);

  const loginHistory = db
    .prepare('SELECT * FROM login_activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 25')
    .all(req.user.id);

  res.json({
    sessions,
    trustedDevices,
    loginHistory,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.delete('/sessions/:sessionId', requireAuth, (req, res) => {
  const { sessionId } = req.params;
  const target = db
    .prepare('SELECT * FROM user_sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, req.user.id);

  if (!target) {
    return res.status(404).json({ error: 'Session not found.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE id = ?').run(
    now,
    sessionId
  );

  const clientInfo = extractClientInfo(req);
  logLoginAttempt({
    userId: req.user.id,
    identifier: req.user.email,
    status: 'revoked',
    clientInfo,
    details: `Remote revocation of session ${sessionId} (${target.browser} on ${target.os})`,
  });

  if (sessionId === req.session.id) {
    res.clearCookie('session_token');
  }

  res.json({ success: true, revokedCurrent: sessionId === req.session.id });
});

router.delete('/trusted-devices/:deviceId', requireAuth, (req, res) => {
  const deviceId = Number(req.params.deviceId);
  db.prepare('DELETE FROM trusted_devices WHERE id = ? AND user_id = ?').run(deviceId, req.user.id);
  res.json({ success: true });
});

// Forgot Password — Dedicated Flow (Once Per Day + Letters-Only Generator)
router.get('/forgot-password/generate-password', (req, res) => {
  const length = Number(req.query.length || 14);
  const password = generateLettersOnlyPassword(length);
  res.json({ password });
});

router.post('/forgot-password/request', async (req, res) => {
  const { identifier, channel = 'email' } = req.body || {};
  if (!identifier?.trim()) {
    return res.status(400).json({ error: 'Please enter your registered email address or phone number.' });
  }

  const clean = identifier.trim();
  const userRow = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) OR phone = ?')
    .get(clean, clean);

  if (!userRow) {
    return res.status(404).json({ error: 'No account found matching that email address or phone number.' });
  }

  const today = new Date().toISOString().slice(0, 10);
  const alreadyRequestedToday = db
    .prepare('SELECT id FROM forgot_password_requests WHERE user_id = ? AND request_date = ?')
    .get(userRow.id, today);

  if (alreadyRequestedToday) {
    return res.status(429).json({
      error: 'You can use this option only one time per day.',
      code: 'FORGOT_PASSWORD_DAILY_LIMIT',
    });
  }

  const resolvedChannel = channel === 'phone' || !clean.includes('@') ? 'sms' : 'email';
  const target = resolvedChannel === 'email' ? userRow.email : userRow.phone;

  db.prepare(
    'INSERT INTO forgot_password_requests (user_id, request_date, channel, created_at) VALUES (?, ?, ?, ?)'
  ).run(userRow.id, today, resolvedChannel === 'sms' ? 'phone' : 'email', new Date().toISOString());

  const challenge = await createOtpChallenge({
    userId: userRow.id,
    purpose: 'forgot_password',
    channel: resolvedChannel,
    target,
    ttlMinutes: 15,
    subject: 'Password Reset Verification Code',
    messagePrefix: `You requested a password reset for your StackOverflow Community account (${userRow.username}).`,
  });

  res.json({
    ...challenge,
    message: 'Verification code sent. You can use this forgot password option once per day.',
  });
});

router.post('/forgot-password/reset', async (req, res) => {
  const { challengeId, code, newPassword } = req.body || {};
  if (!challengeId || !code || !newPassword) {
    return res.status(400).json({ error: 'Challenge ID, OTP code, and new password are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const verified = verifyOtpChallenge({
    challengeId,
    code,
    purpose: 'forgot_password',
  });
  if (!verified.ok) {
    return res.status(400).json({ error: verified.error });
  }

  const userId = verified.challenge.user_id;
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
  db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE user_id = ?').run(now, userId);

  const userRow = db.prepare('SELECT email, username FROM users WHERE id = ?').get(userId);
  if (userRow) {
    await sendEmail({
      userId,
      to: userRow.email,
      subject: 'Password Reset Successful',
      body: `Hello ${userRow.username},\n\nYour password was successfully reset on ${now}. All existing active sessions were signed out for your security.`,
    });
  }

  res.clearCookie('session_token');
  res.json({ success: true, message: 'Password reset successfully. You can now log in.' });
});

export default router;
