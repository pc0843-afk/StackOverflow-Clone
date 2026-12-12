import express from 'express';
import { db, withTransaction } from '../db.js';
import { PRIVILEGES, REPUTATION_RULES, TRANSFER_LIMITS } from '../config.js';
import { applyReputationChange } from '../utils/reputation.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/me', requireAuth, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const usedTodayRow = db
    .prepare(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM reputation_transfers WHERE sender_id = ? AND transfer_date = ?'
    )
    .get(req.user.id, today);

  const history = db
    .prepare('SELECT * FROM reputation_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(req.user.id);

  const transfers = db
    .prepare(`
      SELECT t.*, s.username AS sender_username, r.username AS receiver_username
      FROM reputation_transfers t
      JOIN users s ON s.id = t.sender_id
      JOIN users r ON r.id = t.receiver_id
      WHERE t.sender_id = ? OR t.receiver_id = ?
      ORDER BY t.created_at DESC
      LIMIT 50
    `)
    .all(req.user.id, req.user.id);

  const usedToday = Number(usedTodayRow?.total || 0);
  res.json({
    reputation: req.user.reputation,
    rules: REPUTATION_RULES,
    privileges: PRIVILEGES.map((p) => ({
      ...p,
      unlocked: req.user.reputation >= p.threshold || req.user.role === 'admin',
    })),
    transferLimits: {
      ...TRANSFER_LIMITS,
      eligible: req.user.reputation >= TRANSFER_LIMITS.MIN_SENDER_REPUTATION,
      usedToday,
      remainingToday: Math.max(0, TRANSFER_LIMITS.MAX_PER_DAY - usedToday),
    },
    history,
    transfers,
  });
});

router.post('/transfer', requireAuth, (req, res) => {
  const { receiverUsername, amount, reason } = req.body || {};
  const numericAmount = Math.floor(Number(amount));

  if (!receiverUsername?.trim() || !reason?.trim() || !Number.isFinite(numericAmount)) {
    return res.status(400).json({ error: 'Receiver username, amount, and reason are required.' });
  }
  if (numericAmount < 1 || numericAmount > TRANSFER_LIMITS.MAX_PER_TRANSACTION) {
    return res.status(400).json({
      error: `Transfer amount must be between 1 and ${TRANSFER_LIMITS.MAX_PER_TRANSACTION} points per transaction.`,
    });
  }

  const receiver = db
    .prepare('SELECT id, username, reputation, is_suspended FROM users WHERE lower(username) = lower(?)')
    .get(receiverUsername.trim().replace(/^@/, ''));
  if (!receiver) {
    return res.status(404).json({ error: 'Recipient user not found.' });
  }
  if (receiver.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot transfer reputation points to yourself.' });
  }
  if (receiver.is_suspended) {
    return res.status(400).json({ error: 'Cannot transfer reputation to a suspended user.' });
  }

  // Must have strictly > 50 reputation points
  if (req.user.reputation <= 50) {
    return res.status(403).json({
      error: 'You must have more than 50 reputation points to transfer reputation to other users.',
    });
  }
  if (req.user.reputation < numericAmount) {
    return res.status(400).json({ error: 'Insufficient reputation balance.' });
  }

  const today = new Date().toISOString().slice(0, 10);
  const usedTodayRow = db
    .prepare(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM reputation_transfers WHERE sender_id = ? AND transfer_date = ?'
    )
    .get(req.user.id, today);
  const usedToday = Number(usedTodayRow?.total || 0);

  if (usedToday + numericAmount > TRANSFER_LIMITS.MAX_PER_DAY) {
    return res.status(429).json({
      error: `Daily transfer limit exceeded. You have ${TRANSFER_LIMITS.MAX_PER_DAY - usedToday} points remaining today (max ${TRANSFER_LIMITS.MAX_PER_DAY}/day).`,
    });
  }

  const now = new Date().toISOString();
  const cleanReason = reason.trim().slice(0, 240);

  const transferId = withTransaction(() => {
    const insertRes = db.prepare(`
      INSERT INTO reputation_transfers (sender_id, receiver_id, amount, reason, transfer_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.user.id, receiver.id, numericAmount, cleanReason, today, now);

    const tId = Number(insertRes.lastInsertRowid);

    applyReputationChange({
      userId: req.user.id,
      delta: -numericAmount,
      eventType: 'transfer_sent',
      description: `Transferred ${numericAmount} pts to @${receiver.username}: "${cleanReason}"`,
      referenceType: 'transfer',
      referenceId: tId,
      notify: false,
    });

    applyReputationChange({
      userId: receiver.id,
      delta: numericAmount,
      eventType: 'transfer_received',
      description: `Received ${numericAmount} pts from @${req.user.username}: "${cleanReason}"`,
      referenceType: 'transfer',
      referenceId: tId,
      notify: true,
    });

    return tId;
  });

  const updatedSender = db.prepare('SELECT reputation FROM users WHERE id = ?').get(req.user.id);
  res.status(201).json({
    success: true,
    transferId,
    newBalance: updatedSender.reputation,
    remainingToday: TRANSFER_LIMITS.MAX_PER_DAY - (usedToday + numericAmount),
  });
});

export default router;
