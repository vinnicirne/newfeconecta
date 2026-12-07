"use client";

import React, { useState, useEffect, useMemo } from "react";
import PostCardHeader from "./PostCardHeader";
import { PostCardMediaContext, PostCardActionContext, PostCardContentContext } from "./PostCardContext";
import PostCardMedia from "./PostCardMedia";
import PostCardText from "./PostCardText";
import PostCardActions from "./PostCardActions";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePostActions } from "@/hooks/feed/usePostActions";
import { usePostMedia } from "@/hooks/feed/usePostMedia";
import { isJustLink, renderContent } from "@/utils/feed-formatter";
import { getPostMediaInfo, isLegacyMediaCheck } from "@/utils/post-media";
import { Flame } from "lucide-react";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";

const PostCard = React.memo(function PostCard({
  post,
  currentUser,
  onDeleted,
  onUpdated,
  isPriority = false,
  videoPlayer,
  openComments = false,
  activeCommentId,
}: any) {
  const [mounted, setMounted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showComments, setShowComments] = useState(openComments);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const router = useRouter();

  const { mediaUrl, postType, isAudio, isVideo, isCarousel, isShortText, isMediaPost, isVerseRepost, isDFCH, isDevotional } = useMemo(() => getPostMediaInfo(post), [post]);

  const isLegacyMedia = useMemo(() => isLegacyMediaCheck(mediaUrl, postType), [mediaUrl, postType]);

  const shouldSkipMedia = mediaError || isLegacyMedia;

  const linkOnly = isJustLink(post.content);
  const activeBackground = linkOnly ? null : post.background;
  const captionText = post.content?.trim();
  const audioTitle = post.metadata?.title;
  const hasSeparateAudioTitle = typeof audioTitle === "string" && audioTitle.trim() !== captionText;
  const usesCaption =
    (isMediaPost || isCarousel) &&
    (!isAudio || hasSeparateAudioTitle) &&
    !isDFCH && !isDevotional && !activeBackground && postType !== "journey";
  const showsLinkPreview = !isVideo && !isAudio && (!mediaUrl || shouldSkipMedia);
  const captionAuthor = post.author_name || post.author_username;

  // Custom Hooks Atômicos
  const actions = usePostActions(post, currentUser, onUpdated, onDeleted);
  const media = usePostMedia(post, isVideo, onUpdated);

  const mediaContextValue = useMemo(() => ({
    post, isVideo, isAudio, isCarousel, mediaError, mediaUrl, shouldSkipMedia, postType, setLightboxUrl,
    handleDoubleClickLike: actions.handleDoubleClickLike, retryCount, setRetryCount, 
    isPriority, setMediaError, showLikeAnim: actions.showLikeAnim, 
    videoRef: media.videoRef, isMuted: media.isMuted, handlePlayMedia: media.handlePlayMedia,
    setIsMuted: media.setIsMuted, audioRef: media.audioRef, isPlaying: media.isPlaying, 
    toggleAudio: media.toggleAudio, audioProgress: media.audioProgress, mounted, 
    fmtTime: media.fmtTime, setAudioProgress: media.setAudioProgress,
    setIsPlaying: media.setIsPlaying, router
  }), [post, isVideo, isAudio, isCarousel, mediaError, mediaUrl, shouldSkipMedia, postType, setLightboxUrl, actions.handleDoubleClickLike, retryCount, setRetryCount, isPriority, setMediaError, actions.showLikeAnim, media.videoRef, media.isMuted, media.handlePlayMedia, media.setIsMuted, media.audioRef, media.isPlaying, media.toggleAudio, media.audioProgress, mounted, media.fmtTime, media.setAudioProgress, media.setIsPlaying, router]);

  const contentContextValue = useMemo(() => ({
    post, activeBackground, isVerseRepost, isMediaPost, isDFCH, isDevotional, isShortText, isExpanded, setIsExpanded,
    renderContent: (content: string) => renderContent(content, isVerseRepost, isExpanded, setIsExpanded, activeBackground)
  }), [post, activeBackground, isVerseRepost, isMediaPost, isDFCH, isDevotional, isShortText, isExpanded, setIsExpanded]);

  const actionContextValue = useMemo(() => ({
    post, currentUser, isLiked: actions.isLiked, toggleLike: actions.toggleLike, openLikesModal: actions.openLikesModal, 
    likes: actions.likes, showComments, setShowComments, activeCommentId,
    commentCount: actions.commentCount, toggleRepost: actions.toggleRepost,
    isReposted: actions.isReposted, repostsCount: actions.repostsCount, handleShare: actions.handleShare, 
    viewsCount: media.viewsCount, toggleSave: actions.toggleSave, isSaved: actions.isSaved, 
    setCommentCount: actions.setCommentCount, lightboxUrl, 
    showLikesModal: actions.showLikesModal, setShowLikesModal: actions.setShowLikesModal, 
    isFetchingLikers: actions.isFetchingLikers, postLikers: actions.postLikers, 
    isShareModalOpen: actions.isShareModalOpen, setIsShareModalOpen: actions.setIsShareModalOpen, mounted
  }), [post, currentUser, actions.isLiked, actions.toggleLike, actions.openLikesModal, actions.likes, showComments, setShowComments, activeCommentId, actions.commentCount, actions.toggleRepost, actions.isReposted, actions.repostsCount, actions.handleShare, media.viewsCount, actions.toggleSave, actions.isSaved, actions.setCommentCount, lightboxUrl, actions.showLikesModal, actions.setShowLikesModal, actions.isFetchingLikers, actions.postLikers, actions.isShareModalOpen, actions.setIsShareModalOpen, mounted]);


  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(!!lightboxUrl);

  return (
    <div
      id={`post-${post.id}`}
      className={cn(
        "bg-white dark:bg-whatsapp-dark transition-all duration-300 relative w-full border-b border-gray-100 dark:border-white/5 mb-2",
        post.is_optimistic && "opacity-60 pointer-events-none grayscale-[0.3]"
      )}
    >
      <PostCardHeader 
        post={post}
        mounted={mounted}
        isAuthor={actions.isAuthor}
        isOwner={actions.isOwner}
        isFollowing={actions.isFollowing}
        toggleFollow={actions.toggleFollow}
        handleShare={actions.handleShare}
        handleDelete={actions.handleDelete}
        handleReport={actions.handleReport}
        isEditing={actions.isEditing}
        setIsEditing={actions.setIsEditing}
        editContent={actions.editContent}
        setEditContent={actions.setEditContent}
        handleSaveEdit={actions.handleSaveEdit}
        isSavingEdit={actions.isSavingEdit}
      />

      {!actions.isEditing && (
        <PostCardMediaContext.Provider value={mediaContextValue}>
          <PostCardContentContext.Provider value={contentContextValue}>
            <PostCardActionContext.Provider value={actionContextValue}>
              {isVideo && videoPlayer ? videoPlayer : <PostCardMedia />}
              {!isAudio && !usesCaption && <PostCardText />}
              
              {postType === "journey" && mediaUrl && (
                <div className="px-4 pb-4">
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push(`/santuario/${mediaUrl}`);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-amber-500/10 text-amber-600 dark:text-amber-500 font-bold rounded-xl border border-amber-500/20 hover:bg-amber-500/20 transition-colors"
                  >
                    <Flame className="w-5 h-5 fill-amber-500/20" /> Iniciar Jornada Devocional
                  </button>
                </div>
              )}

              <PostCardActions
                caption={usesCaption && captionText && !(linkOnly && showsLinkPreview) ? (
                  <div className="whitespace-pre-wrap break-words px-4 pb-3 text-sm leading-snug text-foreground">
                    {captionAuthor && (
                      <>
                        {post.author_username ? (
                          <Link
                            href={`/profile/${encodeURIComponent(post.author_username)}`}
                            className="font-semibold hover:underline"
                          >
                            {captionAuthor}
                          </Link>
                        ) : (
                          <span className="font-semibold">{captionAuthor}</span>
                        )}
                        {" "}
                      </>
                    )}
                    {renderContent(captionText, false, isExpanded, setIsExpanded, null, showsLinkPreview)}
                  </div>
                ) : null}
              />
            </PostCardActionContext.Provider>
          </PostCardContentContext.Provider>
        </PostCardMediaContext.Provider>
      )}
    </div>
  );
});

export default PostCard;

