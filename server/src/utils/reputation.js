import { db } from '../db.js';
import { REPUTATION_RULES } from '../config.js';

export function applyReputationChange({
  userId,
  delta,
  eventType,
  description,
  referenceType = '',
  referenceId = null,
  notify = true,
}) {
  const user = db.prepare('SELECT id, reputation FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const newBalance = Math.max(0, user.reputation + delta);
  const now = new Date().toISOString();

  db.prepare('UPDATE users SET reputation = ? WHERE id = ?').run(newBalance, userId);
  db.prepare(`
    INSERT INTO reputation_logs (
      user_id, delta, balance_after, event_type, description, reference_type, reference_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, delta, newBalance, eventType, description, referenceType, referenceId, now);

  if (notify && delta !== 0) {
    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, NULL, 'reputation', ?, ?, '/reputation', ?)
    `).run(
      userId,
      `Reputation ${sign} pts`,
      `${description} (New balance: ${newBalance} pts)`,
      now
    );
  }

  return newBalance;
}

export function checkAndAwardProfileCompletionBonus(userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user || user.profile_completed_bonus === 1) return false;

  const complete = Boolean(
    user.full_name?.trim() &&
      user.bio?.trim() &&
      user.location?.trim() &&
      user.skills?.trim() &&
      user.email?.trim() &&
      user.phone?.trim()
  );

  if (!complete) return false;

  db.prepare('UPDATE users SET profile_completed_bonus = 1 WHERE id = ?').run(userId);
  applyReputationChange({
    userId,
    delta: REPUTATION_RULES.COMPLETE_PROFILE,
    eventType: 'complete_profile',
    description: 'Completed user profile with all mandatory details (+10 bonus)',
    referenceType: 'user',
    referenceId: userId,
  });
  return true;
}

export function hasPrivilege(user, threshold) {
  if (!user) return false;
  return user.role === 'admin' || user.reputation >= threshold;
}
