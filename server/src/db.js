import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, UPLOADS_DIR, DEFAULT_SESSION_TIMEOUT_MINUTES } from './config.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'app.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, original] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(original, 'hex'), Buffer.from(derived, 'hex'));
}

export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      location TEXT DEFAULT '',
      skills TEXT DEFAULT '',
      github_url TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      profile_completed_bonus INTEGER DEFAULT 0,
      role TEXT DEFAULT 'user',
      reputation INTEGER DEFAULT 0,
      subscription_plan TEXT DEFAULT 'free',
      subscription_status TEXT DEFAULT 'active',
      subscription_renewal_date TEXT,
      preferred_language TEXT DEFAULT 'en',
      is_suspended INTEGER DEFAULT 0,
      suspended_until TEXT,
      suspension_reason TEXT DEFAULT '',
      warning_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      device_fingerprint TEXT NOT NULL,
      browser TEXT NOT NULL,
      os TEXT NOT NULL,
      device_type TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      location TEXT NOT NULL,
      is_trusted INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trusted_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      device_fingerprint TEXT NOT NULL,
      device_label TEXT NOT NULL,
      browser TEXT NOT NULL,
      os TEXT NOT NULL,
      last_used_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, device_fingerprint),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS login_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      identifier TEXT NOT NULL,
      status TEXT NOT NULL,
      browser TEXT NOT NULL,
      os TEXT NOT NULL,
      device_type TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      location TEXT NOT NULL,
      is_new_device INTEGER DEFAULT 0,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      channel TEXT NOT NULL,
      target TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      metadata TEXT DEFAULT '{}',
      attempts INTEGER DEFAULT 0,
      verified INTEGER DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS forgot_password_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      request_date TEXT NOT NULL,
      channel TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags TEXT NOT NULL,
      accepted_answer_id INTEGER,
      upvotes INTEGER DEFAULT 0,
      downvotes INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0,
      close_votes_count INTEGER DEFAULT 0,
      is_closed INTEGER DEFAULT 0,
      closed_reason TEXT DEFAULT '',
      milestone_10_upvotes_awarded INTEGER DEFAULT 0,
      is_removed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      upvotes INTEGER DEFAULT 0,
      downvotes INTEGER DEFAULT 0,
      is_accepted INTEGER DEFAULT 0,
      milestone_5_upvotes_awarded INTEGER DEFAULT 0,
      is_deleted INTEGER DEFAULT 0,
      is_removed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      value INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, target_type, target_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS question_close_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(question_id, user_id),
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      post_type TEXT NOT NULL,
      title TEXT DEFAULT '',
      content TEXT NOT NULL,
      code_snippet TEXT DEFAULT '',
      code_language TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      project_url TEXT DEFAULT '',
      hashtags TEXT DEFAULT '',
      likes_count INTEGER DEFAULT 0,
      comments_count INTEGER DEFAULT 0,
      shares_count INTEGER DEFAULT 0,
      bookmarks_count INTEGER DEFAULT 0,
      is_removed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(post_id, user_id),
      FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      parent_comment_id INTEGER,
      content TEXT NOT NULL,
      is_removed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, target_type, target_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS follows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      follower_id INTEGER NOT NULL,
      following_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(follower_id, following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      actor_id INTEGER,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT DEFAULT '',
      is_read INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      target_owner_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      details TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      reviewed_by INTEGER,
      resolution_note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reputation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      description TEXT NOT NULL,
      reference_type TEXT DEFAULT '',
      reference_id INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reputation_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      transfer_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subscriptions_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_id TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      amount_inr INTEGER NOT NULL,
      currency TEXT DEFAULT 'INR',
      provider TEXT NOT NULL,
      provider_order_id TEXT NOT NULL,
      provider_payment_id TEXT NOT NULL,
      invoice_number TEXT UNIQUE NOT NULL,
      billing_name TEXT NOT NULL,
      billing_email TEXT NOT NULL,
      billing_address TEXT DEFAULT '',
      status TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS communications_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      otp_preview TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_posts_feed ON community_posts(is_removed, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_questions_list ON questions(is_removed, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reputation_logs_user ON reputation_logs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, is_active, last_active_at DESC);
  `);
}

export function seedIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (countRow.cnt > 0) return;

  const now = new Date();
  const iso = (offsetMinutes = 0) =>
    new Date(now.getTime() + offsetMinutes * 60_000).toISOString();
  const futureDays = (days) =>
    new Date(now.getTime() + days * 86_400_000).toISOString();

  db.prepare(
    `INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`
  ).run('session_inactivity_timeout_minutes', String(DEFAULT_SESSION_TIMEOUT_MINUTES), iso());

  const defaultPass = hashPassword('DemoPass@2026');

  const insertUser = db.prepare(`
    INSERT INTO users (
      username, email, phone, password_hash, full_name, bio, location, skills, github_url,
      profile_completed_bonus, role, reputation, subscription_plan, subscription_status,
      subscription_renewal_date, preferred_language, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const u1 = insertUser.run(
    'alex_admin',
    'alex@devstack.io',
    '+919876500001',
    defaultPass,
    'Alex Rivera',
    'Platform Architect & Lead Moderator. Building resilient distributed systems.',
    'Bengaluru, India',
    'TypeScript, Node.js, PostgreSQL, Kubernetes',
    'https://github.com/alexrivera',
    1,
    'admin',
    1250,
    'gold',
    'active',
    futureDays(28),
    'en',
    iso(-14400)
  ).lastInsertRowid;

  const u2 = insertUser.run(
    'priya_sharma',
    'priya@devstack.io',
    '+919876500002',
    defaultPass,
    'Priya Sharma',
    'Full-stack React & Rust engineer. Open source maintainer and technical writer.',
    'Hyderabad, India',
    'React, Rust, GraphQL, Tailwind CSS',
    'https://github.com/priyasharma',
    1,
    'user',
    620,
    'gold',
    'active',
    futureDays(24),
    'en',
    iso(-12000)
  ).lastInsertRowid;

  const u3 = insertUser.run(
    'carlos_m',
    'carlos@devstack.io',
    '+919876500003',
    defaultPass,
    'Carlos Mendoza',
    'Backend & Cloud Security specialist focused on zero-trust auth flows.',
    'Madrid, Spain',
    'Go, Docker, OAuth2, Security',
    'https://github.com/carlosm',
    1,
    'user',
    290,
    'silver',
    'active',
    futureDays(19),
    'en',
    iso(-9000)
  ).lastInsertRowid;

  const u4 = insertUser.run(
    'lin_wei',
    'linwei@devstack.io',
    '+919876500004',
    defaultPass,
    'Lin Wei',
    'Frontend performance nerd & design systems creator.',
    'Singapore',
    'Vite, React, WebAssembly, CSS',
    'https://github.com/linwei',
    1,
    'user',
    115,
    'bronze',
    'active',
    futureDays(15),
    'en',
    iso(-7200)
  ).lastInsertRowid;

  const u5 = insertUser.run(
    'sam_learner',
    'sam@devstack.io',
    '+919876500005',
    defaultPass,
    'Samir Patel',
    '',
    '',
    'JavaScript, Python',
    '',
    0,
    'user',
    35,
    'free',
    'active',
    null,
    'en',
    iso(-3600)
  ).lastInsertRowid;

  // Seed follows
  const insertFollow = db.prepare(
    'INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)'
  );
  insertFollow.run(u5, u2, iso(-3000));
  insertFollow.run(u5, u3, iso(-2900));
  insertFollow.run(u4, u2, iso(-2800));
  insertFollow.run(u3, u2, iso(-2700));
  insertFollow.run(u2, u1, iso(-2600));
  insertFollow.run(u2, u3, iso(-2500));

  // Seed Questions & Answers
  const insertQ = db.prepare(`
    INSERT INTO questions (
      user_id, title, body, tags, accepted_answer_id, upvotes, downvotes, views,
      milestone_10_upvotes_awarded, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const q1 = insertQ.run(
    u3,
    'How do I prevent stale JWT reuse after revoking a device session?',
    'We issue short-lived tokens alongside an opaque session ID stored in SQLite/Redis. When a user revokes a device session remotely from their security dashboard, what is the cleanest way to immediately reject any in-flight tokens for that device without hitting heavy database locks?',
    'security,authentication,sessions,nodejs',
    null,
    14,
    0,
    342,
    1,
    iso(-4320),
    iso(-4000)
  ).lastInsertRowid;

  const q2 = insertQ.run(
    u4,
    'Best pattern for cursor vs offset pagination in infinite-scroll developer feeds?',
    'Our community feed loads technical updates, code snippets, and images. With offset pagination, new posts cause duplicate items on scroll. Should we use keyset (created_at, id) cursors or page-numbered SQLite queries?',
    'pagination,sqlite,performance,react',
    null,
    8,
    0,
    189,
    0,
    iso(-2880),
    iso(-2700)
  ).lastInsertRowid;

  const q3 = insertQ.run(
    u5,
    'Why does React 19 useEffect run twice in development strict mode?',
    'I noticed my analytics fetch triggers twice locally when mounting a profile page. Is this expected behavior and how should cleanup be structured?',
    'react,typescript,hooks',
    null,
    4,
    0,
    95,
    0,
    iso(-1200),
    iso(-1200)
  ).lastInsertRowid;

  const insertA = db.prepare(`
    INSERT INTO answers (
      question_id, user_id, body, upvotes, downvotes, is_accepted,
      milestone_5_upvotes_awarded, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const a1 = insertA.run(
    q1,
    u2,
    'Bind every token to a `session_id` and validate `is_active = 1` + `last_active_at` against your session store on every authenticated request. In SQLite WAL mode, a primary-key lookup by `id` or `token_hash` takes microseconds, and you can also update `last_active_at` asynchronously or throttled (e.g. once per minute) to support configurable inactivity expiration.',
    9,
    0,
    1,
    1,
    iso(-4100),
    iso(-4100)
  ).lastInsertRowid;

  db.prepare('UPDATE questions SET accepted_answer_id = ? WHERE id = ?').run(a1, q1);

  insertA.run(
    q2,
    u1,
    'Keyset pagination `(created_at, id) < (cursorCreatedAt, cursorId)` prevents row-shifting duplicates when new posts arrive, while still letting you return `hasMore` and `nextCursor` cleanly from the server.',
    6,
    0,
    0,
    1,
    iso(-2600),
    iso(-2600)
  );

  // Seed Community Feed Posts (covering all 5 post types + rich engagement)
  const insertPost = db.prepare(`
    INSERT INTO community_posts (
      user_id, post_type, title, content, code_snippet, code_language,
      image_url, project_url, hashtags, likes_count, comments_count, shares_count, bookmarks_count,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const p1 = insertPost.run(
    u2,
    'code',
    'Zero-dependency SQLite Keyset Pagination helper in Node 24',
    'Just switched our community feed to built-in `node:sqlite` with cursor pagination. Query time dropped under 0.4ms even with 50k rows! #nodejs #sqlite #performance #webdev',
    `export function getFeedPage(db, limit = 10, cursorId = null) {
  if (cursorId) {
    return db.prepare(\`
      SELECT * FROM community_posts
      WHERE is_removed = 0 AND id < ?
      ORDER BY id DESC LIMIT ?
    \`).all(cursorId, limit + 1);
  }
  return db.prepare(\`
    SELECT * FROM community_posts
    WHERE is_removed = 0
    ORDER BY id DESC LIMIT ?
  \`).all(limit + 1);
}`,
    'javascript',
    '',
    '',
    'nodejs,sqlite,performance,webdev',
    18,
    2,
    4,
    5,
    iso(-900),
    iso(-900)
  ).lastInsertRowid;

  const p2 = insertPost.run(
    u3,
    'project',
    'Open-sourced AuthGuard: Device Fingerprinting & Session Revocation Kit',
    'Built a lightweight session security middleware that parses browser, OS, and device type, flags unrecognized devices with OTP verification, and auto-expires idle sessions. Feedback welcome! #security #auth #typescript #opensource',
    '',
    '',
    '',
    'https://github.com/carlosm/authguard',
    'security,auth,typescript,opensource',
    24,
    2,
    7,
    9,
    iso(-600),
    iso(-600)
  ).lastInsertRowid;

  const p3 = insertPost.run(
    u4,
    'achievement',
    'Crossed 100+ Reputation & Unlocked Community Editing!',
    'Thrilled to hit 115 reputation points after sharing performance benchmarks and helping answer Vite bundling questions. Next goal: 250 rep for close-vote privileges! #milestone #learning #react #vite',
    '',
    '',
    '',
    '',
    'milestone,learning,react,vite',
    15,
    1,
    2,
    2,
    iso(-320),
    iso(-320)
  ).lastInsertRowid;

  const p4 = insertPost.run(
    u1,
    'update',
    'Multilingual Platform Rollout + Razorpay Membership Tiers',
    'We now support 6 languages (English, Spanish, Hindi, Portuguese, Chinese, French) with OTP-verified language switching, plus Bronze, Silver, and Gold memberships with instant PDF invoices. Try switching languages from the top navbar! #announcement #i18n #community',
    '',
    '',
    '',
    '',
    'announcement,i18n,community',
    31,
    1,
    9,
    6,
    iso(-180),
    iso(-180)
  ).lastInsertRowid;

  const p5 = insertPost.run(
    u2,
    'image',
    'Clean System Architecture Sketch for High-Throughput Q&A Feeds',
    'Here is our visual architecture diagram showing how session validation, reputation ledger entries, and feed ranking work together without race conditions. #architecture #systemdesign #backend',
    '',
    '',
    '/api/assets/architecture-preview.svg',
    '',
    'architecture,systemdesign,backend',
    22,
    1,
    5,
    8,
    iso(-90),
    iso(-90)
  ).lastInsertRowid;

  // Extra posts for pagination testing (total 12 posts so infinite scroll loads multiple pages!)
  const extraTopics = [
    ['update', 'Debugging CORS & HttpOnly Cookies in Vite + Express', 'Always configure `credentials: "include"` on fetch and `sameSite: "lax"` during local proxy development so session cookies flow cleanly. #cors #vite #express', 'cors,vite,express', u3, 7, -80],
    ['code', 'Letters-only Secure Password Generator in 8 lines', 'Using `crypto.randomInt` ensures uniform distribution without modulo bias when generating letters-only passwords. #crypto #security #javascript', 'crypto,security,javascript', u1, 12, -70],
    ['project', 'DevInvoice: Minimal PDF Invoice Generator with PDFKit', 'Automated GST/INR billing invoices generated on every successful subscription activation. #pdfkit #nodejs #saas', 'pdfkit,nodejs,saas', u4, 9, -60],
    ['achievement', 'First Accepted Answer on Distributed Auth!', 'My breakdown on token binding got accepted (+10 rep) and crossed 5 upvotes (+5 rep)! #achievement #backend', 'achievement,backend', u2, 11, -50],
    ['update', 'Why Reputation Ledgers Should Be Append-Only', 'Keeping an immutable `reputation_logs` table makes auditing every +5, +10, -2, or transfer trivial and transparent on user profiles. #database #design', 'database,design', u1, 14, -40],
    ['code', 'Rate-limiting Forgot Password to Once Per Calendar Day', 'Checking `request_date = CURRENT_DATE` per user prevents abuse while keeping legitimate recovery smooth. #sql #auth #security', 'sql,auth,security', u3, 16, -30],
    ['update', 'Tips for Writing Reproducible Stack Overflow Questions', 'Include your runtime version, minimal reproduction snippet, and expected vs actual output to get answers 3x faster. #tips #community #dev', 'tips,community,dev', u5, 6, -20],
  ];

  for (const [type, title, content, tags, uid, likes, offset] of extraTopics) {
    const snippet = type === 'code' ? tags === 'crypto,security,javascript' ? `import crypto from 'node:crypto';\nexport function generateLettersOnlyPassword(length = 14) {\n  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';\n  return Array.from({ length }, () => letters[crypto.randomInt(letters.length)]).join('');\n}` : `const existing = db.prepare(\n  "SELECT id FROM forgot_password_requests WHERE user_id = ? AND request_date = ?"\n).get(userId, todayStr);` : '';
    insertPost.run(
      uid,
      type,
      title,
      content,
      snippet,
      snippet ? 'javascript' : '',
      '',
      type === 'project' ? 'https://github.com/linwei/devinvoice' : '',
      tags,
      likes,
      0,
      Math.floor(likes / 3),
      Math.floor(likes / 2),
      iso(offset),
      iso(offset)
    );
  }

  // Seed comments & nested replies
  const insertComment = db.prepare(`
    INSERT INTO post_comments (post_id, user_id, parent_comment_id, content, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const c1 = insertComment.run(
    p1,
    u3,
    null,
    'Super clean! Keyset pagination also keeps SQLite index scans constant time.',
    iso(-850)
  ).lastInsertRowid;
  insertComment.run(
    p1,
    u2,
    c1,
    'Exactly @carlos_m — paired with an index on `(is_removed, id)` it stays sub-millisecond.',
    iso(-820)
  );
  const c2 = insertComment.run(
    p2,
    u2,
    null,
    'Love the OTP fallback on unrecognized devices. Are you storing device fingerprints hashed?',
    iso(-550)
  ).lastInsertRowid;
  insertComment.run(
    p2,
    u3,
    c2,
    'Yes! SHA-256 fingerprint + User-Agent breakdown in `trusted_devices`.',
    iso(-520)
  );
  insertComment.run(
    p3,
    u1,
    null,
    'Congrats @lin_wei! Welcome to collaborative editing privileges.',
    iso(-300)
  );
  insertComment.run(
    p4,
    u5,
    null,
    'Tested the French email OTP flow — worked smoothly!',
    iso(-150)
  );
  insertComment.run(
    p5,
    u4,
    null,
    'Very clear diagram, bookmarking this for reference.',
    iso(-60)
  );

  // Seed reputation logs so public profiles show rich history
  const insertRepLog = db.prepare(`
    INSERT INTO reputation_logs (
      user_id, delta, balance_after, event_type, description, reference_type, reference_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertRepLog.run(u2, 10, 10, 'complete_profile', 'Completed user profile with all mandatory details', 'user', u2, iso(-11500));
  insertRepLog.run(u2, 5, 15, 'post_answer', 'Posted an answer on "How do I prevent stale JWT reuse..."', 'answer', a1, iso(-4100));
  insertRepLog.run(u2, 10, 25, 'accepted_answer', 'Answer marked as accepted', 'answer', a1, iso(-4050));
  insertRepLog.run(u2, 5, 30, 'answer_5_upvotes', 'Answer reached 5 upvotes milestone', 'answer', a1, iso(-3900));
  insertRepLog.run(u2, 590, 620, 'community_contributions', 'Historical accepted answers & community milestones', 'user', u2, iso(-3500));

  insertRepLog.run(u3, 10, 10, 'complete_profile', 'Completed user profile with all mandatory details', 'user', u3, iso(-8800));
  insertRepLog.run(u3, 2, 12, 'question_10_upvotes', 'Question reached 10+ upvotes milestone', 'question', q1, iso(-3800));
  insertRepLog.run(u3, 278, 290, 'community_contributions', 'Historical Q&A and security posts', 'user', u3, iso(-3400));

  insertRepLog.run(u4, 10, 10, 'complete_profile', 'Completed user profile with all mandatory details', 'user', u4, iso(-7000));
  insertRepLog.run(u4, 105, 115, 'community_contributions', 'Answers and frontend code showcases', 'user', u4, iso(-3000));

  insertRepLog.run(u5, 35, 35, 'community_contributions', 'Initial Q&A participation', 'user', u5, iso(-2000));

  // Seed reputation transfer sample
  db.prepare(`
    INSERT INTO reputation_transfers (sender_id, receiver_id, amount, reason, transfer_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(u2, u4, 15, 'Thank you for the Vite build optimization guide!', now.toISOString().slice(0, 10), iso(-500));

  // Seed subscription payment & invoice for Priya (Gold) & Carlos (Silver)
  const insertPay = db.prepare(`
    INSERT INTO subscriptions_payments (
      user_id, plan_id, plan_name, amount_inr, currency, provider,
      provider_order_id, provider_payment_id, invoice_number, billing_name,
      billing_email, billing_address, status, period_start, period_end, created_at
    ) VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)
  `);
  insertPay.run(
    u2,
    'gold',
    'Gold Plan',
    999,
    'razorpay',
    'order_seed_gold_001',
    'pay_seed_gold_001',
    'INV-2026-0001',
    'Priya Sharma',
    'priya@devstack.io',
    'HITEC City, Hyderabad, Telangana, India',
    iso(-8640),
    futureDays(24),
    iso(-8640)
  );
  insertPay.run(
    u3,
    'silver',
    'Silver Plan',
    299,
    'razorpay',
    'order_seed_silver_002',
    'pay_seed_silver_002',
    'INV-2026-0002',
    'Carlos Mendoza',
    'carlos@devstack.io',
    'Paseo de la Castellana, Madrid, Spain',
    iso(-15840),
    futureDays(19),
    iso(-15840)
  );

  // Seed initial notifications for demo accounts
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, actor_id, type, title, message, link, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `);
  insertNotif.run(u2, u3, 'comment', 'New comment on your post', 'carlos_m commented on your SQLite keyset pagination post.', `/feed?post=${p1}`, iso(-850));
  insertNotif.run(u2, u5, 'follow', 'New follower', 'sam_learner started following you.', `/profile/${u5}`, iso(-700));
  insertNotif.run(u4, u1, 'mention', 'You were mentioned', 'alex_admin mentioned @lin_wei in a comment.', `/feed?post=${p3}`, iso(-300));

  // Seed sample login activity logs for Admin monitoring
  const insertLog = db.prepare(`
    INSERT INTO login_activity_logs (
      user_id, identifier, status, browser, os, device_type, ip_address, location, is_new_device, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLog.run(u1, 'alex@devstack.io', 'success', 'Chrome 131', 'Windows 11', 'Desktop', '103.21.124.10', 'Bengaluru, IN', 0, 'Trusted device login', iso(-120));
  insertLog.run(u2, 'priya@devstack.io', 'success', 'Firefox 132', 'macOS Sequoia', 'Desktop', '49.36.88.14', 'Hyderabad, IN', 0, 'Trusted device login', iso(-95));
  insertLog.run(u3, 'carlos@devstack.io', 'otp_required', 'Safari 18', 'iOS 18', 'Mobile', '88.14.22.101', 'Madrid, ES', 1, 'Unrecognized mobile device triggered OTP challenge', iso(-45));
}
