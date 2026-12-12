import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Flame,
  Users,
  Crown,
  Sparkles,
  Code2,
  FolderGit2,
  Image as ImageIcon,
  Trophy,
  Hash,
  Upload,
  Loader2,
  Search,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PostCard, PostItem } from '../components/PostCard';

type FeedTab = 'all' | 'following' | 'trending' | 'gold_lounge';

export function FeedPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialHashtag = searchParams.get('hashtag') || '';
  const focusPostId = Number(searchParams.get('post') || 0) || null;
  const [tab, setTab] = useState<FeedTab>('all');
  const [hashtag, setHashtag] = useState(initialHashtag);
  const [postTypeFilter, setPostTypeFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [trendingTags, setTrendingTags] = useState<Array<{ tag: string; count: number }>>([]);

  // Composer state
  const [postType, setPostType] = useState<'update' | 'image' | 'code' | 'project' | 'achievement'>('update');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [codeLanguage, setCodeLanguage] = useState('typescript');
  const [imageUrl, setImageUrl] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [hashtagsInput, setHashtagsInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const observerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const paramTag = searchParams.get('hashtag') || '';
    setHashtag(paramTag);
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  const loadTrendingHashtags = async () => {
    try {
      const res = await apiFetch<{ hashtags: Array<{ tag: string; count: number }> }>(
        '/api/feed/hashtags/trending'
      );
      setTrendingTags(res.hashtags);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadTrendingHashtags();
  }, []);

  const fetchFeedPage = useCallback(
    async (pageNum: number, reset: boolean) => {
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const params = new URLSearchParams({
          tab,
          page: String(pageNum),
          limit: '5',
        });
        if (hashtag) params.set('hashtag', hashtag);
        if (postTypeFilter) params.set('postType', postTypeFilter);
        if (debouncedSearch) params.set('q', debouncedSearch);
        if (focusPostId && pageNum === 1) params.set('postId', String(focusPostId));

        const res = await apiFetch<{
          posts: PostItem[];
          hasMore: boolean;
          page: number;
        }>(`/api/feed?${params.toString()}`);

        setPosts((prev) => (reset ? res.posts : [...prev, ...res.posts]));
        setHasMore(res.hasMore);
        setPage(pageNum);
      } catch (err: any) {
        if (reset) setPosts([]);
        setHasMore(false);
        if (err.code === 'GOLD_EXCLUSIVE_REQUIRED') {
          notify(err.message, 'info');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [tab, hashtag, postTypeFilter, debouncedSearch, focusPostId, notify]
  );

  useEffect(() => {
    fetchFeedPage(1, true);
  }, [fetchFeedPage]);

  // Infinite Scroll via IntersectionObserver
  useEffect(() => {
    const el = observerRef.current;
    if (!el || !hasMore || loading || loadingMore) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loadingMore) {
          fetchFeedPage(page + 1, false);
        }
      },
      { rootMargin: '180px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, loadingMore, page, fetchFeedPage]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await apiFetch<{ imageUrl: string }>('/api/feed/upload-image', {
        method: 'POST',
        body: formData,
      });
      setImageUrl(res.imageUrl);
      notify('Image uploaded!', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return notify('Please log in to publish.', 'info');
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ post: PostItem }>('/api/feed', {
        method: 'POST',
        body: JSON.stringify({
          postType,
          title,
          content,
          codeSnippet,
          codeLanguage,
          imageUrl,
          projectUrl,
          hashtags: hashtagsInput,
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setTitle('');
      setContent('');
      setCodeSnippet('');
      setImageUrl('');
      setProjectUrl('');
      setHashtagsInput('');
      loadTrendingHashtags();
      notify('Post published to the community feed!', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectHashtag = (tag: string) => {
    setHashtag(tag);
    if (tag) setSearchParams({ hashtag: tag });
    else setSearchParams({});
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2 space-y-5">
        {/* Post Composer */}
        {user ? (
          <form
            onSubmit={handlePublish}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3.5"
          >
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'update', label: 'Update', icon: Sparkles },
                { id: 'code', label: 'Code Snippet', icon: Code2 },
                { id: 'project', label: 'Project Showcase', icon: FolderGit2 },
                { id: 'image', label: 'Image', icon: ImageIcon },
                { id: 'achievement', label: 'Achievement', icon: Trophy },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPostType(item.id as any)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      postType === item.id
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional headline..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500"
            />

            <textarea
              rows={3}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('shareUpdate')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
            />

            {postType === 'code' && (
              <div className="space-y-2 bg-slate-900 p-3 rounded-xl">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-300 font-semibold">Code Snippet</span>
                  <select
                    value={codeLanguage}
                    onChange={(e) => setCodeLanguage(e.target.value)}
                    className="bg-slate-800 text-slate-200 text-xs px-2 py-1 rounded-lg border border-slate-700"
                  >
                    <option value="typescript">TypeScript</option>
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="rust">Rust</option>
                    <option value="go">Go</option>
                    <option value="sql">SQL</option>
                  </select>
                </div>
                <textarea
                  rows={4}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="Paste your code snippet here..."
                  className="w-full bg-slate-950 text-amber-200 font-mono text-xs p-2.5 rounded-lg border border-slate-800 focus:outline-none"
                />
              </div>
            )}

            {postType === 'project' && (
              <input
                type="url"
                value={projectUrl}
                onChange={(e) => setProjectUrl(e.target.value)}
                placeholder="Project repository or live demo URL (https://...)"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            )}

            {postType === 'image' && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uploading ? 'Uploading...' : 'Upload Image'}
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="Or paste image URL..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <input
                type="text"
                value={hashtagsInput}
                onChange={(e) => setHashtagsInput(e.target.value)}
                placeholder="Hashtags (e.g. react, security, nodejs)"
                className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
              >
                {submitting ? 'Publishing...' : t('postBtn')}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 rounded-2xl p-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-bold text-slate-900">{t('joinCommunity')}</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('joinCommunitySub')}
              </p>
            </div>
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold shrink-0 hover:bg-orange-700"
            >
              {t('login')}
            </Link>
          </div>
        )}

        {/* Feed Tabs & Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: t('allPosts'), icon: Sparkles },
                { id: 'following', label: t('followingFeed'), icon: Users },
                { id: 'trending', label: t('trendingPosts'), icon: Flame },
                { id: 'gold_lounge', label: t('goldLounge'), icon: Crown },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id as FeedTab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      tab === item.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <select
              value={postTypeFilter}
              onChange={(e) => setPostTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
            >
              <option value="">{t('allPostTypes')}</option>
              <option value="update">Updates</option>
              <option value="code">Code Snippets</option>
              <option value="project">Project Showcases</option>
              <option value="image">Images</option>
              <option value="achievement">Achievements</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={t('filterPostsPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            {focusPostId && (
              <button
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete('post');
                  setSearchParams(next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-100 text-sky-800 text-xs font-semibold"
              >
                Focused Post #{focusPostId} ×
              </button>
            )}
            {hashtag && (
              <button
                onClick={() => selectHashtag('')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-orange-100 text-orange-800 text-xs font-semibold"
              >
                #{hashtag} ×
              </button>
            )}
          </div>
        </div>

        {/* Feed Posts List */}
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-500 gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-orange-600" />
            <span>Loading community feed...</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            {tab === 'following' && !user
              ? 'Sign in to see posts from people you follow.'
              : 'No posts match the selected filters.'}
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                onHashtagClick={(tag) => selectHashtag(tag)}
                onUpdated={(updated) =>
                  setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                }
                onDeleted={(deletedId) =>
                  setPosts((prev) => prev.filter((x) => x.id !== deletedId))
                }
              />
            ))}

            {/* Infinite scroll sentinel */}
            <div ref={observerRef} className="py-4 flex justify-center">
              {loadingMore ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                  Loading more posts...
                </div>
              ) : hasMore ? (
                <button
                  onClick={() => fetchFeedPage(page + 1, false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t('loadMore')}
                </button>
              ) : (
                <span className="text-xs text-slate-400">You’ve reached the end of the feed.</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Discovery Rail */}
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
            <Hash className="w-4 h-4 text-orange-600" />
            <span>{t('trendingHashtags')}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {trendingTags.map((item) => (
              <button
                key={item.tag}
                onClick={() => selectHashtag(item.tag)}
                className={`px-2.5 py-1 rounded-xl text-xs font-medium border transition ${
                  hashtag === item.tag
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-orange-50'
                }`}
              >
                #{item.tag} <span className="opacity-60">({item.count})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-5 text-white space-y-3">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <Crown className="w-4 h-4" />
            <span>Unlock Premium Developer Perks</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Upgrade to Bronze (₹99/mo), Silver (₹299/mo), or Gold (₹999/mo) for higher daily question quotas, advanced search filters, profile badges, and unlimited bookmarks.
          </p>
          <Link
            to="/subscriptions"
            className="inline-block px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-xs font-semibold text-white"
          >
            View Membership Plans
          </Link>
        </div>
      </div>
    </div>
  );
}
