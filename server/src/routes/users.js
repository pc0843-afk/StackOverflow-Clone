import express from 'express';
import { db } from '../db.js';
import { sanitizeUser } from '../utils/auth.js';
import { checkAndAwardProfileCompletionBonus } from '../utils/reputation.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare(`
      SELECT *,
        CASE
          WHEN subscription_plan = 'gold' THEN 3
          WHEN subscription_plan = 'silver' THEN 2
          WHEN subscription_plan = 'bronze' THEN 1
          ELSE 0
        END AS visibility_rank
      FROM users
      WHERE is_suspended = 0
      ORDER BY visibility_rank DESC, reputation DESC, id ASC
    `)
    .all();

  const filtered = q
    ? rows.filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.full_name.toLowerCase().includes(q) ||
          u.skills.toLowerCase().includes(q)
      )
    : rows;

  res.json({ users: filtered.map(sanitizeUser) });
});

router.get('/me/communications', requireAuth, (req, res) => {
  const logs = db
    .prepare('SELECT * FROM communications_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user.id);
  res.json({ communications: logs });
});

router.get('/me/bookmarks', requireAuth, (req, res) => {
  const postBookmarks = db
    .prepare(`
      SELECT b.created_at AS bookmarked_at, p.*, u.username, u.full_name, u.subscription_plan, u.reputation AS author_reputation
      FROM bookmarks b
      JOIN community_posts p ON p.id = b.target_id
      JOIN users u ON u.id = p.user_id
      WHERE b.user_id = ? AND b.target_type = 'post' AND p.is_removed = 0
      ORDER BY b.created_at DESC
    `)
    .all(req.user.id);

  const questionBookmarks = db
    .prepare(`
      SELECT b.created_at AS bookmarked_at, q.*, u.username, u.full_name, u.subscription_plan, u.reputation AS author_reputation
      FROM bookmarks b
      JOIN questions q ON q.id = b.target_id
      JOIN users u ON u.id = q.user_id
      WHERE b.user_id = ? AND b.target_type = 'question' AND q.is_removed = 0
      ORDER BY b.created_at DESC
    `)
    .all(req.user.id);

  res.json({ posts: postBookmarks, questions: questionBookmarks });
});

router.put('/me', requireAuth, (req, res) => {
  const { fullName, bio, location, skills, githubUrl, phone, email } = req.body || {};

  if (email && email.trim().toLowerCase() !== req.user.email) {
    const dup = db
      .prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id != ?')
      .get(email.trim(), req.user.id);
    if (dup) return res.status(409).json({ error: 'Email is already in use.' });
  }
  if (phone && phone.trim() !== req.user.phone) {
    const dup = db
      .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
      .get(phone.trim(), req.user.id);
    if (dup) return res.status(409).json({ error: 'Phone number is already in use.' });
  }

  db.prepare(`
    UPDATE users SET
      full_name = COALESCE(?, full_name),
      bio = COALESCE(?, bio),
      location = COALESCE(?, location),
      skills = COALESCE(?, skills),
      github_url = COALESCE(?, github_url),
      phone = COALESCE(?, phone),
      email = COALESCE(?, email)
    WHERE id = ?
  `).run(
    fullName !== undefined ? fullName.trim() : null,
    bio !== undefined ? bio.trim() : null,
    location !== undefined ? location.trim() : null,
    skills !== undefined ? skills.trim() : null,
    githubUrl !== undefined ? githubUrl.trim() : null,
    phone !== undefined ? phone.trim() : null,
    email !== undefined ? email.trim().toLowerCase() : null,
    req.user.id
  );

  const awardedBonus = checkAndAwardProfileCompletionBonus(req.user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

  res.json({
    user: sanitizeUser(updated),
    awardedProfileBonus: awardedBonus,
  });
});

router.get('/:id', (req, res) => {
  const idOrUsername = req.params.id;
  const userRow = /^\d+$/.test(idOrUsername)
    ? db.prepare('SELECT * FROM users WHERE id = ?').get(Number(idOrUsername))
    : db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(idOrUsername);

  if (!userRow) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const followersCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM follows WHERE following_id = ?')
    .get(userRow.id).cnt;
  const followingCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM follows WHERE follower_id = ?')
    .get(userRow.id).cnt;

  const isFollowing = req.user
    ? Boolean(
        db
          .prepare('SELECT id FROM follows WHERE follower_id = ? AND following_id = ?')
          .get(req.user.id, userRow.id)
      )
    : false;

  const reputationHistory = db
    .prepare('SELECT * FROM reputation_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(userRow.id);

  const reputationTransfers = db
    .prepare(`
      SELECT t.*,
             s.username AS sender_username,
             r.username AS receiver_username
      FROM reputation_transfers t
      JOIN users s ON s.id = t.sender_id
      JOIN users r ON r.id = t.receiver_id
      WHERE t.sender_id = ? OR t.receiver_id = ?
      ORDER BY t.created_at DESC
      LIMIT 30
    `)
    .all(userRow.id, userRow.id);

  const questions = db
    .prepare('SELECT * FROM questions WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 10')
    .all(userRow.id);

  const posts = db
    .prepare('SELECT * FROM community_posts WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 10')
    .all(userRow.id);

  const answersCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM answers WHERE user_id = ? AND is_deleted = 0 AND is_removed = 0')
    .get(userRow.id).cnt;

  res.json({
    profile: sanitizeUser(userRow),
    stats: {
      followersCount,
      followingCount,
      questionsCount: questions.length,
      answersCount,
      postsCount: posts.length,
    },
    isFollowing,
    reputationHistory,
    reputationTransfers,
    recentQuestions: questions,
    recentPosts: posts,
  });
});

router.post('/:id/follow', requireAuth, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot follow yourself.' });
  }
  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId);
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const existing = db
    .prepare('SELECT id FROM follows WHERE follower_id = ? AND following_id = ?')
    .get(req.user.id, targetId);

  if (existing) {
    db.prepare('DELETE FROM follows WHERE id = ?').run(existing.id);
    return res.json({ following: false });
  }

  const now = new Date().toISOString();
  db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
    req.user.id,
    targetId,
    now
  );
  db.prepare(`
    INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
    VALUES (?, ?, 'follow', 'New follower', ?, ?, ?)
  `).run(
    targetId,
    req.user.id,
    `${req.user.username} started following you.`,
    `/profile/${req.user.id}`,
    now
  );

  res.json({ following: true });
});

export default router;
