import crypto from 'node:crypto';
import { db } from '../db.js';
import {
  APP_SECRET,
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  PLANS,
  PRIVILEGES,
} from '../config.js';

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashToken(token) {
  return crypto.createHmac('sha256', APP_SECRET).update(String(token)).digest('hex');
}

/**
 * Generates a random password containing ONLY uppercase and lowercase letters (A-Z, a-z).
 * No numbers or special characters are included.
 */
export function generateLettersOnlyPassword(length = 14) {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const all = upper + lower;
  const safeLength = Math.max(8, Math.min(32, Number(length) || 14));

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
  ];
  for (let i = chars.length; i < safeLength; i++) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle with crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function parseUserAgent(ua = '') {
  let browser = 'Unknown Browser';
  if (/Edg\/([\d.]+)/i.test(ua)) {
    browser = `Edge ${ua.match(/Edg\/([\d.]+)/i)[1].split('.')[0]}`;
  } else if (/OPR\/([\d.]+)/i.test(ua)) {
    browser = `Opera ${ua.match(/OPR\/([\d.]+)/i)[1].split('.')[0]}`;
  } else if (/Chrome\/([\d.]+)/i.test(ua) && !/Chromium/i.test(ua)) {
    browser = `Chrome ${ua.match(/Chrome\/([\d.]+)/i)[1].split('.')[0]}`;
  } else if (/Firefox\/([\d.]+)/i.test(ua)) {
    browser = `Firefox ${ua.match(/Firefox\/([\d.]+)/i)[1].split('.')[0]}`;
  } else if (/Version\/([\d.]+).*Safari/i.test(ua)) {
    browser = `Safari ${ua.match(/Version\/([\d.]+)/i)[1].split('.')[0]}`;
  } else if (/curl/i.test(ua)) {
    browser = 'cURL Client';
  }

  let os = 'Unknown OS';
  if (/Windows NT 10\.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X ([\d_]+)/i.test(ua)) os = `macOS ${ua.match(/Mac OS X ([\d_]+)/i)[1].replace(/_/g, '.')}`;
  else if (/Android ([\d.]+)/i.test(ua)) os = `Android ${ua.match(/Android ([\d.]+)/i)[1]}`;
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) deviceType = 'Tablet';
  else if (/Mobile|iPhone|Android.*Mobile|Windows Phone/i.test(ua)) deviceType = 'Mobile';

  return { browser, os, deviceType };
}

export function extractClientInfo(req) {
  const ua = req.headers['user-agent'] || '';
  const { browser, os, deviceType } = parseUserAgent(ua);
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
    req.socket?.remoteAddress ||
    '127.0.0.1';
  const ipAddress = rawIp.replace(/^::ffff:/, '');

  const customLoc = req.headers['x-client-location'];
  const location =
    typeof customLoc === 'string' && customLoc.trim()
      ? customLoc.trim().slice(0, 80)
      : ipAddress === '127.0.0.1' || ipAddress === '::1'
        ? 'Localhost (Development)'
        : 'Detected via IP Network';

  const deviceIdHeader = req.headers['x-device-id'] || req.cookies?.device_id || '';
  const fingerprintSeed = deviceIdHeader
    ? `${deviceIdHeader}:${browser.split(' ')[0]}:${os.split(' ')[0]}`
    : `${ua}:${deviceType}`;
  const deviceFingerprint = crypto
    .createHash('sha256')
    .update(fingerprintSeed)
    .digest('hex')
    .slice(0, 32);

  return {
    browser,
    os,
    deviceType,
    ipAddress,
    location,
    deviceFingerprint,
    userAgent: ua,
  };
}

export function getSessionTimeoutMinutes() {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'session_inactivity_timeout_minutes'")
    .get();
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SESSION_TIMEOUT_MINUTES;
}

export function sanitizeUser(row) {
  if (!row) return null;
  const plan = PLANS[row.subscription_plan] || PLANS.free;
  const privileges = PRIVILEGES.map((p) => ({
    ...p,
    unlocked: row.reputation >= p.threshold || row.role === 'admin',
  }));
  const isProfileComplete = Boolean(
    row.full_name?.trim() &&
      row.bio?.trim() &&
      row.location?.trim() &&
      row.skills?.trim() &&
      row.email?.trim() &&
      row.phone?.trim()
  );

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    phone: row.phone,
    fullName: row.full_name,
    bio: row.bio,
    location: row.location,
    skills: row.skills,
    githubUrl: row.github_url,
    avatarUrl: row.avatar_url,
    profileCompletedBonus: Boolean(row.profile_completed_bonus),
    isProfileComplete,
    role: row.role,
    reputation: row.reputation,
    subscriptionPlan: row.subscription_plan,
    subscriptionStatus: row.subscription_status,
    subscriptionRenewalDate: row.subscription_renewal_date,
    planDetails: plan,
    privileges,
    preferredLanguage: row.preferred_language || 'en',
    isSuspended: Boolean(row.is_suspended),
    suspendedUntil: row.suspended_until,
    suspensionReason: row.suspension_reason,
    warningCount: row.warning_count,
    createdAt: row.created_at,
  };
}
