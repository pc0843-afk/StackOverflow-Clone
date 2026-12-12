import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  Bookmark,
  Flag,
  Lock,
  Trash2,
  Award,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PlanBadge, ReputationPill } from '../components/BadgePill';

export function QuestionDetailPage() {
  const { id } = useParams();
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [question, setQuestion] = useState<any>(null);
  const [answers, setAnswers] = useState<any[]>([]);
  const [myQuestionVote, setMyQuestionVote] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [myCloseVoted, setMyCloseVoted] = useState(false);
  const [answerBody, setAnswerBody] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>(`/api/questions/${id}`);
      setQuestion(res.question);
      setAnswers(res.answers);
      setMyQuestionVote(res.myQuestionVote || 0);
      setBookmarked(Boolean(res.bookmarked));
      setMyCloseVoted(Boolean(res.myCloseVoted));
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const voteQuestion = async (value: 1 | -1) => {
    if (!user) return notify('Sign in to vote.', 'info');
    try {
      const res = await apiFetch<any>(`/api/questions/${id}/vote`, {
        method: 'POST',
        body: JSON.stringify({ value }),
      });
      setQuestion((q: any) => ({ ...q, upvotes: res.upvotes, downvotes: res.downvotes }));
      setMyQuestionVote(res.myVote);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const voteAnswer = async (answerId: number, value: 1 | -1) => {
    if (!user) return notify('Sign in to vote.', 'info');
    try {
      const res = await apiFetch<any>(`/api/questions/${id}/answers/${answerId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ value }),
      });
      setAnswers((prev) =>
        prev.map((a) =>
          a.id === answerId ? { ...a, upvotes: res.upvotes, downvotes: res.downvotes, myVote: res.myVote } : a
        )
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const acceptAnswer = async (answerId: number) => {
    try {
      await apiFetch(`/api/questions/${id}/answers/${answerId}/accept`, { method: 'POST' });
      notify('Answer accepted! (+10 reputation awarded to author)', 'success');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const deleteAnswer = async (answerId: number) => {
    try {
      await apiFetch(`/api/questions/${id}/answers/${answerId}`, { method: 'DELETE' });
      notify('Answer deleted (-5 reputation applied to author).', 'info');
      refreshUser();
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const postAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return notify('Sign in to answer.', 'info');
    if (!answerBody.trim()) return;
    try {
      await apiFetch(`/api/questions/${id}/answers`, {
        method: 'POST',
        body: JSON.stringify({ body: answerBody }),
      });
      setAnswerBody('');
      notify('Answer posted! You earned +5 reputation points.', 'success');
      refreshUser();
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const voteClose = async () => {
    if (!user) return notify('Sign in required.', 'info');
    try {
      const res = await apiFetch<any>(`/api/questions/${id}/close-vote`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Needs clarity or duplicate' }),
      });
      setMyCloseVoted(true);
      setQuestion((q: any) => ({
        ...q,
        close_votes_count: res.closeVotesCount,
        is_closed: res.isClosed ? 1 : 0,
      }));
      notify(res.isClosed ? 'Question closed by community votes.' : 'Close vote recorded.', 'info');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleBookmark = async () => {
    if (!user) return notify('Sign in to bookmark.', 'info');
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/api/questions/${id}/bookmark`, {
        method: 'POST',
      });
      setBookmarked(res.bookmarked);
      notify(res.bookmarked ? 'Question bookmarked.' : 'Bookmark removed.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const reportContent = async (targetType: 'question' | 'answer', targetId: number) => {
    if (!user) return notify('Sign in required.', 'info');
    try {
      await apiFetch('/api/feed/report', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason: 'Guideline violation / inappropriate content',
        }),
      });
      notify('Report submitted for admin review.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  if (loading) return <div className="p-8 text-center text-sm text-slate-500">Loading question...</div>;
  if (!question) return <div className="p-8 text-center text-sm text-slate-500">Question not found.</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Question Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-xl font-extrabold text-slate-900">{question.title}</h1>
          {Boolean(question.is_closed) && (
            <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-xs font-bold shrink-0">
              CLOSED
            </span>
          )}
        </div>

        <div className="flex gap-4">
          <div className="flex flex-col items-center gap-1 shrink-0">
            <button
              onClick={() => voteQuestion(1)}
              className={`p-1.5 rounded-lg border ${
                myQuestionVote === 1
                  ? 'bg-orange-100 border-orange-400 text-orange-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <span className="font-bold text-base text-slate-900">
              {question.upvotes - question.downvotes}
            </span>
            <button
              onClick={() => voteQuestion(-1)}
              className={`p-1.5 rounded-lg border ${
                myQuestionVote === -1
                  ? 'bg-rose-100 border-rose-400 text-rose-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <button
              onClick={toggleBookmark}
              className={`p-1.5 rounded-lg mt-1 ${
                bookmarked ? 'text-amber-500' : 'text-slate-400 hover:text-slate-700'
              }`}
              title="Bookmark question"
            >
              <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-amber-500' : ''}`} />
            </button>
          </div>

          <div className="flex-1 space-y-4">
            <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{question.body}</p>

            <div className="flex flex-wrap gap-1.5">
              {question.tags
                .split(',')
                .filter(Boolean)
                .map((tg: string) => (
                  <Link
                    key={tg}
                    to={`/questions?tag=${tg}`}
                    className="px-2.5 py-0.5 rounded-md bg-sky-50 text-sky-700 text-xs font-semibold"
                  >
                    {tg}
                  </Link>
                ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={voteClose}
                  disabled={myCloseVoted || Boolean(question.is_closed)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  title="Requires 250 reputation"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Close Vote ({question.close_votes_count}/3)
                </button>
                <button
                  onClick={() => reportContent('question', question.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                  title="Requires 500 reputation"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Report
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-slate-500">
                <span>Asked by</span>
                <Link to={`/profile/${question.user_id}`} className="font-semibold text-slate-900">
                  @{question.username}
                </Link>
                <ReputationPill reputation={question.author_reputation} />
                <PlanBadge plan={question.author_plan} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Answers */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">{answers.length} {t('answers')}</h2>
        {answers.map((ans) => (
          <div
            key={ans.id}
            className={`bg-white rounded-2xl border p-5 shadow-xs flex gap-4 ${
              ans.is_accepted ? 'border-emerald-400 bg-emerald-50/20' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-col items-center gap-1 shrink-0">
              <button
                onClick={() => voteAnswer(ans.id, 1)}
                className={`p-1.5 rounded-lg border ${
                  ans.myVote === 1
                    ? 'bg-orange-100 border-orange-400 text-orange-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm text-slate-900">{ans.upvotes - ans.downvotes}</span>
              <button
                onClick={() => voteAnswer(ans.id, -1)}
                className={`p-1.5 rounded-lg border ${
                  ans.myVote === -1
                    ? 'bg-rose-100 border-rose-400 text-rose-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <ChevronDown className="w-4 h-4" />
              </button>
              {Boolean(ans.is_accepted) && (
                <span title="Accepted Answer" className="mt-1">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                </span>
              )}
            </div>

            <div className="flex-1 space-y-3">
              <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{ans.body}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <div className="flex items-center gap-2">
                  {user && (user.id === question.user_id || user.role === 'admin') && !ans.is_accepted && (
                    <button
                      onClick={() => acceptAnswer(ans.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                    >
                      <Award className="w-3.5 h-3.5" />
                      Accept (+10 rep)
                    </button>
                  )}
                  {user && (user.id === ans.user_id || user.role === 'admin') && (
                    <button
                      onClick={() => deleteAnswer(ans.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete (-5 rep)
                    </button>
                  )}
                  {user && user.id !== ans.user_id && (
                    <button
                      onClick={() => reportContent('answer', ans.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Report
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-slate-500">
                  <Link to={`/profile/${ans.user_id}`} className="font-semibold text-slate-900">
                    @{ans.username}
                  </Link>
                  <ReputationPill reputation={ans.author_reputation} />
                  <PlanBadge plan={ans.author_plan} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Post Answer Form */}
      {!question.is_closed && (
        <form
          onSubmit={postAnswer}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900">{t('yourAnswer')}</h3>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
              {t('earnAnswerBonus')}
            </span>
          </div>
          <textarea
            rows={5}
            required
            value={answerBody}
            onChange={(e) => setAnswerBody(e.target.value)}
            placeholder="Write a clear, helpful solution..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              {t('postAnswerBtn')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
