import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const SERVER_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(SERVER_DIR, 'data');
export const UPLOADS_DIR = path.join(SERVER_DIR, 'uploads');

export const PORT = Number(process.env.PORT || 4000);
export const APP_SECRET = process.env.APP_SECRET || 'dev-stackoverflow-community-secret-2026';
export const DEFAULT_SESSION_TIMEOUT_MINUTES = Number(
  process.env.SESSION_INACTIVITY_TIMEOUT_MINUTES || 30
);

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', verificationChannel: 'sms' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', verificationChannel: 'sms' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', verificationChannel: 'sms' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', verificationChannel: 'sms' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', verificationChannel: 'sms' },
  { code: 'fr', name: 'French', nativeName: 'Français', verificationChannel: 'email' },
];

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    priceInr: 0,
    dailyQuestionLimit: 1,
    searchTier: 'basic',
    badge: null,
    prioritySupport: false,
    visibility: 'standard',
    maxBookmarks: 15,
    exclusiveFeatures: false,
    features: [
      '1 question per day',
      'Basic search functionality',
      'Up to 15 bookmarks',
      'Standard community access',
    ],
  },
  bronze: {
    id: 'bronze',
    name: 'Bronze',
    priceInr: 99,
    dailyQuestionLimit: 5,
    searchTier: 'advanced',
    badge: 'Bronze',
    prioritySupport: false,
    visibility: 'standard',
    maxBookmarks: 50,
    exclusiveFeatures: false,
    features: [
      '5 questions per day',
      'Bronze profile badge',
      'Advanced search filters',
      'Up to 50 bookmarks',
    ],
  },
  silver: {
    id: 'silver',
    name: 'Silver',
    priceInr: 299,
    dailyQuestionLimit: 15,
    searchTier: 'advanced',
    badge: 'Silver',
    prioritySupport: true,
    visibility: 'enhanced',
    maxBookmarks: null,
    exclusiveFeatures: false,
    features: [
      '15 questions per day',
      'Silver profile badge',
      'Priority support',
      'Enhanced profile visibility',
      'Unlimited bookmarks',
    ],
  },
  gold: {
    id: 'gold',
    name: 'Gold',
    priceInr: 999,
    dailyQuestionLimit: null,
    searchTier: 'highest',
    badge: 'Gold',
    prioritySupport: true,
    visibility: 'featured',
    maxBookmarks: null,
    exclusiveFeatures: true,
    features: [
      'Unlimited question posting',
      'Gold profile badge',
      'Highest search priority',
      'Featured profile visibility',
      'Priority customer support',
      'Exclusive community features',
    ],
  },
};

export const REPUTATION_RULES = {
  POST_ANSWER: 5,
  ACCEPTED_ANSWER: 10,
  ANSWER_5_UPVOTES: 5,
  QUESTION_10_UPVOTES: 2,
  COMPLETE_PROFILE: 10,
  DOWNVOTE_RECEIVED: -2,
  DELETE_OWN_ANSWER: -5,
  ADMIN_REMOVED_CONTENT: -10,
};

export const PRIVILEGES = [
  {
    key: 'comment_unrestricted',
    threshold: 50,
    label: 'Comment without restrictions',
    description: 'Post unlimited comments & replies across feed posts without daily caps.',
  },
  {
    key: 'edit_community_posts',
    threshold: 100,
    label: 'Edit community posts',
    description: 'Collaboratively improve and edit community posts and tags.',
  },
  {
    key: 'vote_close_question',
    threshold: 250,
    label: 'Vote to close questions',
    description: 'Cast close votes on off-topic, duplicate, or unclear questions.',
  },
  {
    key: 'report_content',
    threshold: 500,
    label: 'Report inappropriate content',
    description: 'Flag posts, questions, answers, and comments for moderator review.',
  },
];

export const TRANSFER_LIMITS = {
  MIN_SENDER_REPUTATION: 51, // strictly > 50
  MAX_PER_TRANSACTION: 50,
  MAX_PER_DAY: 100,
};
