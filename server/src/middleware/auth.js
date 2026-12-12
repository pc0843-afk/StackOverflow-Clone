import { db } from '../db.js';
import {
  extractClientInfo,
  getSessionTimeoutMinutes,
  hashToken,
  sanitizeUser,
} from '../utils/auth.js';

function readToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.session_token) {
    return req.cookies.session_token;
  }
  return null;
}

export function attachSession(req, res, next) {
  req.user = null;
  req.session = null;
  req.sessionError = null;

  const token = readToken(req);
  if (!token) return next();

  const tokenHash = hashToken(token);
  const session = db
    .prepare('SELECT * FROM user_sessions WHERE token_hash = ?')
    .get(tokenHash);

  if (!session) {
    req.sessionError = { status: 401, code: 'INVALID_SESSION', message: 'Invalid session.' };
    return next();
  }

  if (!session.is_active || session.revoked_at) {
    req.sessionError = {
      status: 401,
      code: 'SESSION_REVOKED',
      message: 'This session has been revoked remotely. Please log in again.',
    };
    return next();
  }

  const timeoutMinutes = getSessionTimeoutMinutes();
  const lastActiveMs = new Date(session.last_active_at).getTime();
  const nowMs = Date.now();
  if (nowMs - lastActiveMs > timeoutMinutes * 60_000) {
    const nowIso = new Date(nowMs).toISOString();
    db.prepare(
      'UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE id = ?'
    ).run(nowIso, session.id);

    const clientInfo = extractClientInfo(req);
    const userRow = db.prepare('SELECT email FROM users WHERE id = ?').get(session.user_id);
    db.prepare(`
      INSERT INTO login_activity_logs (
        user_id, identifier, status, browser, os, device_type, ip_address, location, is_new_device, details, created_at
      ) VALUES (?, ?, 'expired', ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      session.user_id,
      userRow?.email || String(session.user_id),
      session.browser,
      session.os,
      session.device_type,
      clientInfo.ipAddress,
      clientInfo.location,
      `Session auto-expired after ${timeoutMinutes} minutes of inactivity`,
      nowIso
    );

    res.clearCookie('session_token');
    req.sessionError = {
      status: 401,
      code: 'SESSION_EXPIRED',
      message: `Session expired after ${timeoutMinutes} minutes of inactivity.`,
    };
    return next();
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  if (!userRow) {
    req.sessionError = { status: 401, code: 'USER_NOT_FOUND', message: 'User not found.' };
    return next();
  }

  if (userRow.is_suspended) {
    if (userRow.suspended_until && new Date(userRow.suspended_until).getTime() <= nowMs) {
      db.prepare(
        "UPDATE users SET is_suspended = 0, suspended_until = NULL, suspension_reason = '' WHERE id = ?"
      ).run(userRow.id);
      userRow.is_suspended = 0;
    } else {
      req.sessionError = {
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        message: userRow.suspension_reason || 'Your account has been suspended by an administrator.',
      };
      return next();
    }
  }

  // Refresh activity timestamp
  const nowIso = new Date(nowMs).toISOString();
  db.prepare('UPDATE user_sessions SET last_active_at = ? WHERE id = ?').run(nowIso, session.id);
  session.last_active_at = nowIso;

  req.user = sanitizeUser(userRow);
  req.rawUser = userRow;
  req.session = session;
  return next();
}

export function requireAuth(req, res, next) {
  if (req.user) return next();
  const err = req.sessionError || {
    status: 401,
    code: 'UNAUTHENTICATED',
    message: 'Authentication required.',
  };
  return res.status(err.status).json({ error: err.message, code: err.code });
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
}
