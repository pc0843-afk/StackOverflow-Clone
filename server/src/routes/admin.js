import express from 'express';
import { db, withTransaction } from '../db.js';
import { REPUTATION_RULES } from '../config.js';
import { getSessionTimeoutMinutes, sanitizeUser } from '../utils/auth.js';
import { applyReputationChange } from '../utils/reputation.js';
import { requireAdmin } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/overview', (_req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  const suspendedUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE is_suspended = 1').get().cnt;
  const pendingReports = db
    .prepare("SELECT COUNT(*) AS cnt FROM reports WHERE status = 'pending'")
    .get().cnt;
  const activeSessions = db
    .prepare('SELECT COUNT(*) AS cnt FROM user_sessions WHERE is_active = 1')
    .get().cnt;
  const revenueInr = db
    .prepare("SELECT COALESCE(SUM(amount_inr), 0) AS total FROM subscriptions_payments WHERE status = 'paid'")
    .get().total;

  res.json({
    totalUsers,
    suspendedUsers,
    pendingReports,
    activeSessions,
    revenueInr,
    sessionTimeoutMinutes: getSessionTimeoutMinutes(),
  });
});

router.get('/reports', (req, res) => {
  const status = req.query.status || 'all';
  const rows = db
    .prepare(`
      SELECT r.*,
             rep.username AS reporter_username,
             own.username AS owner_username,
             own.warning_count AS owner_warnings,
             own.is_suspended AS owner_suspended,
             rev.username AS reviewer_username
      FROM reports r
      JOIN users rep ON rep.id = r.reporter_id
      JOIN users own ON own.id = r.target_owner_id
      LEFT JOIN users rev ON rev.id = r.reviewed_by
      ${status !== 'all' ? 'WHERE r.status = ?' : ''}
      ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
    `)
    .all(...(status !== 'all' ? [status] : []));

  const enriched = rows.map((r) => {
    let preview = '';
    if (r.target_type === 'post') {
      const p = db.prepare('SELECT title, content FROM community_posts WHERE id = ?').get(r.target_id);
      preview = p ? `${p.title ? `${p.title}: ` : ''}${p.content}` : '[Deleted]';
    } else if (r.target_type === 'question') {
      const q = db.prepare('SELECT title, body FROM questions WHERE id = ?').get(r.target_id);
      preview = q ? `${q.title}: ${q.body}` : '[Deleted]';
    } else if (r.target_type === 'answer') {
      const a = db.prepare('SELECT body FROM answers WHERE id = ?').get(r.target_id);
      preview = a ? a.body : '[Deleted]';
    } else if (r.target_type === 'comment') {
      const c = db.prepare('SELECT content FROM post_comments WHERE id = ?').get(r.target_id);
      preview = c ? c.content : '[Deleted]';
    }
    return { ...r, targetPreview: preview.slice(0, 220) };
  });

  res.json({ reports: enriched });
});

router.post('/reports/:id/resolve', (req, res) => {
  const reportId = Number(req.params.id);
  const { action, resolutionNote = '', suspendUser = false, suspendDays = 7 } = req.body || {};
  if (!['remove_content', 'dismiss'].includes(action)) {
    return res.status(400).json({ error: 'Action must be remove_content or dismiss.' });
  }

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  if (!report) return res.status(404).json({ error: 'Report not found.' });
  if (report.status !== 'pending') {
    return res.status(400).json({ error: 'Report has already been resolved.' });
  }

  const now = new Date().toISOString();

  withTransaction(() => {
    if (action === 'dismiss') {
      db.prepare(`
        UPDATE reports SET status = 'dismissed', reviewed_by = ?, resolution_note = ?, reviewed_at = ?
        WHERE id = ?
      `).run(req.user.id, resolutionNote.trim(), now, reportId);
      return;
    }

    // Remove violating content
    const tableMap = {
      post: 'community_posts',
      question: 'questions',
      answer: 'answers',
      comment: 'post_comments',
    };
    db.prepare(`UPDATE ${tableMap[report.target_type]} SET is_removed = 1 WHERE id = ?`).run(
      report.target_id
    );

    db.prepare(`
      UPDATE reports SET status = 'removed', reviewed_by = ?, resolution_note = ?, reviewed_at = ?
      WHERE id = ?
    `).run(req.user.id, resolutionNote.trim() || 'Violated community guidelines', now, reportId);

    // Deduct -10 reputation for guideline violation
    applyReputationChange({
      userId: report.target_owner_id,
      delta: REPUTATION_RULES.ADMIN_REMOVED_CONTENT,
      eventType: 'admin_removed_content',
      description: `Content (${report.target_type}) removed by administrator for guideline violations (-10 rep)`,
      referenceType: 'report',
      referenceId: reportId,
    });

    db.prepare('UPDATE users SET warning_count = warning_count + 1 WHERE id = ?').run(
      report.target_owner_id
    );

    const owner = db.prepare('SELECT warning_count FROM users WHERE id = ?').get(report.target_owner_id);
    if (suspendUser || owner.warning_count >= 3) {
      const until = new Date(Date.now() + Number(suspendDays || 7) * 86_400_000).toISOString();
      const reason =
        resolutionNote.trim() || 'Suspended for repeated community guideline violations.';
      db.prepare(`
        UPDATE users SET is_suspended = 1, suspended_until = ?, suspension_reason = ? WHERE id = ?
      `).run(until, reason, report.target_owner_id);
      db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE user_id = ?').run(
        now,
        report.target_owner_id
      );
    }

    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, ?, 'moderation', 'Content removed by moderator', ?, '/reputation', ?)
    `).run(
      report.target_owner_id,
      req.user.id,
      `Your ${report.target_type} was removed due to: ${report.reason}. 10 reputation points were deducted.`,
      now
    );
  });

  res.json({ success: true });
});

router.get('/users', (_req, res) => {
  const users = db
    .prepare('SELECT * FROM users ORDER BY is_suspended DESC, warning_count DESC, id ASC')
    .all()
    .map(sanitizeUser);
  res.json({ users });
});

router.post('/users/:id/suspend', (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Cannot suspend your own admin account.' });
  }
  const { reason = 'Suspended by administrator for policy violations.', days = 7 } = req.body || {};
  const now = new Date().toISOString();
  const until = new Date(Date.now() + Number(days) * 86_400_000).toISOString();

  db.prepare(
    'UPDATE users SET is_suspended = 1, suspended_until = ?, suspension_reason = ? WHERE id = ?'
  ).run(until, reason.trim(), targetId);
  db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE user_id = ?').run(
    now,
    targetId
  );

  res.json({ success: true });
});

router.post('/users/:id/unsuspend', (req, res) => {
  const targetId = Number(req.params.id);
  db.prepare(
    "UPDATE users SET is_suspended = 0, suspended_until = NULL, suspension_reason = '' WHERE id = ?"
  ).run(targetId);
  res.json({ success: true });
});

router.get('/login-logs', (_req, res) => {
  const logs = db
    .prepare(`
      SELECT l.*, u.username, u.email
      FROM login_activity_logs l
      LEFT JOIN users u ON u.id = l.user_id
      ORDER BY l.created_at DESC
      LIMIT 100
    `)
    .all();

  const activeSessions = db
    .prepare(`
      SELECT s.*, u.username, u.email
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.is_active = 1
      ORDER BY s.last_active_at DESC
      LIMIT 50
    `)
    .all();

  res.json({ logs, activeSessions });
});

router.delete('/sessions/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const target = db.prepare('SELECT * FROM user_sessions WHERE id = ?').get(sessionId);
  if (!target) {
    return res.status(404).json({ error: 'Session not found.' });
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE user_sessions SET is_active = 0, revoked_at = ? WHERE id = ?').run(
    now,
    sessionId
  );
  res.json({ success: true });
});

router.put('/settings', (req, res) => {
  const minutes = Number(req.body?.sessionTimeoutMinutes);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
    return res.status(400).json({ error: 'Session timeout must be between 1 and 1440 minutes.' });
  }

  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('session_inactivity_timeout_minutes', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(String(Math.round(minutes)), new Date().toISOString());

  res.json({ sessionTimeoutMinutes: Math.round(minutes) });
});

export default router;
