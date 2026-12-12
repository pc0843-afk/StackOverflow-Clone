import express from 'express';
import { db } from '../db.js';
import { SUPPORTED_LANGUAGES } from '../config.js';
import { sanitizeUser } from '../utils/auth.js';
import { createOtpChallenge, verifyOtpChallenge } from '../utils/otp.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/supported', (_req, res) => {
  res.json({ languages: SUPPORTED_LANGUAGES });
});

router.post('/request-switch', requireAuth, async (req, res) => {
  const { targetLanguage } = req.body || {};
  const lang = SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage);
  if (!lang) {
    return res.status(400).json({ error: 'Unsupported language selected.' });
  }

  // French requires Email OTP; all other languages require Mobile Number SMS OTP
  const isFrench = lang.code === 'fr';
  const channel = isFrench ? 'email' : 'sms';
  const target = isFrench ? req.user.email : req.user.phone;

  if (!target) {
    return res.status(400).json({
      error: isFrench
        ? 'A registered email address is required to switch to French.'
        : 'A registered mobile number is required to switch to this language.',
    });
  }

  const challenge = await createOtpChallenge({
    userId: req.user.id,
    purpose: 'language_switch',
    channel,
    target,
    metadata: { targetLanguage: lang.code },
    subject: `Verify Language Switch to ${lang.name}`,
    messagePrefix: isFrench
      ? `Email verification required to switch your platform language to French (${lang.nativeName}).`
      : `Mobile verification required to switch your platform language to ${lang.name} (${lang.nativeName}).`,
  });

  res.json({
    ...challenge,
    targetLanguage: lang.code,
    languageName: lang.name,
  });
});

router.post('/verify-switch', requireAuth, (req, res) => {
  const { challengeId, code } = req.body || {};
  if (!challengeId || !code) {
    return res.status(400).json({ error: 'Challenge ID and OTP code are required.' });
  }

  const verified = verifyOtpChallenge({
    challengeId,
    code,
    purpose: 'language_switch',
    userId: req.user.id,
  });

  if (!verified.ok) {
    return res.status(400).json({ error: verified.error });
  }

  const targetLanguage = verified.metadata?.targetLanguage;
  if (!SUPPORTED_LANGUAGES.some((l) => l.code === targetLanguage)) {
    return res.status(400).json({ error: 'Invalid target language in challenge.' });
  }

  db.prepare('UPDATE users SET preferred_language = ? WHERE id = ?').run(
    targetLanguage,
    req.user.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

  res.json({
    success: true,
    preferredLanguage: targetLanguage,
    user: sanitizeUser(updated),
  });
});

export default router;
