import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Heart,
  MessageSquare,
  Share2,
  Bookmark,
  Flag,
  Pencil,
  Trash2,
  UserPlus,
  UserCheck,
  Code2,
  Trophy,
  FolderGit2,
  Image as ImageIcon,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  CornerDownRight,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PlanBadge, ReputationPill } from './BadgePill';

export interface PostItem {
  id: number;
  user_id: number;
  username: string;
  full_name: string;
  author_reputation: number;
  author_plan: string;
  post_type: 'update' | 'image' | 'code' | 'project' | 'achievement';
  title: string;
  content: string;
  code_snippet: string;
  code_language: string;
  image_url: string;
  project_url: string;
  hashtags: string;
  hashtagsList: string[];
  likes_count: number;
  comments_count: number;
  shares_count: number;
  bookmarks_count: number;
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  followingAuthor: boolean;
  created_at: string;
}

interface CommentNode {
  id: number;
  user_id: number;
  username: string;
  author_reputation: number;
  author_plan: string;
  content: string;
  created_at: string;
  replies: CommentNode[];
}

const POST_TYPE_META = {
  update: { label: 'Update', icon: Sparkles, cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  code: { label: 'Code Snippet', icon: Code2, cls: 'bg-slate-900 text-amber-300 border-slate-700' },
  project: { label: 'Project Showcase', icon: FolderGit2, cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  image: { label: 'Image', icon: ImageIcon, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  achievement: { label: 'Achievement', icon: Trophy, cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};

export function PostCard({
  post,
  onHashtagClick,
  onUpdated,
  onDeleted,
}: {
  post: PostItem;
  onHashtagClick?: (tag: string) => void;
  onUpdated?: (post: PostItem) => void;
  onDeleted?: (postId: number) => void;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [liked, setLiked] = useState(post.likedByMe);
  const [likesCount, setLikesCount] = useState(post.likes_count);
  const [bookmarked, setBookmarked] = useState(post.bookmarkedByMe);
  const [bookmarksCount, setBookmarksCount] = useState(post.bookmarks_count);
  const [sharesCount, setSharesCount] = useState(post.shares_count);
  const [commentsCount, setCommentsCount] = useState(post.comments_count);
  const [following, setFollowing] = useState(post.followingAuthor);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title);
  const [editContent, setEditContent] = useState(post.content);

  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or misleading content');
  const [copiedCode, setCopiedCode] = useState(false);

  const meta = POST_TYPE_META[post.post_type] || POST_TYPE_META.update;
  const TypeIcon = meta.icon;

  const canEdit =
    user && (user.id === post.user_id || user.reputation >= 100 || user.role === 'admin');
  const canDelete = user && (user.id === post.user_id || user.role === 'admin');

  const toggleLike = async () => {
    if (!user) return notify('Please sign in to like posts.', 'info');
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(
        `/api/feed/${post.id}/like`,
        { method: 'POST' }
      );
      setLiked(res.liked);
      setLikesCount(res.likesCount);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleBookmark = async () => {
    if (!user) return notify('Please sign in to bookmark posts.', 'info');
    try {
      const res = await apiFetch<{ bookmarked: boolean; bookmarksCount: number }>(
        `/api/feed/${post.id}/bookmark`,
        { method: 'POST' }
      );
      setBookmarked(res.bookmarked);
      setBookmarksCount(res.bookmarksCount);
      notify(res.bookmarked ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleShare = async () => {
    try {
      if (user) {
        const res = await apiFetch<{ sharesCount: number }>(`/api/feed/${post.id}/share`, {
          method: 'POST',
        });
        setSharesCount(res.sharesCount);
      }
      await navigator.clipboard?.writeText(`${window.location.origin}/feed?post=${post.id}`);
      notify('Post link copied to clipboard!', 'success');
    } catch {
      notify('Link copied.', 'info');
    }
  };

  const toggleFollow = async () => {
    if (!user) return notify('Please sign in to follow authors.', 'info');
    try {
      const res = await apiFetch<{ following: boolean }>(`/api/users/${post.user_id}/follow`, {
        method: 'POST',
      });
      setFollowing(res.following);
      notify(
        res.following ? `Following @${post.username}` : `Unfollowed @${post.username}`,
        'info'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const loadComments = async () => {
    if (!showComments) {
      const res = await apiFetch<{ comments: CommentNode[] }>(`/api/feed/${post.id}/comments`);
      setComments(res.comments);
    }
    setShowComments(!showComments);
  };

  const submitComment = async (e: React.FormEvent, parentId: number | null = null) => {
    e.preventDefault();
    if (!user) return notify('Please sign in to comment.', 'info');
    const text = parentId ? replyText : commentText;
    if (!text.trim()) return;

    try {
      await apiFetch(`/api/feed/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: text.trim(), parentCommentId: parentId }),
      });
      const res = await apiFetch<{ comments: CommentNode[] }>(`/api/feed/${post.id}/comments`);
      setComments(res.comments);
      setCommentsCount((c) => c + 1);
      if (parentId) {
        setReplyText('');
        setReplyToId(null);
      } else {
        setCommentText('');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ post: PostItem }>(`/api/feed/${post.id}`, {
        method: 'PUT',
        body: JSON.stringify({ title: editTitle, content: editContent }),
      });
      setEditing(false);
      onUpdated?.({ ...post, ...res.post });
      notify('Post updated!', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await apiFetch(`/api/feed/${post.id}`, { method: 'DELETE' });
      onDeleted?.(post.id);
      notify('Post deleted.', 'info');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return notify('Sign in required.', 'info');
    try {
      await apiFetch('/api/feed/report', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: post.id,
          reason: reportReason,
        }),
      });
      setReporting(false);
      notify('Report submitted for administrator review.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const copySnippet = async () => {
    await navigator.clipboard?.writeText(post.code_snippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <article className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={`/profile/${post.user_id}`}
            className="w-10 h-10 rounded-xl bg-slate-900 text-white font-bold text-sm flex items-center justify-center uppercase shrink-0"
          >
            {post.username.slice(0, 2)}
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                to={`/profile/${post.user_id}`}
                className="font-semibold text-sm text-slate-900 hover:text-orange-600"
              >
                {post.full_name || post.username}
              </Link>
              <span className="text-xs text-slate-400">@{post.username}</span>
              <ReputationPill reputation={post.author_reputation} />
              <PlanBadge plan={post.author_plan} />
            </div>
            <div className="text-xs text-slate-400">
              {new Date(post.created_at).toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.cls}`}
          >
            <TypeIcon className="w-3.5 h-3.5" />
            {meta.label}
          </span>
          {user && user.id !== post.user_id && (
            <button
              onClick={toggleFollow}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                following
                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                  : 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100'
              }`}
            >
              {following ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
              {following ? t('following') : t('follow')}
            </button>
          )}
        </div>
      </div>

      {/* Body or Edit Form */}
      {editing ? (
        <form onSubmit={saveEdit} className="space-y-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder="Title"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold"
          />
          <textarea
            rows={3}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700"
            >
              Save Changes
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2.5">
          {post.title && <h3 className="text-base font-bold text-slate-900">{post.title}</h3>}
          <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{post.content}</p>
        </div>
      )}

      {/* Code Snippet */}
      {post.code_snippet && (
        <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-100">
          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
            <span className="font-mono uppercase">{post.code_language || 'code'}</span>
            <button
              onClick={copySnippet}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{post.code_snippet}</code>
          </pre>
        </div>
      )}

      {/* Image */}
      {post.image_url && (
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
          <img
            src={post.image_url}
            alt={post.title || 'Post visual'}
            className="w-full max-h-96 object-contain"
            loading="lazy"
          />
        </div>
      )}

      {/* Project Showcase Link */}
      {post.project_url && (
        <a
          href={post.project_url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between p-3 rounded-xl bg-violet-50 border border-violet-200 text-violet-900 hover:bg-violet-100 transition text-sm"
        >
          <span className="font-medium truncate">{post.project_url}</span>
          <ExternalLink className="w-4 h-4 shrink-0 ml-2" />
        </a>
      )}

      {/* Hashtags */}
      {post.hashtagsList?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {post.hashtagsList.map((tag) => (
            <button
              key={tag}
              onClick={() => onHashtagClick?.(tag)}
              className="px-2.5 py-0.5 rounded-lg bg-slate-100 hover:bg-orange-100 text-slate-700 hover:text-orange-800 text-xs font-medium transition"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-600">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            onClick={toggleLike}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition ${
              liked ? 'bg-rose-50 text-rose-600' : 'hover:bg-slate-100'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
            <span>{likesCount}</span>
          </button>

          <button
            onClick={loadComments}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium hover:bg-slate-100"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{commentsCount}</span>
          </button>

          <button
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium hover:bg-slate-100"
          >
            <Share2 className="w-4 h-4" />
            <span>{sharesCount}</span>
          </button>

          <button
            onClick={toggleBookmark}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition ${
              bookmarked ? 'bg-amber-50 text-amber-700' : 'hover:bg-slate-100'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span>{bookmarksCount}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {canEdit && (
            <button
              onClick={() => setEditing(!editing)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800"
              title={t('edit')}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              onClick={handleDelete}
              className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600"
              title={t('delete')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {user && user.id !== post.user_id && (
            <button
              onClick={() => setReporting(!reporting)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600"
              title="Requires 500 reputation to report"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{t('report')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Report inline panel */}
      {reporting && (
        <form onSubmit={submitReport} className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
          <div className="text-xs font-semibold text-rose-900">
            Report Inappropriate Content (requires 500+ reputation)
          </div>
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-xs"
          >
            <option>Spam or misleading content</option>
            <option>Harassment or abusive language</option>
            <option>Plagiarism or malicious code</option>
            <option>Off-topic / community guideline violation</option>
          </select>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setReporting(false)}
              className="px-2.5 py-1 text-xs text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
            >
              Submit Report
            </button>
          </div>
        </form>
      )}

      {/* Comments & Nested Replies */}
      {showComments && (
        <div className="pt-3 border-t border-slate-100 space-y-3">
          {user && user.reputation < 50 && user.role !== 'admin' && (
            <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
              Note: Accounts below 50 reputation are capped at 3 comments/day. Reach 50 reputation for unrestricted commenting!
            </div>
          )}

          <form onSubmit={(e) => submitComment(e, null)} className="flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment... (mention users with @username)"
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              {t('comment')}
            </button>
          </form>

          <div className="space-y-2.5">
            {comments.map((c) => (
              <div key={c.id} className="bg-slate-50 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <Link to={`/profile/${c.user_id}`} className="font-semibold text-slate-900">
                      @{c.username}
                    </Link>
                    <ReputationPill reputation={c.author_reputation} />
                    <span className="text-slate-400">
                      · {new Date(c.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {user && (
                    <button
                      onClick={() => setReplyToId(replyToId === c.id ? null : c.id)}
                      className="text-orange-600 font-semibold hover:underline"
                    >
                      {t('reply')}
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-700">{c.content}</p>

                {replyToId === c.id && (
                  <form onSubmit={(e) => submitComment(e, c.id)} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply to @${c.username}...`}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold"
                    >
                      {t('reply')}
                    </button>
                  </form>
                )}

                {c.replies?.length > 0 && (
                  <div className="pl-4 border-l-2 border-slate-200 space-y-2 pt-1">
                    {c.replies.map((r) => (
                      <div key={r.id} className="text-xs space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <CornerDownRight className="w-3 h-3 text-slate-400" />
                          <span className="font-semibold text-slate-900">@{r.username}</span>
                          <span className="text-slate-400">
                            · {new Date(r.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-slate-700 pl-4">{r.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
