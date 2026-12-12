import express from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { PLANS, UPLOADS_DIR } from '../config.js';
import { hasPrivilege } from '../utils/reputation.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.png').toLowerCase() || '.png';
    cb(null, `post-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpe?g|gif|webp|svg\+xml)$/i.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (PNG, JPG, GIF, WEBP) are allowed.'));
    }
  },
});

function extractHashtags(content = '', explicitTags = '') {
  const fromContent = Array.from(content.matchAll(/#([a-zA-Z0-9_]+)/g)).map((m) =>
    m[1].toLowerCase()
  );
  const fromExplicit = explicitTags
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
    .filter(Boolean);
  return Array.from(new Set([...fromContent, ...fromExplicit])).slice(0, 10);
}

function notifyMentions({ text, actorId, actorUsername, link, contextLabel }) {
  const usernames = Array.from(
    new Set(Array.from((text || '').matchAll(/@([a-zA-Z0-9_]+)/g)).map((m) => m[1].toLowerCase()))
  );
  if (usernames.length === 0) return;

  const now = new Date().toISOString();
  for (const uname of usernames) {
    const target = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(uname);
    if (target && target.id !== actorId) {
      db.prepare(`
        INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
        VALUES (?, ?, 'mention', 'You were mentioned', ?, ?, ?)
      `).run(target.id, actorId, `@${actorUsername} mentioned you in ${contextLabel}.`, link, now);
    }
  }
}

router.post('/upload-image', requireAuth, upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file provided.' });
  }
  res.json({ imageUrl: `/uploads/${req.file.filename}` });
});

router.get('/hashtags/trending', (_req, res) => {
  const posts = db
    .prepare('SELECT hashtags, likes_count, comments_count FROM community_posts WHERE is_removed = 0')
    .all();

  const tagMap = new Map();
  for (const p of posts) {
    const score = 1 + p.likes_count + p.comments_count * 2;
    for (const raw of (p.hashtags || '').split(',')) {
      const tag = raw.trim().toLowerCase();
      if (!tag) continue;
      const entry = tagMap.get(tag) || { tag, count: 0, score: 0 };
      entry.count += 1;
      entry.score += score;
      tagMap.set(tag, entry);
    }
  }

  const trending = Array.from(tagMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  res.json({ hashtags: trending });
});

router.get('/', (req, res) => {
  const tab = req.query.tab || 'all'; // 'all' | 'following' | 'trending' | 'gold_lounge'
  const hashtag = (req.query.hashtag || '').trim().toLowerCase().replace(/^#/, '');
  const postType = (req.query.postType || '').trim();
  const q = (req.query.q || '').trim().toLowerCase();
  const focusPostId = Number(req.query.postId || 0) || null;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(25, Math.max(1, Number(req.query.limit || 6)));

  if (tab === 'gold_lounge') {
    if (!req.user || (req.user.subscriptionPlan !== 'gold' && req.user.role !== 'admin')) {
      return res.status(403).json({
        error: 'Exclusive Gold Lounge feed is reserved for Gold Plan members.',
        code: 'GOLD_EXCLUSIVE_REQUIRED',
      });
    }
  }

  let followingIds = new Set();
  if (req.user) {
    const fRows = db
      .prepare('SELECT following_id FROM follows WHERE follower_id = ?')
      .all(req.user.id);
    followingIds = new Set(fRows.map((r) => r.following_id));
  }

  const rows = db
    .prepare(`
      SELECT p.*,
             u.username, u.full_name, u.reputation AS author_reputation,
             u.subscription_plan AS author_plan, u.role AS author_role
      FROM community_posts p
      JOIN users u ON u.id = p.user_id
      WHERE p.is_removed = 0 AND u.is_suspended = 0
    `)
    .all();

  let filtered = rows.filter((p) => {
    if (tab === 'following') {
      if (!req.user) return false;
      if (p.user_id !== req.user.id && !followingIds.has(p.user_id)) return false;
    }
    if (tab === 'gold_lounge' && p.author_plan !== 'gold' && p.author_role !== 'admin') {
      return false;
    }
    if (hashtag) {
      const tags = (p.hashtags || '')
        .toLowerCase()
        .split(',')
        .map((t) => t.trim());
      if (!tags.includes(hashtag)) return false;
    }
    if (postType && p.post_type !== postType) return false;
    if (q) {
      const hay = `${p.title} ${p.content} ${p.hashtags} ${p.username}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (focusPostId && p.id !== focusPostId) return false;
    return true;
  });

  if (tab === 'trending') {
    filtered.sort((a, b) => {
      const score = (x) =>
        x.likes_count * 2 + x.comments_count * 3 + x.shares_count * 4 + x.bookmarks_count * 2;
      return score(b) - score(a) || b.id - a.id;
    });
  } else {
    filtered.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id
    );
  }

  const total = filtered.length;
  const start = (page - 1) * limit;
  const sliced = filtered.slice(start, start + limit);
  const hasMore = start + limit < total;

  let likedSet = new Set();
  let bookmarkedSet = new Set();
  if (req.user) {
    likedSet = new Set(
      db.prepare('SELECT post_id FROM post_likes WHERE user_id = ?').all(req.user.id).map((r) => r.post_id)
    );
    bookmarkedSet = new Set(
      db
        .prepare("SELECT target_id FROM bookmarks WHERE user_id = ? AND target_type = 'post'")
        .all(req.user.id)
        .map((r) => r.target_id)
    );
  }

  const posts = sliced.map((p) => ({
    ...p,
    hashtagsList: (p.hashtags || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    engagementScore:
      p.likes_count * 2 + p.comments_count * 3 + p.shares_count * 4 + p.bookmarks_count * 2,
    likedByMe: likedSet.has(p.id),
    bookmarkedByMe: bookmarkedSet.has(p.id),
    followingAuthor: followingIds.has(p.user_id),
  }));

  res.json({
    posts,
    page,
    limit,
    total,
    hasMore,
    nextPage: hasMore ? page + 1 : null,
  });
});

router.post('/', requireAuth, (req, res) => {
  const {
    postType = 'update',
    title = '',
    content,
    codeSnippet = '',
    codeLanguage = 'javascript',
    imageUrl = '',
    projectUrl = '',
    hashtags = '',
  } = req.body || {};

  const allowedTypes = ['update', 'image', 'code', 'project', 'achievement'];
  if (!allowedTypes.includes(postType)) {
    return res.status(400).json({ error: 'Invalid post type.' });
  }
  if (!content?.trim()) {
    return res.status(400).json({ error: 'Post content is required.' });
  }

  const extractedTags = extractHashtags(content, hashtags);
  const now = new Date().toISOString();

  const insertRes = db.prepare(`
    INSERT INTO community_posts (
      user_id, post_type, title, content, code_snippet, code_language,
      image_url, project_url, hashtags, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    postType,
    title.trim(),
    content.trim(),
    codeSnippet,
    codeLanguage,
    imageUrl.trim(),
    projectUrl.trim(),
    extractedTags.join(','),
    now,
    now
  );

  const postId = Number(insertRes.lastInsertRowid);
  notifyMentions({
    text: content,
    actorId: req.user.id,
    actorUsername: req.user.username,
    link: `/feed?post=${postId}`,
    contextLabel: 'a community post',
  });

  const post = db
    .prepare(`
      SELECT p.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan, u.role AS author_role
      FROM community_posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
    `)
    .get(postId);

  res.status(201).json({
    post: {
      ...post,
      hashtagsList: extractedTags,
      likedByMe: false,
      bookmarkedByMe: false,
      followingAuthor: false,
    },
  });
});

router.put('/:id', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });

  const isOwner = existing.user_id === req.user.id;
  if (!isOwner && !hasPrivilege(req.user, 100)) {
    return res.status(403).json({
      error: 'Editing other community members’ posts requires at least 100 reputation points.',
    });
  }

  const { title, content, codeSnippet, codeLanguage, projectUrl, hashtags } = req.body || {};
  const nextContent = content !== undefined ? content.trim() : existing.content;
  const nextTags =
    content !== undefined || hashtags !== undefined
      ? extractHashtags(nextContent, hashtags !== undefined ? hashtags : existing.hashtags).join(',')
      : existing.hashtags;

  db.prepare(`
    UPDATE community_posts SET
      title = COALESCE(?, title),
      content = ?,
      code_snippet = COALESCE(?, code_snippet),
      code_language = COALESCE(?, code_language),
      project_url = COALESCE(?, project_url),
      hashtags = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    title !== undefined ? title.trim() : null,
    nextContent,
    codeSnippet !== undefined ? codeSnippet : null,
    codeLanguage !== undefined ? codeLanguage : null,
    projectUrl !== undefined ? projectUrl.trim() : null,
    nextTags,
    new Date().toISOString(),
    postId
  );

  const updated = db
    .prepare(`
      SELECT p.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan, u.role AS author_role
      FROM community_posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?
    `)
    .get(postId);

  res.json({
    post: {
      ...updated,
      hashtagsList: (updated.hashtags || '').split(',').filter(Boolean),
    },
  });
});

router.delete('/:id', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });

  if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'You can only delete your own posts.' });
  }

  db.prepare('UPDATE community_posts SET is_removed = 1 WHERE id = ?').run(postId);
  res.json({ success: true });
});

router.post('/:id/like', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const post = db
    .prepare('SELECT * FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const existing = db
    .prepare('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?')
    .get(postId, req.user.id);

  if (existing) {
    db.prepare('DELETE FROM post_likes WHERE id = ?').run(existing.id);
    db.prepare('UPDATE community_posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(postId);
    const updated = db.prepare('SELECT likes_count FROM community_posts WHERE id = ?').get(postId);
    return res.json({ liked: false, likesCount: updated.likes_count });
  }

  const now = new Date().toISOString();
  db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
    postId,
    req.user.id,
    now
  );
  db.prepare('UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = ?').run(postId);

  if (post.user_id !== req.user.id) {
    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, ?, 'like', 'Post liked', ?, ?, ?)
    `).run(
      post.user_id,
      req.user.id,
      `${req.user.username} liked your post "${(post.title || post.content).slice(0, 45)}".`,
      `/feed?post=${postId}`,
      now
    );
  }

  const updated = db.prepare('SELECT likes_count FROM community_posts WHERE id = ?').get(postId);
  res.json({ liked: true, likesCount: updated.likes_count });
});

router.post('/:id/share', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const post = db
    .prepare('SELECT id FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  db.prepare('UPDATE community_posts SET shares_count = shares_count + 1 WHERE id = ?').run(postId);
  const updated = db.prepare('SELECT shares_count FROM community_posts WHERE id = ?').get(postId);
  res.json({ sharesCount: updated.shares_count });
});

router.post('/:id/bookmark', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const post = db
    .prepare('SELECT id FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const existing = db
    .prepare("SELECT id FROM bookmarks WHERE user_id = ? AND target_type = 'post' AND target_id = ?")
    .get(req.user.id, postId);

  if (existing) {
    db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
    db.prepare(
      'UPDATE community_posts SET bookmarks_count = MAX(0, bookmarks_count - 1) WHERE id = ?'
    ).run(postId);
    const updated = db.prepare('SELECT bookmarks_count FROM community_posts WHERE id = ?').get(postId);
    return res.json({ bookmarked: false, bookmarksCount: updated.bookmarks_count });
  }

  const plan = PLANS[req.user.subscriptionPlan] || PLANS.free;
  if (plan.maxBookmarks !== null) {
    const total = db
      .prepare('SELECT COUNT(*) AS cnt FROM bookmarks WHERE user_id = ?')
      .get(req.user.id).cnt;
    if (total >= plan.maxBookmarks) {
      return res.status(403).json({
        error: `Bookmark limit reached (${plan.maxBookmarks}) on ${plan.name} Plan. Upgrade to Silver or Gold for unlimited bookmarks.`,
        code: 'BOOKMARK_LIMIT_REACHED',
      });
    }
  }

  db.prepare(
    "INSERT INTO bookmarks (user_id, target_type, target_id, created_at) VALUES (?, 'post', ?, ?)"
  ).run(req.user.id, postId, new Date().toISOString());
  db.prepare('UPDATE community_posts SET bookmarks_count = bookmarks_count + 1 WHERE id = ?').run(
    postId
  );

  const updated = db.prepare('SELECT bookmarks_count FROM community_posts WHERE id = ?').get(postId);
  res.json({ bookmarked: true, bookmarksCount: updated.bookmarks_count });
});

router.get('/:id/comments', (req, res) => {
  const postId = Number(req.params.id);
  const rows = db
    .prepare(`
      SELECT c.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan
      FROM post_comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ? AND c.is_removed = 0
      ORDER BY c.created_at ASC
    `)
    .all(postId);

  const byId = new Map();
  const roots = [];
  for (const r of rows) {
    byId.set(r.id, { ...r, replies: [] });
  }
  for (const r of rows) {
    const node = byId.get(r.id);
    if (r.parent_comment_id && byId.has(r.parent_comment_id)) {
      byId.get(r.parent_comment_id).replies.push(node);
    } else {
      roots.push(node);
    }
  }

  res.json({ comments: roots });
});

router.post('/:id/comments', requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  const { content, parentCommentId = null } = req.body || {};
  if (!content?.trim()) {
    return res.status(400).json({ error: 'Comment content is required.' });
  }

  const post = db
    .prepare('SELECT * FROM community_posts WHERE id = ? AND is_removed = 0')
    .get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  // Commenting without restrictions unlocked at 50 reputation
  if (!hasPrivilege(req.user, 50)) {
    const today = new Date().toISOString().slice(0, 10);
    const todayComments = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM post_comments WHERE user_id = ? AND substr(created_at, 1, 10) = ?"
      )
      .get(req.user.id, today).cnt;
    if (todayComments >= 3) {
      return res.status(403).json({
        error:
          'Users under 50 reputation are limited to 3 comments per day. Reach 50 reputation to comment without restrictions.',
        code: 'COMMENT_PRIVILEGE_RESTRICTED',
      });
    }
  }

  const now = new Date().toISOString();
  const insertRes = db.prepare(`
    INSERT INTO post_comments (post_id, user_id, parent_comment_id, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(postId, req.user.id, parentCommentId ? Number(parentCommentId) : null, content.trim(), now);

  const commentId = Number(insertRes.lastInsertRowid);
  db.prepare('UPDATE community_posts SET comments_count = comments_count + 1 WHERE id = ?').run(postId);

  if (parentCommentId) {
    const parent = db.prepare('SELECT user_id FROM post_comments WHERE id = ?').get(Number(parentCommentId));
    if (parent && parent.user_id !== req.user.id) {
      db.prepare(`
        INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
        VALUES (?, ?, 'reply', 'New reply to your comment', ?, ?, ?)
      `).run(
        parent.user_id,
        req.user.id,
        `${req.user.username} replied: "${content.trim().slice(0, 60)}"`,
        `/feed?post=${postId}`,
        now
      );
    }
  } else if (post.user_id !== req.user.id) {
    db.prepare(`
      INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
      VALUES (?, ?, 'comment', 'New comment on your post', ?, ?, ?)
    `).run(
      post.user_id,
      req.user.id,
      `${req.user.username} commented: "${content.trim().slice(0, 60)}"`,
      `/feed?post=${postId}`,
      now
    );
  }

  notifyMentions({
    text: content,
    actorId: req.user.id,
    actorUsername: req.user.username,
    link: `/feed?post=${postId}`,
    contextLabel: 'a comment',
  });

  const created = db
    .prepare(`
      SELECT c.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan
      FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
    `)
    .get(commentId);

  res.status(201).json({ comment: { ...created, replies: [] } });
});

router.post('/report', requireAuth, (req, res) => {
  const { targetType, targetId, reason, details = '' } = req.body || {};
  const validTypes = ['post', 'question', 'answer', 'comment'];
  if (!validTypes.includes(targetType) || !targetId || !reason?.trim()) {
    return res.status(400).json({ error: 'Target type, target ID, and reason are required.' });
  }

  if (!hasPrivilege(req.user, 500)) {
    return res.status(403).json({
      error: 'Reporting inappropriate content requires at least 500 reputation points.',
      code: 'PRIVILEGE_REQUIRED',
      requiredReputation: 500,
    });
  }

  const tableMap = {
    post: 'community_posts',
    question: 'questions',
    answer: 'answers',
    comment: 'post_comments',
  };
  const targetRow = db
    .prepare(`SELECT id, user_id FROM ${tableMap[targetType]} WHERE id = ?`)
    .get(Number(targetId));
  if (!targetRow) {
    return res.status(404).json({ error: 'Target content not found.' });
  }

  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO reports (reporter_id, target_type, target_id, target_owner_id, reason, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    targetType,
    Number(targetId),
    targetRow.user_id,
    reason.trim(),
    details.trim(),
    now
  );

  res.status(201).json({ reportId: Number(result.lastInsertRowid), status: 'pending' });
});

export default router;
