"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Grid, ChevronDown, Globe, Instagram, MessageCircle, MessageSquare,
  Linkedin, Youtube, UserSquare2, PlaySquare, Flame,
  ArrowLeft, RefreshCw, Mic, Camera, Images
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { NotificationService } from "@/lib/notifications";
import { toast } from "sonner";
import PostCard from "@/components/feed/PostCard";
import { VerificationBadge } from "@/components/verification-badge";
import { ProfileConnectionsModal } from "@/components/profile/ProfileConnectionsModal";
import useSWR from 'swr';
import { formatExternalUrl } from '@/lib/url-utils';
import { getPostCarouselUrls, getPostMediaInfo } from '@/utils/post-media';

import { getStoredProfile, type CachedProfile } from "@/lib/profile-cache";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useSessionUserId } from "@/components/auth-guard";

export default function PublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const username = params.username as string;
  const viewerId = useSessionUserId();

  const [cachedViewer, setCachedViewer] = useState(getStoredProfile);
  const currentUser: CachedProfile | null = cachedViewer?.id === viewerId
    ? cachedViewer
    : viewerId ? { id: viewerId } : null;
  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  useBodyScrollLock(!!selectedPost);
  const [view, setView] = useState<'grid' | 'lumes' | 'audio' | 'likes'>('grid');
  const [isConnectionsOpen, setIsConnectionsOpen] = useState(false);
  const [connectionsType, setConnectionsType] = useState<'followers' | 'following'>('followers');
  const [connectionsData, setConnectionsData] = useState<any[]>([]);

  useEffect(() => {
    const syncViewer = () => setCachedViewer(getStoredProfile());
    syncViewer();
    window.addEventListener('profile-hydrated', syncViewer);
    return () => window.removeEventListener('profile-hydrated', syncViewer);
  }, [viewerId]);

  // 1. Motor de Perfil Unificado via SWR (Cache & One-Request)
  const fetcher = async (key: string) => {
    const parts = key.split(':');
    const username = parts[1];
    const viewerId = parts[2];

    // Sanitização rigorosa (Gabarito #11): garante UUID válido ou null real
    const isUUID = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
    const pViewerId = isUUID(viewerId) ? viewerId : null;
    const fetchPublications = (id: string) => supabase.from('posts')
      .select('*', { count: 'exact' })
      .or(`author_id.eq.${id},user_id.eq.${id},profile_id.eq.${id}`)
      .or('post_type.is.null,post_type.neq.story')
      .order('created_at', { ascending: false })
      .limit(50)
      .abortSignal(AbortSignal.timeout(8000));

    try {
      const { data, error } = await supabase.rpc('get_profile_with_state', {
        p_username: username,
        p_viewer_id: pViewerId
      }).abortSignal(AbortSignal.timeout(8000));

      if (!error && data?.profile && Array.isArray(data.posts)) {
        const reportedCount = data.profile.postCount ?? data.profile.posts_count ?? 0;
        if (data.posts.length < reportedCount) {
          const { data: posts, count, error: postsError } = await fetchPublications(data.profile.id);
          if (postsError) throw postsError;
          return { ...data, posts: posts ?? [], profile: { ...data.profile, postCount: count ?? posts?.length ?? 0 } };
        }
        return data;
      }
    } catch (rpcErr) {
      console.warn(`[RPC Warning] get_profile_with_state (${username}):`, rpcErr);
    }

    // Fallback Direto em caso de ausência da RPC
    try {
      const { data: profile, error: pErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('username', username)
        .single();

      if (pErr || !profile) throw pErr || new Error("Perfil não encontrado");

      const [postsRes, followRes] = await Promise.all([
        fetchPublications(profile.id),
        pViewerId ? supabase.from('follows').select('id').eq('follower_id', pViewerId).eq('following_id', profile.id).maybeSingle() : Promise.resolve({ data: null })
      ]);

      if (postsRes.error) throw postsRes.error;
      return {
        profile: { ...profile, postCount: postsRes.count ?? postsRes.data?.length ?? 0 },
        posts: postsRes.data || [],
        liked_posts: [],
        viewer_state: {
          is_following: Boolean((followRes as any)?.data)
        }
      };
    } catch (fallbackErr: any) {
      console.error(`[Fallback Error] (${username}):`, fallbackErr);
      throw fallbackErr;
    }
  };

  const { data, error, mutate } = useSWR(
    username ? `profile:${username}:${viewerId || 'null'}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 300000, // 🛡️ 5 minutos de cache
    }
  );

  const user = data?.profile ? {
    ...data.profile,
    followerCount: data.profile.followerCount ?? data.profile.followers_count ?? 0,
    followingCount: data.profile.followingCount ?? data.profile.following_count ?? 0,
    postCount: data.profile.postCount ?? data.profile.posts_count ?? Math.max(data?.posts?.length || 0, 0)
  } : null;

  const isFollowing = data?.viewer_state?.is_following || false;
  const userPosts = data?.posts || [];
  const likedPosts = data?.liked_posts || [];

  // Memoização das listas baseadas em post_type em vez de regex pesado na renderização
  const filteredPosts = useMemo(() => {
    const list = view === 'likes' ? likedPosts : userPosts;
    return list.filter((post: any) => {
      const mediaInfo = getPostMediaInfo(post);
      if (view === 'lumes') return mediaInfo.isVideo;
      if (view === 'audio') return mediaInfo.isAudio;
      return true;
    }).map((post: any) => ({
      ...post,
      isVideo: getPostMediaInfo(post).isVideo,
      isAudio: getPostMediaInfo(post).isAudio
    }));
  }, [view, userPosts, likedPosts]);

  // 2. Subscrição Realtime Mutando SWR (Em vez de estado local)
  useEffect(() => {
    if (!user?.id) return;

    const handleGlobalSync = (e: any) => {
      if (e.detail.userId === user.id) {
        mutate((prev: any) => {
          if (!prev) return prev;
          return { ...prev, viewer_state: { ...prev.viewer_state, is_following: e.detail.isFollowing } };
        }, false);
      }
    };
    window.addEventListener('user-follow-changed', handleGlobalSync);

    const followChannel = supabase
      .channel(`profile-sync-${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'follows',
        filter: `following_id=eq.${user.id}`
      }, (payload) => {
        mutate((prev: any) => {
          if (!prev) return prev;
          const increment = payload.eventType === 'INSERT' ? 1 : payload.eventType === 'DELETE' ? -1 : 0;
          return {
            ...prev,
            profile: {
              ...prev.profile,
              followers_count: Math.max(0, (prev.profile.followers_count || 0) + increment)
            }
          };
        }, false);
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'follows',
        filter: `follower_id=eq.${user.id}`
      }, (payload) => {
        mutate((prev: any) => {
          if (!prev) return prev;
          const increment = payload.eventType === 'INSERT' ? 1 : payload.eventType === 'DELETE' ? -1 : 0;
          return {
            ...prev,
            profile: {
              ...prev.profile,
              following_count: Math.max(0, (prev.profile.following_count || 0) + increment)
            }
          };
        }, false);
      })
      .subscribe();

    return () => {
      window.removeEventListener('user-follow-changed', handleGlobalSync);
      supabase.removeChannel(followChannel);
    };
  }, [user?.id, mutate]);

  const loading = !data && !error;

  const fetchConnections = async (type: 'followers' | 'following', profileId: string) => {
    setConnectionsType(type);
    setIsConnectionsOpen(true);
    setConnectionsData([]);

    try {
      let authUserId = null;
      try {
        const cached = localStorage.getItem('fc_profile_cache');
        if (cached) authUserId = JSON.parse(cached).id;
        else {
          const { data: { user: authUser } } = await supabase.auth.getUser();
          authUserId = authUser?.id;
        }
      } catch (authErr) {}

      const query = supabase.from('follows').select('follower_id, following_id');
      if (type === 'followers') query.eq('following_id', profileId);
      else query.eq('follower_id', profileId);

      const { data: follows, error: followError } = await query;
      if (followError || !follows || follows.length === 0) return;

      const userIds = follows.map(f => type === 'followers' ? f.follower_id : f.following_id);

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .in('id', userIds);

        if (profiles && authUserId) {
          const { data: myFollowing } = await supabase.from('follows').select('following_id').eq('follower_id', authUserId);
          const myFollowSet = new Set(myFollowing?.map(m => m.following_id) || []);
          const enriched = profiles.map(p => ({ ...p, is_common: myFollowSet.has(p.id) }));
          setConnectionsData(enriched);
        } else if (profiles) {
          setConnectionsData(profiles);
        }
      }
    } catch (err: any) {
      console.error("Erro ao buscar conexões:", err);
    }
  };

  const toggleFollow = async () => {
    if (!currentUser || !user || !data) return;
    if (currentUser.id === user.id) return;

    const oldFollowing = isFollowing;
    const newFollowing = !oldFollowing;

    // 🚀 ATUALIZAÇÃO NUCLEAR OTIMISTA (SWR Mutate)
    const optimisticData = {
      ...data,
      viewer_state: { ...data.viewer_state, is_following: newFollowing },
      profile: {
        ...data.profile,
        followers_count: newFollowing ? (data.profile.followers_count || 0) + 1 : Math.max(0, (data.profile.followers_count || 0) - 1)
      }
    };

    mutate(optimisticData, false);

    try {
      const { data: newStatus, error } = await supabase.rpc('toggle_follow', {
        p_follower_id: currentUser.id,
        p_following_id: user.id
      });
      if (error) throw error;

      if (newStatus) {
        await NotificationService.notify({
          recipientId: user.id,
          senderId: currentUser.id,
          type: 'follow',
          content: 'começou a te seguir'
        });
      }

      window.dispatchEvent(new CustomEvent('user-follow-changed', {
        detail: { userId: user.id, isFollowing: newStatus }
      }));
    } catch (err) {
      mutate(data, false);
      toast.error("Erro ao processar seguimento");
    }
  };


  return (
    <div className="min-h-screen pb-20 max-w-2xl mx-auto border-x bg-white dark:bg-black text-gray-900 dark:text-white transition-colors" suppressHydrationWarning>
      {/* Banner */}
      <div className="relative h-48 w-full bg-gray-900 overflow-hidden">
        {user?.banner_url ? (
          <img src={user.banner_url} className="w-full h-full object-cover" alt="Banner" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-whatsapp-teal/20 via-black to-whatsapp-green/20" />
        )}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 absolute top-0 left-0 right-0 z-50 bg-gradient-to-b from-black/60 to-transparent">
        <button onClick={() => router.back()} className="p-2 hover:bg-white/10 rounded-lg transition-all text-white">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="text-lg font-bold tracking-tight text-white drop-shadow-md">@{user?.username || '...'}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 -mt-12 relative z-10 pb-2">
        <div className="flex items-center justify-between gap-4 mb-6 pt-12">
          <div className="w-[100px] h-[100px] rounded-[32px] p-[3px] bg-black">
             <div className="w-full h-full rounded-[28px] border-4 border-black overflow-hidden bg-gray-800 shadow-2xl relative">
                {user?.avatar_url && !user.avatar_url.includes('vercel.sh') ? (
                  <img src={user.avatar_url} className="w-full h-full object-cover" alt="" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-whatsapp-teal to-emerald-600 flex items-center justify-center text-white font-black text-2xl uppercase shadow-inner">
                    {(() => {
                      const name = user?.full_name || user?.username || "U";
                      const parts = name.trim().split(/\s+/);
                      return parts.length >= 2 ? (parts[0][0] + parts[parts.length-1][0]).toUpperCase() : parts[0][0].toUpperCase();
                    })()}
                  </div>
                )}
             </div>
          </div>

          <div className="flex-1 flex justify-around items-start text-center pt-8">
            <div className="flex flex-col min-w-[72px] cursor-default select-none">
              <span className="font-bold text-lg leading-none tabular-nums">
                {(user?.postCount ?? 0).toLocaleString()}
              </span>
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">
                Publicações
              </span>
            </div>
            {user?.show_counters !== false && (
              <>
                <button
                  type="button"
                  onClick={() => user?.id && fetchConnections('followers', user.id)}
                  disabled={!user?.id}
                  className="flex flex-col min-w-[72px] hover:opacity-70 active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none"
                  aria-label={`${(user?.followerCount ?? 0).toLocaleString()} seguidores`}
                >
                  <span className="font-bold text-lg leading-none tabular-nums">
                    {(user?.followerCount ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">
                    Seguidores
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => user?.id && fetchConnections('following', user.id)}
                  disabled={!user?.id}
                  className="flex flex-col min-w-[72px] hover:opacity-70 active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none"
                  aria-label={`${(user?.followingCount ?? 0).toLocaleString()} seguindo`}
                >
                  <span className="font-bold text-lg leading-none tabular-nums">
                    {(user?.followingCount ?? 0).toLocaleString()}
                  </span>
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">
                    Seguindo
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-0.5 mb-6">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <h2 className="font-bold text-sm tracking-tight truncate">{user?.full_name}</h2>
            {user?.is_verified && (
              <VerificationBadge
                role={user?.verification_label || 'Verificado'}
                size="sm"
              />
            )}
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{user?.bio}</p>
          {user?.church && <p className="text-xs text-whatsapp-teal dark:text-whatsapp-green font-bold uppercase tracking-wider mt-1">{user.church}</p>}
          {user?.website_url && (
            <a
              href={formatExternalUrl(user.website_url, 'website')}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-500 font-bold hover:underline block mt-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal"
            >
              {user.website_url.replace('https://', '').replace('http://', '')}
            </a>
          )}
        </div>

        <div className="flex gap-2 mb-6">
          {(currentUser?.id && user?.id && (currentUser.id === user.id || (currentUser.username && currentUser.username === username))) ? (
            <button
              onClick={() => router.push('/profile')}
              className="flex-1 bg-gray-100 dark:bg-white/10 py-2 rounded-xl text-sm font-bold uppercase tracking-wide text-gray-900 dark:text-white"
            >
              Editar Perfil
            </button>
          ) : (
            <button
              onClick={toggleFollow}
              className={cn(
                "flex-1 py-2 rounded-xl text-sm font-bold transition-all active:scale-95 uppercase tracking-wide",
                isFollowing
                  ? "bg-gray-100 dark:bg-white/5 border border-black/5 dark:border-white/10 text-gray-500 dark:text-gray-400"
                  : "bg-whatsapp-teal text-white shadow-lg shadow-whatsapp-teal/20"
              )}
            >
              {isFollowing ? "Seguindo" : "Seguir"}
            </button>
          )}
          <button
            onClick={() => {
              const isOwnProfile = currentUser?.id === user?.id || (currentUser?.username && currentUser.username === username);
              router.push(isOwnProfile ? '/messages' : `/messages?userId=${user?.id}`);
            }}
            className="flex-1 bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 flex items-center justify-center gap-2 rounded-xl transition-all border border-black/5 dark:border-white/5 active:scale-95 text-sm font-bold uppercase tracking-wide text-gray-900 dark:text-white"
          >
            <MessageSquare className="w-4 h-4 text-gray-500 dark:text-gray-300" />
            Chat
          </button>
        </div>

        {/* Social Links Row */}
        {([
          { label: 'Instagram', icon: Instagram, color: 'hover:text-pink-500', key: 'instagram_url', type: 'instagram' },
          { label: 'WhatsApp', icon: MessageCircle, color: 'hover:text-green-500', key: 'whatsapp_url', type: 'whatsapp' },
          { label: 'LinkedIn', icon: Linkedin, color: 'hover:text-blue-500', key: 'linkedin_url', type: 'linkedin' },
          { label: 'YouTube', icon: Youtube, color: 'hover:text-red-500', key: 'youtube_url', type: 'youtube' },
        ].filter(l => user?.[l.key]).length > 0) && (
          <div className="flex items-center gap-3 mb-6">
            {[
              { label: 'Instagram', icon: Instagram, color: 'hover:text-pink-500', key: 'instagram_url', type: 'instagram' },
              { label: 'WhatsApp', icon: MessageCircle, color: 'hover:text-green-500', key: 'whatsapp_url', type: 'whatsapp' },
              { label: 'LinkedIn', icon: Linkedin, color: 'hover:text-blue-500', key: 'linkedin_url', type: 'linkedin' },
              { label: 'YouTube', icon: Youtube, color: 'hover:text-red-500', key: 'youtube_url', type: 'youtube' },
            ].filter(link => user?.[link.key]).map((link) => (
              <a
                key={link.label}
                href={formatExternalUrl(user?.[link.key], link.type)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir ${link.label}`}
                className={cn(
                  "w-11 h-11 rounded-2xl bg-gray-100 dark:bg-white/5 border border-black/5 dark:border-white/10 flex items-center justify-center transition-colors active:scale-90 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp-teal",
                  link.color
                )}
                title={link.label}
              >
                <link.icon className="w-5 h-5 text-gray-500 dark:text-gray-400 group-hover:text-inherit transition-colors" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="flex border-t border-white/10 mt-4 h-12">
        <button type="button" onClick={() => setView('grid')} aria-label="Publicações" aria-pressed={view === 'grid'} className={cn("flex-1 flex justify-center items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-whatsapp-teal", view === 'grid' ? "text-white border-t-2 border-white -mt-[2px]" : "text-gray-500")}>
          <Grid className="w-6 h-6" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setView('lumes')} aria-label="Vídeos" aria-pressed={view === 'lumes'} className={cn("flex-1 flex justify-center items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-whatsapp-teal", view === 'lumes' ? "text-white border-t-2 border-white -mt-[2px]" : "text-gray-500")}>
          <PlaySquare className="w-6 h-6" aria-hidden="true" />
        </button>
        <button onClick={() => setView('audio')} aria-label="Áudios" aria-pressed={view === 'audio'} className={cn("flex-1 flex justify-center items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-whatsapp-teal", view === 'audio' ? "text-white border-t-2 border-white -mt-[2px]" : "text-gray-500")}>
          <Mic className="w-6 h-6" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setView('likes')} aria-label="Curtidas" aria-pressed={view === 'likes'} className={cn("flex-1 flex justify-center items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-whatsapp-teal", view === 'likes' ? "text-white border-t-2 border-white -mt-[2px]" : "text-gray-500")}>
          <Flame className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-[2px]">
        {filteredPosts.map((post: any) => {
          const carouselUrls = getPostCarouselUrls(post);
          const previewUrl = carouselUrls.length > 1 ? carouselUrls[0] : post.media_url;
          return (
            <button
              key={post.id}
              type="button"
              onClick={() => setSelectedPost(post)}
              aria-label={`Abrir publicação${post.isAudio ? ' de áudio' : post.isVideo ? ' de vídeo' : ''}${post.content ? `: ${String(post.content).slice(0, 80)}` : ''}`}
              className="aspect-square relative group cursor-pointer overflow-hidden bg-gray-900 border border-white/5 text-left focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-whatsapp-teal"
            >
              {previewUrl ? (
                post.isAudio ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-whatsapp-dark to-[#111b21]">
                     <div className="w-10 h-10 rounded-full bg-whatsapp-teal/20 flex items-center justify-center mb-2 animate-pulse">
                        <Mic className="w-5 h-5 text-whatsapp-teal" />
                     </div>
                  </div>
                ) : post.isVideo ? (
                  <video
                    src={`${previewUrl}#t=0.001`}
                    preload="metadata"
                    crossOrigin="anonymous"
                    className="absolute inset-0 w-full h-full object-cover"
                    muted
                    playsInline
                  />
                ) : (
                  <img src={previewUrl} width={320} height={320} className="absolute inset-0 w-full h-full object-cover" alt={post.content ? `Imagem da publicação: ${String(post.content).slice(0, 80)}` : 'Imagem da publicação'} loading="lazy" />
                )
              ) : (
                <div className="absolute inset-0 flex items-center justify-center p-2 text-[8px] text-gray-500 text-center uppercase font-bold overflow-hidden">{post.content}</div>
              )}
              {post.isVideo && (
                <div className="absolute top-2 right-2 z-10">
                  <PlaySquare className="w-4 h-4 text-white drop-shadow-md" />
                </div>
              )}
              {carouselUrls.length > 1 && (
                <div className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur" aria-label={`Carrossel com ${carouselUrls.length} fotos`}>
                  <Images className="h-3.5 w-3.5" />{carouselUrls.length}
                </div>
              )}
            </button>
          );
        })}
        {filteredPosts.length === 0 && (
          <div className="col-span-3 py-20 text-center opacity-20">
            <p className="text-xs font-bold uppercase tracking-widest">Nenhuma publicação</p>
          </div>
        )}
      </div>

      {selectedPost && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm transition-all" onClick={() => setSelectedPost(null)}>
           <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto no-scrollbar" onClick={e => e.stopPropagation()}>
              <PostCard
                post={{...selectedPost, author_name: user?.full_name, author_username: user?.username, author_avatar: user?.avatar_url}}
                currentUser={currentUser}
              />
           </div>
        </div>
      )}

      <ProfileConnectionsModal
        isOpen={isConnectionsOpen}
        onClose={() => setIsConnectionsOpen(false)}
        type={connectionsType}
        data={connectionsData}
      />
    </div>
  );
}
