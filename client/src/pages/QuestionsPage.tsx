import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  PlusCircle,
  MessageSquare,
  ThumbsUp,
  Eye,
  CheckCircle2,
  Lock,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { PlanBadge, ReputationPill } from '../components/BadgePill';

interface QuestionSummary {
  id: number;
  user_id: number;
  username: string;
  author_reputation: number;
  author_plan: string;
  title: string;
  body: string;
  tags: string;
  accepted_answer_id: number | null;
  upvotes: number;
  downvotes: number;
  views: number;
  is_closed: number;
  answers_count: number;
  created_at: string;
}

export function QuestionsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [tag, setTag] = useState(searchParams.get('tag') || '');
  const [sort, setSort] = useState('newest');
  const [filter, setFilter] = useState('all');
  const [minVotes, setMinVotes] = useState('0');
  const [dateRange, setDateRange] = useState('all');

  const [questions, setQuestions] = useState<QuestionSummary[]>([]);
  const [searchTier, setSearchTier] = useState('basic');
  const [tierRestricted, setTierRestricted] = useState(false);
  const [quota, setQuota] = useState<{
    dailyLimit: number | null;
    usedToday: number;
    planName: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadQuestions = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sort, filter, minVotes, dateRange });
      if (q.trim()) params.set('q', q.trim());
      if (tag.trim()) params.set('tag', tag.trim());

      const res = await apiFetch<{
        questions: QuestionSummary[];
        searchTier: string;
        searchTierRestricted: boolean;
      }>(`/api/questions?${params.toString()}`);

      setQuestions(res.questions);
      setSearchTier(res.searchTier);
      setTierRestricted(res.searchTierRestricted);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const paramQ = searchParams.get('q') || '';
    const paramTag = searchParams.get('tag') || '';
    setQ(paramQ);
    setTag(paramTag);
  }, [searchParams]);

  useEffect(() => {
    loadQuestions();
  }, [sort, filter, minVotes, dateRange, tag, searchParams]);

  useEffect(() => {
    if (user) {
      apiFetch('/api/questions/quota').then(setQuota).catch(() => {});
    }
  }, [user]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (q.trim()) next.set('q', q.trim());
    else next.delete('q');
    setSearchParams(next);
    loadQuestions();
  };

  const canAdvanced = searchTier === 'advanced' || searchTier === 'highest';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t('questionsTitle')}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Search tier:{' '}
            <strong className="uppercase text-orange-700">{searchTier}</strong>
            {searchTier === 'highest' && ' (Gold Search Priority Active)'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {quota && (
            <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700">
              {t('dailyQuota')}:{' '}
              <strong>
                {quota.usedToday} / {quota.dailyLimit ?? '∞'}
              </strong>{' '}
              ({quota.planName})
            </div>
          )}
          <Link
            to="/ask"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            {t('askQuestionBtn')}
          </Link>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search questions by keyword or tag..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            Search
          </button>
          {tag && (
            <button
              type="button"
              onClick={() => setTag('')}
              className="px-3 py-2 rounded-xl bg-orange-100 text-orange-800 text-xs font-semibold"
            >
              Tag: #{tag} ×
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'newest', label: 'Newest' },
              { id: 'votes', label: 'Top Votes' },
              { id: 'unanswered', label: 'Least Answered' },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => setSort(s.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  sort === s.id
                    ? 'bg-orange-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
              {canAdvanced ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-400" />
              )}
              {t('advancedFilters')}:
            </span>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              disabled={!canAdvanced}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-50"
            >
              <option value="all">All Status</option>
              <option value="accepted">Has Accepted Answer</option>
              <option value="unanswered">Unanswered Only</option>
              <option value="closed">Closed</option>
            </select>
            <select
              value={minVotes}
              onChange={(e) => setMinVotes(e.target.value)}
              disabled={!canAdvanced}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-50"
            >
              <option value="0">Any Votes</option>
              <option value="5">5+ Upvotes</option>
              <option value="10">10+ Upvotes</option>
            </select>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              disabled={!canAdvanced}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white disabled:opacity-50"
            >
              <option value="all">Any Time</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>
        </div>

        {(!canAdvanced || tierRestricted) && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center justify-between">
            <span>{t('upgradeForFilters')}</span>
            <Link to="/subscriptions" className="font-bold underline">
              Upgrade
            </Link>
          </div>
        )}
      </div>

      {/* Question Cards */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading questions...
          </div>
        ) : questions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No questions matched your search.
          </div>
        ) : (
          questions.map((item) => {
            const netVotes = item.upvotes - item.downvotes;
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-orange-300 transition flex flex-col sm:flex-row gap-4"
              >
                <div className="flex sm:flex-col items-center sm:items-end gap-3 sm:gap-1.5 sm:w-24 shrink-0 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                    <ThumbsUp className="w-3.5 h-3.5 text-orange-600" />
                    {netVotes} votes
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold ${
                      item.accepted_answer_id
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.accepted_answer_id && <CheckCircle2 className="w-3 h-3" />}
                    <MessageSquare className="w-3 h-3" />
                    {item.answers_count}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Eye className="w-3.5 h-3.5" />
                    {item.views}
                  </span>
                </div>

                <div className="flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/questions/${item.id}`}
                      className="text-base font-bold text-slate-900 hover:text-orange-600"
                    >
                      {item.title}
                    </Link>
                    {Boolean(item.is_closed) && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-bold shrink-0">
                        {t('closed')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{item.body}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags
                        .split(',')
                        .map((tg) => tg.trim())
                        .filter(Boolean)
                        .map((tg) => (
                          <button
                            key={tg}
                            onClick={() => setTag(tg)}
                            className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-semibold hover:bg-sky-100"
                          >
                            {tg}
                          </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Link to={`/profile/${item.user_id}`} className="font-semibold text-slate-800">
                        @{item.username}
                      </Link>
                      <ReputationPill reputation={item.author_reputation} />
                      <PlanBadge plan={item.author_plan} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
