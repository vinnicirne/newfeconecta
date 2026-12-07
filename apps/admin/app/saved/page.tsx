"use client";

import { 
  Bookmark, 
  ArrowLeft,
  RefreshCw 
} from "lucide-react";
import Link from "next/link";
import PostCard from "@/components/feed/PostCard";
import { supabase } from "@/lib/supabase";
import { useSessionUserId } from "@/components/auth-guard";
import { getPostCarouselUrls } from "@/modules/post-carousel/domain/carousel-media.service";
import { getStoredProfile } from "@/lib/profile-cache";
import useSWR from "swr";
import SavedVideo from "./SavedVideo";

type SavedCard = Record<string, unknown> & {
  id: string;
  author_id?: string;
  media_url?: string | null;
  thumbnail_url?: string | null;
  viewer_state: { saved: boolean };
};

async function fetchSavedPosts(userId: string): Promise<SavedCard[]> {
  const signal = AbortSignal.timeout(9000);
  const { data, error } = await supabase
    .from('saved_posts')
    .select('post:posts!inner(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .abortSignal(signal);
  if (error) throw error;

  const rows = (data ?? []).flatMap(({ post }) => Array.isArray(post) ? post : post ? [post] : []);
  const authorIds = Array.from(new Set(rows.map(post => post.author_id || post.user_id || post.profile_id).filter(Boolean)));
  const { data: profiles } = authorIds.length ? await supabase
    .from('profiles')
    .select('id, full_name, username, avatar_url, is_verified, verification_label')
    .in('id', authorIds)
    .abortSignal(signal) : { data: [] };
  const authors = new Map(profiles?.map(profile => [profile.id, profile]));

  return rows.map(post => {
    const authorId = post.author_id || post.user_id || post.profile_id;
    const author = authors.get(authorId);
    const primaryMedia = post.media_url && post.media_url !== 'null' ? post.media_url : null;
    const mediaUrls = getPostCarouselUrls(post);
    const explicitType = post.post_type || post.media_type || post.type || 'text';
    const legacyMedia = explicitType === 'video' ? post.video_url : explicitType === 'audio' ? post.audio_url : post.image_url;
    const mediaUrl = primaryMedia || legacyMedia || mediaUrls[0] || post.video_url || post.audio_url || post.image_url;
    const type = mediaUrl && mediaUrl === post.video_url ? 'video'
      : mediaUrl && mediaUrl === post.audio_url ? 'audio'
      : !primaryMedia && mediaUrl && (mediaUrl === post.image_url || mediaUrl === mediaUrls[0]) ? 'image'
      : explicitType;
    const content = post.content?.trim() || post.caption?.trim() || '';
    return {
      ...post,
      author_id: authorId,
      author_name: author?.full_name || author?.username || post.author_name || 'Usuário',
      author_username: author?.username || post.author_username,
      author_avatar: author?.avatar_url || post.author_avatar,
      is_verified: author?.is_verified ?? post.is_verified,
      verification_label: author?.verification_label ?? post.verification_label,
      created_date: post.created_at,
      display_date: post.display_date || post.created_at,
      post_type: type,
      content: content || (!mediaUrl ? 'O conteúdo desta publicação está indisponível.' : ''),
      media_url: mediaUrl || null,
      media_urls: mediaUrls,
      background: post.background || post.background_style,
      viewer_state: { ...post.viewer_state, saved: true },
    };
  });
}

export default function SavedPostsPage() {
  const userId = useSessionUserId();
  const profile = getStoredProfile();
  const currentUser = profile?.id === userId ? profile : { id: userId };
  const { data: posts = [], isLoading: loading, error: loadError, mutate } = useSWR(
    userId ? ['saved-posts', userId] : null,
    ([, id]) => fetchSavedPosts(id),
    { dedupingInterval: 60000, revalidateOnFocus: false, shouldRetryOnError: false },
  );

  const removePost = (id: string) => void mutate(current => current?.filter(post => post.id !== id), false);
  const updatePost = (updated: SavedCard) => {
    if (updated.viewer_state?.saved === false) removePost(updated.id);
    else void mutate(current => current?.map(post => post.id === updated.id ? updated : post), false);
  };
  return (
    <main className="min-h-screen bg-background dark:bg-[#080808]">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-background/80 dark:bg-[#080808]/80 backdrop-blur-xl border-b border-border dark:border-white/5">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/" aria-label="Voltar ao Feed" className="p-2 hover:bg-black/5 dark:hover:bg-white/5 rounded-full transition-colors text-zinc-600 dark:text-gray-400 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-xl font-bold text-foreground">Publicações Salvas</h1>
          </div>
          <div className="w-9 h-9 flex items-center justify-center text-whatsapp-teal">
            <Bookmark className="w-5 h-5 fill-whatsapp-teal" />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-2xl mx-auto py-6">
        {loading ? (
          <div role="status" className="flex flex-col items-center justify-center py-20 text-gray-400">
            <RefreshCw className="w-8 h-8 animate-spin text-whatsapp-teal" />
            <span className="sr-only">Carregando publicações salvas…</span>
          </div>
        ) : loadError ? (
          <div role="alert" className="mx-4 flex flex-col items-center gap-4 py-20 text-center text-gray-300">
            <p>Não foi possível carregar suas publicações. Verifique sua conexão e tente novamente.</p>
            <button onClick={() => void mutate()} className="rounded-xl bg-whatsapp-teal px-5 py-2.5 text-sm font-bold text-white hover:bg-whatsapp-tealLight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal">Tentar novamente</button>
          </div>
        ) : !userId ? (
          <div className="flex flex-col items-center justify-center gap-4 py-24 px-10 text-center text-foreground">
            <Bookmark className="w-14 h-14 text-gray-500" aria-hidden="true" />
            <h2 className="text-xl font-bold">Entre para ver suas publicações salvas</h2>
            <Link href="/login" className="rounded-full bg-whatsapp-teal px-6 py-2.5 font-bold text-white hover:bg-whatsapp-tealLight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal">Entrar</Link>
          </div>
        ) : posts.length > 0 ? (
          <div className="space-y-4 px-4">
            {posts.map((post) => (
              <div key={post.id}>
                <PostCard
                  post={post}
                  videoPlayer={post.media_url ? (
                    <SavedVideo key={post.media_url} source={post.media_url} poster={post.thumbnail_url ?? undefined} />
                  ) : undefined}
                  currentUser={currentUser}
                  onDeleted={removePost}
                  onUpdated={updatePost}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-24 px-10 text-center text-foreground">
            <Bookmark className="w-16 h-16 mb-6 text-gray-600" />
            <h2 className="text-xl font-bold mb-2">Nada salvo ainda</h2>
              <p className="text-sm text-gray-400">As publicações que você salvar aparecerão aqui para rever depois.</p>
            <Link href="/" className="mt-8 px-6 py-2 bg-whatsapp-teal rounded-full text-white font-bold hover:bg-whatsapp-tealLight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal">
              Voltar para o Feed
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
