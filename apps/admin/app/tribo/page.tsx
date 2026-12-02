"use client";

import React, { useState, useEffect, useRef, Suspense, useCallback, type MouseEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { Flame, MessageCircle, Share2, Volume2, VolumeX, Play, ArrowLeft, Repeat, Bookmark } from 'lucide-react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';
import CommentsSection from '@/components/feed/CommentsSection';
import { cn } from '@/lib/utils';
import { inlineVideoPoster } from '@/lib/inline-video-poster';
import { NotificationService } from '@/lib/notifications';
import ExternalMediaNative, { parseExternalMedia } from '@/components/feed/ExternalMediaNative';
import { useTribo } from '@/hooks/useTribo';
import { useSearchParams } from 'next/navigation';
import { mutate as globalMutate } from 'swr'; // 6. Removido import dinâmico

const ShareModal = dynamic(() => import('@/components/feed/ShareModal'), { ssr: false });
const reelActionButton = "flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
const reelActionCircle = "flex size-9 items-center justify-center rounded-full border border-white/10 bg-black/40 backdrop-blur-md transition-transform active:scale-90";

// Componente memoizado para cada Reel
const ReelItem = React.memo(({ 
  reel, 
  idx, 
  isActive, 
  isNear, 
  muted, 
  user,
  followingMap,
  toggleFollow,
  toggleLike,
  toggleRepost,
  toggleSave,
  onShare,
  registerVideoRef,
  registerContainerRef,
  onPlayToggle,
  isPlaying,
  setShowComments,
  showComments
}: any) => {
  const isLiked = reel.is_liked;
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoReady(false);
    setVideoFailed(false);
  }, [reel.id, reel.media_url]);
  const rawMediaUrl = reel.media_url || reel.content || "";
  const externalMedia = parseExternalMedia(rawMediaUrl);
  const isExternalMedia = reel.post_type === 'external_media' || externalMedia.platform !== 'unknown';
  const isNativeVideo = !isExternalMedia && !!reel.media_url;
  const attachContainer = useCallback(
    (element: HTMLDivElement | null) => registerContainerRef(reel.id, element),
    [reel.id, registerContainerRef],
  );

  return (
    <div
      ref={attachContainer}
      data-index={idx}
      data-id={reel.id}
      className="relative w-full h-[100dvh] snap-start snap-always overflow-hidden reel-container"
    >
      {(() => {
        const externalUrl = isExternalMedia ? (externalMedia.platform !== 'unknown' ? rawMediaUrl : reel.media_url) : null;
        const videoUrl = isNativeVideo ? reel.media_url : null;

        if (isExternalMedia && externalUrl) {
          return (
            <div className="absolute inset-0 w-full h-full overflow-hidden bg-black flex items-center justify-center">
              <div className="absolute left-1/2 top-0 h-full w-[min(100vw,56.25dvh)] -translate-x-1/2 overflow-hidden bg-black">
                {isActive ? (
                  <ExternalMediaNative url={externalUrl} isActive className="w-full h-full" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-zinc-900">
                    {externalMedia.platform.startsWith('youtube') && externalMedia.id ? (
                      <img src={`https://img.youtube.com/vi/${externalMedia.id}/hqdefault.jpg`} alt="" className="h-full w-full object-cover opacity-60" loading="lazy" />
                    ) : null}
                    <Play className="absolute h-14 w-14 fill-white text-white drop-shadow-lg" />
                  </div>
                )}
              </div>
            </div>
          );
        }

        if (videoUrl) {
          return isNear ? (
            <video
              ref={(el) => registerVideoRef(reel.id, el)}
              data-reel-id={reel.id}
              src={videoUrl}
              loop
              playsInline
              controls={false}
              webkit-playsinline="true"
              muted={muted}
              onClick={() => onPlayToggle(reel.id)}
              preload="metadata"
              poster={inlineVideoPoster(reel.thumbnail_url)}
              onLoadedData={() => { setVideoReady(true); setVideoFailed(false); }}
              onError={() => { setVideoFailed(true); setVideoReady(true); }}
              className="absolute inset-0 w-full h-full object-cover cursor-pointer"
            />
          ) : (
            <div 
              className="absolute inset-0 w-full h-full object-cover bg-black bg-center bg-cover" 
              style={reel.thumbnail_url ? { backgroundImage: `url(${reel.thumbnail_url})` } : {}} 
            />
          );
        }

        return (
          <div className="absolute inset-0 w-full h-full bg-zinc-950 flex flex-col items-center justify-center p-8 text-center gap-3">
            <p className="text-white text-base font-medium max-w-sm">{reel.content || "Vídeo indisponível"}</p>
          </div>
        );
      })()}

      {isNativeVideo && isActive && !videoReady && (
        <div className="absolute inset-0 z-[5] flex items-center justify-center bg-black/40 pointer-events-none">
          <div className="h-10 w-10 rounded-full border-3 border-white/30 border-t-white animate-spin" />
        </div>
      )}
      {videoFailed && isActive && (
        <div className="pointer-events-none absolute inset-0 z-[12] flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
          <p className="text-sm font-bold text-white">Este vídeo não pôde ser carregado.</p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              const video = document.querySelector<HTMLVideoElement>(`video[data-reel-id="${reel.id}"]`);
              if (!video) return;
              setVideoFailed(false);
              setVideoReady(false);
              video.load();
              if (isPlaying) void video.play().catch(() => {});
            }}
            className="pointer-events-auto rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Gradientes - Reduzidos p/ economizar GPU */}
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/70 via-black/20 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />

      {/* Compact play control while this reel is paused */}
      {!isPlaying && !videoFailed && isActive && (
        <button
          type="button"
          aria-label="Reproduzir vídeo"
          onClick={(event) => { event.stopPropagation(); onPlayToggle(reel.id); }}
          className="absolute left-1/2 top-1/2 z-20 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-lg backdrop-blur-sm transition-opacity duration-150 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
        </button>
      )}

      {/* Info Lateral / Bottom */}
      <div className="absolute bottom-40 left-4 right-20 z-[14] space-y-4">
        <div className="flex items-center gap-3">
          <Link
            href={`/profile/${reel.author_username}`}
            onClick={(e: MouseEvent<HTMLAnchorElement>) => e.stopPropagation()}
            className="group"
          >
            <div className="relative">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-white ring-2 ring-whatsapp-green ring-offset-2 ring-offset-black transition-transform group-active:scale-90">
                {reel.author_avatar ? (
                  <img src={reel.author_avatar} className="w-full h-full object-cover" alt="" loading="lazy" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-whatsapp-teal to-whatsapp-green flex items-center justify-center text-white font-black">
                    {(reel.author_name || 'U')[0]}
                  </div>
                )}
              </div>
              <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-whatsapp-green rounded-full border-2 border-black flex items-center justify-center">
                <span className="text-[10px] text-black font-black">+</span>
              </div>
            </div>
          </Link>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <h3 className="text-white font-black text-sm drop-shadow-lg">@{reel.author_username}</h3>
              {user?.id !== (reel.author_id || reel.user_id) && (
                <button
                  onClick={(e) => { e.stopPropagation(); toggleFollow(reel.author_id || reel.user_id); }}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold transition-all active:scale-90",
                    followingMap[reel.author_id || reel.user_id]
                      ? "bg-white/10 text-white/50 border border-white/10"
                      : "bg-whatsapp-green text-black hover:bg-whatsapp-greenLight"
                  )}
                >
                  {followingMap[reel.author_id || reel.user_id] ? 'Seguindo' : 'Seguir'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-whatsapp-green animate-pulse" />
              <span className="text-white/60 text-[10px] font-bold uppercase tracking-widest leading-none">Original Audio</span>
            </div>
          </div>
        </div>

        {reel.content && (
          <p className="text-white/90 text-[14px] leading-snug drop-shadow-md line-clamp-2 max-w-[85%] font-medium">
            {reel.content}
          </p>
        )}
      </div>

      {/* Botões Laterais */}
      <div className="absolute right-4 bottom-32 z-20 flex flex-col items-center gap-3">
        <button type="button" aria-label={isLiked ? "Remover curtida" : "Curtir publicação"} aria-pressed={isLiked} onClick={(e) => { e.stopPropagation(); toggleLike(reel); }} className={reelActionButton}>
          <div className={cn(
            reelActionCircle,
            isLiked && "bg-orange-500/20 border-orange-500/50"
          )}>
            <Flame className={cn("size-[18px] transition-colors", isLiked ? 'text-orange-500 fill-orange-500' : 'text-white')} />
          </div>
          <span className="text-white text-[11px] font-black drop-shadow-md">{reel.likes_count || 0}</span>
        </button>

        <button type="button" aria-label="Comentários" aria-expanded={showComments && isActive} onClick={(e) => { e.stopPropagation(); setShowComments((v: boolean) => !v); }} className={reelActionButton}>
          <div className={reelActionCircle}>
            <MessageCircle className="size-[18px] text-white" />
          </div>
          <span className="text-white text-[11px] font-black drop-shadow-md">{reel.comments_count || 0}</span>
        </button>

        <button
          type="button"
          aria-label="Compartilhar publicação"
          onClick={(e) => {
            e.stopPropagation();
            onShare({ id: reel.id, content: reel.content });
          }}
          className={reelActionButton}
        >
          <div className={reelActionCircle}><Share2 className="size-[18px] text-white" /></div>
        </button>

        <button type="button" aria-label={muted ? "Ativar som" : "Desativar som"} onClick={(e) => { e.stopPropagation(); onPlayToggle('MUTE'); }} className={reelActionButton}>
          <div className={reelActionCircle}>
            {muted ? <VolumeX className="size-[18px] text-white" /> : <Volume2 className="size-[18px] text-whatsapp-green" />}
          </div>
        </button>

        <button type="button" aria-label={reel.is_reposted ? "Desfazer republicação" : "Republicar publicação"} aria-pressed={reel.is_reposted} onClick={(e) => { e.stopPropagation(); toggleRepost(reel); }} className={reelActionButton}>
          <div className={cn(
            reelActionCircle,
            reel.is_reposted && "bg-whatsapp-green/20 border-whatsapp-green/50"
          )}>
            <Repeat className={cn("size-[18px] transition-colors", reel.is_reposted ? 'text-whatsapp-green' : 'text-white')} />
          </div>
          <span className="text-white text-[11px] font-black drop-shadow-md">{reel.reposts_count || 0}</span>
        </button>

        <button type="button" aria-label={reel.is_saved ? "Remover publicação dos salvos" : "Salvar publicação"} aria-pressed={reel.is_saved} onClick={(e) => { e.stopPropagation(); toggleSave(reel); }} className={reelActionButton}>
          <div className={cn(
            reelActionCircle,
            reel.is_saved && "bg-yellow-500/20 border-yellow-500/50"
          )}>
            <Bookmark className={cn("size-[18px] transition-colors", reel.is_saved ? 'text-yellow-500 fill-yellow-500' : 'text-white')} />
          </div>
        </button>
      </div>

      {showComments && isActive && (
        <div
          className="absolute bottom-0 left-0 right-0 z-50 bg-card text-card-foreground rounded-t-[40px] border-t border-border h-[70vh] flex flex-col animate-in slide-in-from-bottom duration-500 overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex flex-col items-center py-4 border-b border-border bg-muted">
            <div className="w-12 h-1.5 rounded-full bg-black/15 dark:bg-white/20 mb-4" />
            <h2 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-600 dark:text-zinc-400">Conversas Espirituais</h2>
          </div>
          <div className="flex-1 overflow-y-auto p-6 no-scrollbar">
            <CommentsSection postId={reel.id} user={user} postAuthorId={reel.author_id || reel.user_id} />
          </div>
        </div>
      )}
    </div>
  );
});

ReelItem.displayName = 'ReelItem';

function TriboContent() {
  const searchParams = useSearchParams();
  const initialReelId = searchParams?.get('id');

  const [user, setUser] = useState<any>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [showComments, setShowComments] = useState(false);
  const [sharedReel, setSharedReel] = useState<{ id: string; content?: string } | null>(null);
  const [followingMap, setFollowingMap] = useState<{ [key: string]: boolean }>({});
  const [isPlaying, setIsPlaying] = useState(true);

  const { reels, isLoading, loadMore, mutate, error: triboError, isReachingEnd, isValidating, size: triboPageSize } = useTribo(user?.id || null, initialReelId);

  

  

  // Refs otimizadas por ID
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const containerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const isFetchingMore = useRef(false);
  const resumePlaybackRef = useRef(true);
  const isPlayingRef = useRef(isPlaying);
  const pageWasHiddenRef = useRef(false);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    const initAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single();
        setUser(profile);
      }
    };
    initAuth();
  }, []);

  useEffect(() => {
    const handleGlobalSync = (e: any) => {
      setFollowingMap(prev => ({ ...prev, [e.detail.userId]: e.detail.isFollowing }));
    };
    window.addEventListener('user-follow-changed', handleGlobalSync);
    return () => window.removeEventListener('user-follow-changed', handleGlobalSync);
  }, []);

  useEffect(() => {
    const fetchFollows = async () => {
      if (!user?.id) return;
      try {
        const { data } = await supabase.from('follows').select('following_id').eq('follower_id', user.id);
        if (data) {
          setFollowingMap(prev => {
            const newMap = { ...prev };
            data.forEach((f: any) => { newMap[f.following_id] = true; });
            return newMap;
          });
        }
      } catch (err) {}
    };
    fetchFollows();
  }, [user?.id]);

  // 1. IntersectionObserver Estável
  useEffect(() => {
    observerRef.current = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const idx = Number((entry.target as HTMLElement).dataset.index);
          setCurrentIdx(idx);
          setShowComments(false);
        }
      });
    }, { threshold: 0.6 });

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []); // Sem dependências pesadas

  // Trigger loadMore isolado
  useEffect(() => {
    if (isReachingEnd || isValidating) return;
    const nearEnd = reels.length > 0 && currentIdx >= reels.length - 3;
    if (!nearEnd || isFetchingMore.current) return;
    isFetchingMore.current = true;
    void loadMore()
      .catch(() => undefined)
      .finally(() => { isFetchingMore.current = false; });
  }, [currentIdx, reels.length, loadMore, isReachingEnd, isValidating]);

  // Registros via Callback Ref
  const registerContainerRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      containerRefs.current.set(id, el);
      observerRef.current?.observe(el);
    } else {
      const oldEl = containerRefs.current.get(id);
      if (oldEl && observerRef.current) observerRef.current.unobserve(oldEl);
      containerRefs.current.delete(id);
    }
  }, []);

  const registerVideoRef = useCallback((id: string, el: HTMLVideoElement | null) => {
    if (el) {
      videoRefs.current.set(id, el);
    } else {
      videoRefs.current.delete(id);
    }
  }, []);

  // 4. Simplificação do Controle de Vídeo Centralizado
  useEffect(() => {
    const currentReel = reels[currentIdx];
    const currentId = currentReel?.id;

    videoRefs.current.forEach((videoEl, id) => {
      if (!videoEl) return;
      
      videoEl.muted = muted; // Sincroniza o mudo para todos os renderizados
      
      if (id === currentId) {
        if (isPlaying && videoEl.src && videoEl.src !== window.location.href) {
          const playPromise = videoEl.play();
          if (playPromise !== undefined) {
            playPromise.catch(() => {
              // Fallback mobile
              videoEl.muted = true;
              setMuted(true);
              videoEl.play().catch(() => setIsPlaying(false));
            });
          }
        } else {
          videoEl.pause();
        }
      } else {
        videoEl.pause();
      }
    });
  }, [currentIdx, reels, isPlaying, muted]);

  // Limpeza em background
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && !pageWasHiddenRef.current) {
        pageWasHiddenRef.current = true;
        resumePlaybackRef.current = isPlayingRef.current;
        setIsPlaying(false);
      } else if (!document.hidden && pageWasHiddenRef.current) {
        pageWasHiddenRef.current = false;
        setIsPlaying(resumePlaybackRef.current);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  const handlePlayToggle = useCallback((actionOrId: string) => {
    if (actionOrId === 'MUTE') {
      setMuted(m => !m);
      return;
    }
    
    // Toggle play/pause se clicar no vídeo
    setIsPlaying(prev => !prev);
  }, []);

  // 5. Mutates mais leves (Atualizações Otimistas)
  const toggleLike = useCallback(async (reel: any) => {
    if (!user) return;
    const isLiked = reel.is_liked;
    const newCount = isLiked ? Math.max(0, (reel.likes_count || 0) - 1) : (reel.likes_count || 0) + 1;

    mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) =>
      r.id === reel.id ? { ...r, is_liked: !isLiked, likes_count: newCount } : r
    )), { revalidate: false });

    try {
      const { data: isNowLiked, error } = await supabase.rpc("toggle_like", {
        p_post_id: reel.id,
        p_profile_id: user.id,
      });

      if (error) throw error;

      mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) =>
        r.id === reel.id ? { ...r, is_liked: isNowLiked } : r
      )), { revalidate: false });

      if (isNowLiked) {
        await NotificationService.notify({
          recipientId: reel.author_id,
          senderId: user.id,
          type: 'like',
          postId: reel.id
        });
      }
    } catch (err) {
      mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) =>
        r.id === reel.id ? { ...r, is_liked: isLiked, likes_count: reel.likes_count } : r
      )), { revalidate: false });
      toast.error("Não foi possível processar sua curtida");
    }
  }, [user, mutate]);

  const toggleRepost = useCallback(async (reel: any) => {
    if (!user) return;
    const isReposted = reel.is_reposted;

    mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) => r.id === reel.id ? {
      ...r,
      is_reposted: !isReposted,
      reposts_count: (r.reposts_count || 0) + (isReposted ? -1 : 1)
    } : r)), { revalidate: false });

    try {
      if (isReposted) {
        const { error } = await supabase.from('reposts').delete().eq('post_id', reel.id).eq('profile_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('reposts').insert({ post_id: reel.id, profile_id: user.id });
        if (error) throw error;
        toast.success("Republicado!");

        await NotificationService.notify({
          recipientId: reel.author_id,
          senderId: user.id,
          type: 'repost',
          postId: reel.id
        });
      }
    } catch (err) {
      mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) => r.id === reel.id ? {
        ...r,
        is_reposted: isReposted,
        reposts_count: reel.reposts_count
      } : r)), { revalidate: false });
      toast.error("Não foi possível republicar este vídeo.");
    }
  }, [user, mutate]);

  const toggleSave = useCallback(async (reel: any) => {
    if (!user) return;
    const isSaved = reel.is_saved;

    mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) => r.id === reel.id ? { ...r, is_saved: !isSaved } : r)), { revalidate: false });

    try {
      if (isSaved) {
        const { error } = await supabase.from('saved_posts').delete().eq('post_id', reel.id).eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('saved_posts').insert({ post_id: reel.id, user_id: user.id });
        if (error) throw error;
        toast.success("Salvo nos favoritos!");
      }
      
      // 6. Usando import fixo
      globalMutate(`profile_full:${user.id}`);
    } catch (err) {
      mutate((currentPages: any) => currentPages?.map((page: any) => page.map((r: any) => r.id === reel.id ? { ...r, is_saved: isSaved } : r)), { revalidate: false });
      toast.error("Erro ao salvar publicação");
    }
  }, [user, mutate]);

  const toggleFollow = useCallback(async (authorId: string) => {
    if (!user) { toast.error("Faça login para seguir"); return; }
    if (user.id === authorId) return;

    const isFollowing = !!followingMap[authorId];
    setFollowingMap(prev => ({ ...prev, [authorId]: !isFollowing }));

    try {
      const { data: newStatus, error } = await supabase.rpc('toggle_follow', {
        p_follower_id: user.id,
        p_following_id: authorId
      });

      if (error) throw error;

      setFollowingMap(prev => ({ ...prev, [authorId]: newStatus }));

      if (newStatus) {
        await NotificationService.notify({
          recipientId: authorId,
          senderId: user.id,
          type: 'follow'
        });
      }

      window.dispatchEvent(new CustomEvent('user-follow-changed', {
        detail: { userId: authorId, isFollowing: newStatus }
      }));
    } catch (err) {
      setFollowingMap(prev => ({ ...prev, [authorId]: isFollowing }));
      toast.error("Erro ao processar seguimento");
    }
  }, [user, followingMap]);

  if (isLoading && reels.length === 0) return (
    <div className="fixed inset-0 flex items-center justify-center bg-background">
      <div className="w-12 h-12 border-4 border-whatsapp-green/20 border-t-whatsapp-green rounded-full animate-spin" />
    </div>
  );

  if (triboError && reels.length === 0) return (
    <div className="fixed inset-0 flex flex-col items-center justify-center space-y-4 bg-background px-6 text-center text-foreground">
      <Flame className="h-10 w-10 text-orange-400" />
      <h2 className="text-xl font-bold">Não foi possível carregar a Tribo</h2>
      <p className="max-w-sm text-sm text-zinc-600 dark:text-zinc-400">Verifique sua conexão e tente novamente.</p>
      <button onClick={() => { void mutate(); }} className="rounded-full bg-whatsapp-green px-6 py-2.5 text-sm font-bold text-black">Tentar novamente</button>
    </div>
  );

  if (!isLoading && reels.length === 0) return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-background text-foreground px-6 text-center space-y-4">
      <div className="w-16 h-16 rounded-full bg-muted border border-border flex items-center justify-center">
        <Flame className="w-8 h-8 text-whatsapp-teal dark:text-whatsapp-green" />
      </div>
      <h2 className="text-xl font-bold">Nenhum vídeo na Tribo ainda</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-xs">
        Seja o primeiro a publicar um vídeo curto ou volte para o feed principal para ver mais publicações.
      </p>
      <Link
        href="/"
        className="px-6 py-2.5 rounded-full bg-whatsapp-green text-black font-bold text-sm hover:bg-whatsapp-greenLight transition-all active:scale-95 shadow-lg"
      >
        Voltar ao Feed
      </Link>
    </div>
  );

  return (
    <div className="fixed inset-0 bg-background overflow-hidden select-none touch-none flex justify-center">
      <div
        className="h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar relative w-full sm:max-w-[450px] bg-black sm:border-x sm:border-border"
        style={{ scrollbarWidth: 'none' }}
      >
        {reels.map((reel: any, idx: number) => {
          const isActive = currentIdx === idx;
          // 3. Renderiza os `<video>` com <= 1 vizinho (em vez de 2)
          const isNear = Math.abs(currentIdx - idx) <= 1;

          return (
            <ReelItem
              key={reel.id}
              reel={reel}
              idx={idx}
              isActive={isActive}
              isNear={isNear}
              muted={muted}
              user={user}
              followingMap={followingMap}
              toggleFollow={toggleFollow}
              toggleLike={toggleLike}
              toggleRepost={toggleRepost}
              toggleSave={toggleSave}
              onShare={setSharedReel}
              registerVideoRef={registerVideoRef}
              registerContainerRef={registerContainerRef}
              onPlayToggle={handlePlayToggle}
              isPlaying={isPlaying}
              setShowComments={setShowComments}
              showComments={showComments}
            />
          );
        })}
      </div>

      <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-6 pt-[calc(env(safe-area-inset-top)+14px)] pb-4 pointer-events-none text-foreground">
        <Link href="/" aria-label="Voltar ao feed" className="pointer-events-auto w-10 h-10 flex items-center justify-center bg-card/95 backdrop-blur-xl rounded-full border border-border active:scale-90">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <span className="rounded-full border border-border bg-card/95 px-3 py-1.5 font-black text-xs uppercase tracking-[0.4em] backdrop-blur-xl">Tribo</span>
        <div className="w-10" />
      </div>
      {sharedReel && (
        <ShareModal
          isOpen
          onClose={() => setSharedReel(null)}
          postId={sharedReel.id}
          postContent={sharedReel.content}
          title="Tribo - FéConecta"
          url={`${window.location.origin}/tribo?id=${encodeURIComponent(sharedReel.id)}`}
        />
      )}
    </div>
  );
}

export default function TriboPage() {
  return (
    <Suspense fallback={<div className="h-screen w-full bg-background flex items-center justify-center"><div className="w-8 h-8 rounded-full border-2 border-whatsapp-green border-t-transparent animate-spin" /></div>}>
      <TriboContent />
    </Suspense>
  );
}
