import express from 'express';
import { db, withTransaction } from '../db.js';
import { PLANS, REPUTATION_RULES } from '../config.js';
import { applyReputationChange, hasPrivilege } from '../utils/reputation.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function getTodayQuestionCount(userId) {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  return db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM questions WHERE user_id = ? AND substr(created_at, 1, 10) = ?`
    )
    .get(userId, todayPrefix).cnt;
}

router.get('/quota', requireAuth, (req, res) => {
  const plan = PLANS[req.user.subscriptionPlan] || PLANS.free;
  const usedToday = getTodayQuestionCount(req.user.id);
  res.json({
    planId: plan.id,
    planName: plan.name,
    dailyLimit: plan.dailyQuestionLimit,
    usedToday,
    remainingToday:
      plan.dailyQuestionLimit === null ? null : Math.max(0, plan.dailyQuestionLimit - usedToday),
  });
});

router.get('/', (req, res) => {
  const q = (req.query.q || '').trim().toLowerCase();
  const tag = (req.query.tag || '').trim().toLowerCase();
  const sort = req.query.sort || 'newest';
  const filter = req.query.filter || 'all';
  const minVotes = Number(req.query.minVotes || 0);
  const dateRange = req.query.dateRange || 'all';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(30, Math.max(1, Number(req.query.limit || 10)));

  const userPlan = req.user ? PLANS[req.user.subscriptionPlan] || PLANS.free : PLANS.free;
  const canAdvancedSearch = userPlan.searchTier === 'advanced' || userPlan.searchTier === 'highest';
  const hasGoldSearchPriority = userPlan.searchTier === 'highest';

  const advancedRequested =
    filter !== 'all' || minVotes > 0 || (dateRange && dateRange !== 'all');
  const searchTierRestricted = advancedRequested && !canAdvancedSearch;

  const rows = db
    .prepare(`
      SELECT q.*,
             u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan,
             (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.id AND a.is_deleted = 0 AND a.is_removed = 0) AS answers_count
      FROM questions q
      JOIN users u ON u.id = q.user_id
      WHERE q.is_removed = 0
    `)
    .all();

  const nowMs = Date.now();
  let filtered = rows.filter((item) => {
    if (q) {
      const hay = `${item.title} ${item.body} ${item.tags}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (tag) {
      const tags = item.tags
        .toLowerCase()
        .split(',')
        .map((t) => t.trim());
      if (!tags.includes(tag)) return false;
    }
    if (canAdvancedSearch) {
      if (filter === 'accepted' && !item.accepted_answer_id) return false;
      if (filter === 'unanswered' && item.answers_count > 0) return false;
      if (filter === 'closed' && !item.is_closed) return false;
      if (minVotes > 0 && item.upvotes - item.downvotes < minVotes) return false;
      if (dateRange === '7d' && nowMs - new Date(item.created_at).getTime() > 7 * 86_400_000) {
        return false;
      }
      if (dateRange === '30d' && nowMs - new Date(item.created_at).getTime() > 30 * 86_400_000) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (hasGoldSearchPriority) {
      const planBoost = (p) => (p === 'gold' ? 2 : p === 'silver' ? 1 : 0);
      const diff = planBoost(b.author_plan) - planBoost(a.author_plan);
      if (diff !== 0 && q) return diff;
    }
    if (sort === 'votes') {
      return b.upvotes - b.downvotes - (a.upvotes - a.downvotes);
    }
    if (sort === 'unanswered') {
      return a.answers_count - b.answers_count || b.id - a.id;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const total = filtered.length;
  const start = (page - 1) * limit;
  const items = filtered.slice(start, start + limit);

  res.json({
    questions: items,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    searchTier: userPlan.searchTier,
    searchTierRestricted,
  });
});

router.post('/', requireAuth, (req, res) => {
  const { title, body, tags = '' } = req.body || {};
  if (!title?.trim() || !body?.trim()) {
    return res.status(400).json({ error: 'Question title and body are required.' });
  }

  const plan = PLANS[req.user.subscriptionPlan] || PLANS.free;
  const usedToday = getTodayQuestionCount(req.user.id);

  if (plan.dailyQuestionLimit !== null && usedToday >= plan.dailyQuestionLimit) {
    return res.status(403).json({
      error: `Daily limit reached: your ${plan.name} Plan allows ${plan.dailyQuestionLimit} question(s) per day. Upgrade your membership to post more questions.`,
      code: 'DAILY_QUESTION_LIMIT_REACHED',
      limit: plan.dailyQuestionLimit,
      usedToday,
    });
  }

  const cleanTags = tags
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
    .filter(Boolean)
    .slice(0, 5)
    .join(',');

  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO questions (user_id, title, body, tags, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, title.trim(), body.trim(), cleanTags || 'general', now, now);

  const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ question: created });
});

router.get('/:id', (req, res) => {
  const id = Number(req.params.id);
  const question = db
    .prepare(`
      SELECT q.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan
      FROM questions q
      JOIN users u ON u.id = q.user_id
      WHERE q.id = ? AND q.is_removed = 0
    `)
    .get(id);

  if (!question) {
    return res.status(404).json({ error: 'Question not found.' });
  }

  db.prepare('UPDATE questions SET views = views + 1 WHERE id = ?').run(id);
  question.views += 1;

  const answers = db
    .prepare(`
      SELECT a.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan
      FROM answers a
      JOIN users u ON u.id = a.user_id
      WHERE a.question_id = ? AND a.is_deleted = 0 AND a.is_removed = 0
      ORDER BY a.is_accepted DESC, (a.upvotes - a.downvotes) DESC, a.created_at ASC
    `)
    .all(id);

  let myQuestionVote = 0;
  let bookmarked = false;
  let myCloseVoted = false;
  const answerVotes = {};

  if (req.user) {
    const qv = db
      .prepare("SELECT value FROM votes WHERE user_id = ? AND target_type = 'question' AND target_id = ?")
      .get(req.user.id, id);
    myQuestionVote = qv ? qv.value : 0;

    bookmarked = Boolean(
      db
        .prepare("SELECT id FROM bookmarks WHERE user_id = ? AND target_type = 'question' AND target_id = ?")
        .get(req.user.id, id)
    );

    myCloseVoted = Boolean(
      db
        .prepare('SELECT id FROM question_close_votes WHERE question_id = ? AND user_id = ?')
        .get(id, req.user.id)
    );

    const avRows = db
      .prepare("SELECT target_id, value FROM votes WHERE user_id = ? AND target_type = 'answer'")
      .all(req.user.id);
    for (const row of avRows) {
      answerVotes[row.target_id] = row.value;
    }
  }

  res.json({
    question,
    answers: answers.map((a) => ({ ...a, myVote: answerVotes[a.id] || 0 })),
    myQuestionVote,
    bookmarked,
    myCloseVoted,
  });
});

router.put('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const question = db.prepare('SELECT * FROM questions WHERE id = ? AND is_removed = 0').get(id);
  if (!question) return res.status(404).json({ error: 'Question not found.' });

  const isOwner = question.user_id === req.user.id;
  if (!isOwner && !hasPrivilege(req.user, 100)) {
    return res.status(403).json({
      error: 'Editing other users’ posts requires at least 100 reputation points.',
    });
  }

  const { title, body, tags } = req.body || {};
  const cleanTags =
    tags !== undefined
      ? tags
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter(Boolean)
          .slice(0, 5)
          .join(',')
      : null;

  db.prepare(`
    UPDATE questions SET
      title = COALESCE(?, title),
      body = COALESCE(?, body),
      tags = COALESCE(?, tags),
      updated_at = ?
    WHERE id = ?
  `).run(title?.trim() || null, body?.trim() || null, cleanTags, new Date().toISOString(), id);

  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  res.json({ question: updated });
});

router.post('/:id/vote', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const value = Number(req.body?.value);
  if (value !== 1 && value !== -1) {
    return res.status(400).json({ error: 'Vote value must be 1 or -1.' });
  }

  const question = db.prepare('SELECT * FROM questions WHERE id = ? AND is_removed = 0').get(id);
  if (!question) return res.status(404).json({ error: 'Question not found.' });
  if (question.user_id === req.user.id) {
    return res.status(400).json({ error: 'You cannot vote on your own question.' });
  }

  const existing = db
    .prepare("SELECT * FROM votes WHERE user_id = ? AND target_type = 'question' AND target_id = ?")
    .get(req.user.id, id);

  let upDelta = 0;
  let downDelta = 0;
  let newMyVote = value;

  withTransaction(() => {
    if (!existing) {
      db.prepare(
        "INSERT INTO votes (user_id, target_type, target_id, value, created_at) VALUES (?, 'question', ?, ?, ?)"
      ).run(req.user.id, id, value, new Date().toISOString());
      if (value === 1) upDelta = 1;
      else downDelta = 1;
    } else if (existing.value === value) {
      db.prepare('DELETE FROM votes WHERE id = ?').run(existing.id);
      if (value === 1) upDelta = -1;
      else downDelta = -1;
      newMyVote = 0;
    } else {
      db.prepare('UPDATE votes SET value = ? WHERE id = ?').run(value, existing.id);
      if (value === 1) {
        upDelta = 1;
        downDelta = -1;
      } else {
        upDelta = -1;
        downDelta = 1;
      }
    }

    const newUpvotes = Math.max(0, question.upvotes + upDelta);
    const newDownvotes = Math.max(0, question.downvotes + downDelta);
    db.prepare('UPDATE questions SET upvotes = ?, downvotes = ? WHERE id = ?').run(
      newUpvotes,
      newDownvotes,
      id
    );

    // Downvote received -> -2 reputation
    if (downDelta > 0) {
      applyReputationChange({
        userId: question.user_id,
        delta: REPUTATION_RULES.DOWNVOTE_RECEIVED,
        eventType: 'downvote_received',
        description: `Received a downvote on question "${question.title.slice(0, 50)}"`,
        referenceType: 'question',
        referenceId: id,
      });
    }

    // Question >= 10 upvotes -> +2 reputation once
    if (newUpvotes >= 10 && !question.milestone_10_upvotes_awarded) {
      db.prepare('UPDATE questions SET milestone_10_upvotes_awarded = 1 WHERE id = ?').run(id);
      applyReputationChange({
        userId: question.user_id,
        delta: REPUTATION_RULES.QUESTION_10_UPVOTES,
        eventType: 'question_10_upvotes',
        description: `Question "${question.title.slice(0, 50)}" reached 10 upvotes (+2 bonus)`,
        referenceType: 'question',
        referenceId: id,
      });
    }
  });

  const updated = db.prepare('SELECT upvotes, downvotes FROM questions WHERE id = ?').get(id);
  res.json({ ...updated, myVote: newMyVote });
});

router.post('/:id/answers', requireAuth, (req, res) => {
  const questionId = Number(req.params.id);
  const { body } = req.body || {};
  if (!body?.trim()) {
    return res.status(400).json({ error: 'Answer body is required.' });
  }

  const question = db
    .prepare('SELECT * FROM questions WHERE id = ? AND is_removed = 0')
    .get(questionId);
  if (!question) return res.status(404).json({ error: 'Question not found.' });
  if (question.is_closed) {
    return res.status(400).json({ error: 'This question is closed and cannot receive new answers.' });
  }

  const now = new Date().toISOString();
  const answerId = withTransaction(() => {
    const resInsert = db.prepare(`
      INSERT INTO answers (question_id, user_id, body, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(questionId, req.user.id, body.trim(), now, now);
    const aId = Number(resInsert.lastInsertRowid);

    // +5 reputation for posting an answer
    applyReputationChange({
      userId: req.user.id,
      delta: REPUTATION_RULES.POST_ANSWER,
      eventType: 'post_answer',
      description: `Posted an answer on "${question.title.slice(0, 50)}"`,
      referenceType: 'answer',
      referenceId: aId,
    });

    if (question.user_id !== req.user.id) {
      db.prepare(`
        INSERT INTO notifications (user_id, actor_id, type, title, message, link, created_at)
        VALUES (?, ?, 'comment', 'New answer to your question', ?, ?, ?)
      `).run(
        question.user_id,
        req.user.id,
        `${req.user.username} answered "${question.title.slice(0, 50)}"`,
        `/questions/${questionId}`,
        now
      );
    }
    return aId;
  });

  const created = db
    .prepare(`
      SELECT a.*, u.username, u.full_name, u.reputation AS author_reputation, u.subscription_plan AS author_plan
      FROM answers a JOIN users u ON u.id = a.user_id WHERE a.id = ?
    `)
    .get(answerId);

  res.status(201).json({ answer: { ...created, myVote: 0 } });
});

router.post('/:questionId/answers/:answerId/vote', requireAuth, (req, res) => {
  const answerId = Number(req.params.answerId);
  const value = Number(req.body?.value);
  if (value !== 1 && value !== -1) {
    return res.status(400).json({ error: 'Vote value must be 1 or -1.' });
  }

  const answer = db
    .prepare('SELECT * FROM answers WHERE id = ? AND is_deleted = 0 AND is_removed = 0')
    .get(answerId);
  if (!answer) return res.status(404).json({ error: 'Answer not found.' });
  if (answer.user_id === req.user.id) {
    return res.status(400).json({ error: 'You cannot vote on your own answer.' });
  }

  const existing = db
    .prepare("SELECT * FROM votes WHERE user_id = ? AND target_type = 'answer' AND target_id = ?")
    .get(req.user.id, answerId);

  let upDelta = 0;
  let downDelta = 0;
  let newMyVote = value;

  withTransaction(() => {
    if (!existing) {
      db.prepare(
        "INSERT INTO votes (user_id, target_type, target_id, value, created_at) VALUES (?, 'answer', ?, ?, ?)"
      ).run(req.user.id, answerId, value, new Date().toISOString());
      if (value === 1) upDelta = 1;
      else downDelta = 1;
    } else if (existing.value === value) {
      db.prepare('DELETE FROM votes WHERE id = ?').run(existing.id);
      if (value === 1) upDelta = -1;
      else downDelta = -1;
      newMyVote = 0;
    } else {
      db.prepare('UPDATE votes SET value = ? WHERE id = ?').run(value, existing.id);
      if (value === 1) {
        upDelta = 1;
        downDelta = -1;
      } else {
        upDelta = -1;
        downDelta = 1;
      }
    }

    const newUp = Math.max(0, answer.upvotes + upDelta);
    const newDown = Math.max(0, answer.downvotes + downDelta);
    db.prepare('UPDATE answers SET upvotes = ?, downvotes = ? WHERE id = ?').run(
      newUp,
      newDown,
      answerId
    );

    if (downDelta > 0) {
      applyReputationChange({
        userId: answer.user_id,
        delta: REPUTATION_RULES.DOWNVOTE_RECEIVED,
        eventType: 'downvote_received',
        description: 'Received a downvote on an answer',
        referenceType: 'answer',
        referenceId: answerId,
      });
    }

    if (newUp >= 5 && !answer.milestone_5_upvotes_awarded) {
      db.prepare('UPDATE answers SET milestone_5_upvotes_awarded = 1 WHERE id = ?').run(answerId);
      applyReputationChange({
        userId: answer.user_id,
        delta: REPUTATION_RULES.ANSWER_5_UPVOTES,
        eventType: 'answer_5_upvotes',
        description: 'Answer reached 5 upvotes milestone (+5 bonus)',
        referenceType: 'answer',
        referenceId: answerId,
      });
    }
  });

  const updated = db.prepare('SELECT upvotes, downvotes FROM answers WHERE id = ?').get(answerId);
  res.json({ ...updated, myVote: newMyVote });
});

router.post('/:questionId/answers/:answerId/accept', requireAuth, (req, res) => {
  const questionId = Number(req.params.questionId);
  const answerId = Number(req.params.answerId);

  const question = db
    .prepare('SELECT * FROM questions WHERE id = ? AND is_removed = 0')
    .get(questionId);
  if (!question) return res.status(404).json({ error: 'Question not found.' });
  if (question.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the question author can accept an answer.' });
  }

  const answer = db
    .prepare('SELECT * FROM answers WHERE id = ? AND question_id = ? AND is_deleted = 0 AND is_removed = 0')
    .get(answerId, questionId);
  if (!answer) return res.status(404).json({ error: 'Answer not found.' });

  if (answer.is_accepted) {
    return res.json({ alreadyAccepted: true });
  }

  withTransaction(() => {
    db.prepare('UPDATE answers SET is_accepted = 0 WHERE question_id = ?').run(questionId);
    db.prepare('UPDATE answers SET is_accepted = 1 WHERE id = ?').run(answerId);
    db.prepare('UPDATE questions SET accepted_answer_id = ? WHERE id = ?').run(answerId, questionId);

    if (answer.user_id !== req.user.id) {
      applyReputationChange({
        userId: answer.user_id,
        delta: REPUTATION_RULES.ACCEPTED_ANSWER,
        eventType: 'accepted_answer',
        description: `Answer accepted on "${question.title.slice(0, 50)}" (+10 rep)`,
        referenceType: 'answer',
        referenceId: answerId,
      });
    }
  });

  res.json({ success: true, acceptedAnswerId: answerId });
});

router.delete('/:questionId/answers/:answerId', requireAuth, (req, res) => {
  const questionId = Number(req.params.questionId);
  const answerId = Number(req.params.answerId);
  const answer = db
    .prepare('SELECT * FROM answers WHERE id = ? AND question_id = ? AND is_deleted = 0')
    .get(answerId, questionId);

  if (!answer) return res.status(404).json({ error: 'Answer not found.' });
  if (answer.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'You can only delete your own answers.' });
  }

  withTransaction(() => {
    db.prepare('UPDATE answers SET is_deleted = 1 WHERE id = ?').run(answerId);
    if (answer.user_id === req.user.id) {
      applyReputationChange({
        userId: req.user.id,
        delta: REPUTATION_RULES.DELETE_OWN_ANSWER,
        eventType: 'delete_own_answer',
        description: 'Deleted your own answer (-5 rep)',
        referenceType: 'answer',
        referenceId: answerId,
      });
    }
  });

  res.json({ success: true });
});

router.post('/:id/close-vote', requireAuth, (req, res) => {
  const questionId = Number(req.params.id);
  const reason = (req.body?.reason || 'Needs focus / Off-topic').trim();

  if (!hasPrivilege(req.user, 250)) {
    return res.status(403).json({
      error: 'Voting to close questions requires at least 250 reputation points.',
      code: 'PRIVILEGE_REQUIRED',
      requiredReputation: 250,
    });
  }

  const question = db
    .prepare('SELECT * FROM questions WHERE id = ? AND is_removed = 0')
    .get(questionId);
  if (!question) return res.status(404).json({ error: 'Question not found.' });
  if (question.is_closed) return res.json({ alreadyClosed: true, isClosed: true });

  const existing = db
    .prepare('SELECT id FROM question_close_votes WHERE question_id = ? AND user_id = ?')
    .get(questionId, req.user.id);
  if (existing) {
    return res.status(400).json({ error: 'You have already voted to close this question.' });
  }

  db.prepare(
    'INSERT INTO question_close_votes (question_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)'
  ).run(questionId, req.user.id, reason, new Date().toISOString());

  const newCount = question.close_votes_count + 1;
  const shouldClose = req.user.role === 'admin' || newCount >= 3;
  db.prepare('UPDATE questions SET close_votes_count = ?, is_closed = ?, closed_reason = ? WHERE id = ?').run(
    newCount,
    shouldClose ? 1 : 0,
    shouldClose ? reason : question.closed_reason,
    questionId
  );

  res.json({ closeVotesCount: newCount, isClosed: shouldClose });
});

router.post('/:id/bookmark', requireAuth, (req, res) => {
  const questionId = Number(req.params.id);
  const existing = db
    .prepare("SELECT id FROM bookmarks WHERE user_id = ? AND target_type = 'question' AND target_id = ?")
    .get(req.user.id, questionId);

  if (existing) {
    db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
    return res.json({ bookmarked: false });
  }

  const plan = PLANS[req.user.subscriptionPlan] || PLANS.free;
  if (plan.maxBookmarks !== null) {
    const totalBookmarks = db
      .prepare('SELECT COUNT(*) AS cnt FROM bookmarks WHERE user_id = ?')
      .get(req.user.id).cnt;
    if (totalBookmarks >= plan.maxBookmarks) {
      return res.status(403).json({
        error: `Bookmark limit reached (${plan.maxBookmarks}) on ${plan.name} Plan. Upgrade to Silver or Gold for unlimited bookmarks.`,
        code: 'BOOKMARK_LIMIT_REACHED',
      });
    }
  }

  db.prepare(
    "INSERT INTO bookmarks (user_id, target_type, target_id, created_at) VALUES (?, 'question', ?, ?)"
  ).run(req.user.id, questionId, new Date().toISOString());

  res.json({ bookmarked: true });
});

export default router;
