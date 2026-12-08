import { Metadata } from "next";
import { notFound } from "next/navigation";
import PostPageClient from "./PostPageClient";
import { readPostAuthor, readPublicPost } from "@/lib/public-post";
import { postShareDescription, postShareImageSize, postShareStorageVideo, postShareUrl } from "@/lib/post-share";
import { activityUuid } from "@/lib/notification-activity";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface Props {
  params: Promise<{ id: string }>;
  searchParams?: { activity?: string; comment?: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await readPublicPost(id);
  if (!post) return {
    title: "Publicação não encontrada | FéConecta",
    robots: { index: false, follow: true },
  };

  const profile = await readPostAuthor(post.author_id || post.user_id);
  const authorName = profile?.full_name || "FéConecta";
  const title = profile?.username ? `Publicação de ${authorName} (@${profile.username})` : `Publicação de ${authorName}`;
  const description = postShareDescription(post.content) || "Veja esta publicação no FéConecta, a rede social da fé.";
  const url = postShareUrl(id);
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const storageOrigin = storage && URL.canParse(storage) ? new URL(storage).origin : "";
  const previewVersion = postShareStorageVideo(post, storageOrigin) ? 3 : 2;
  const image = `${url}/preview.jpg?v=${previewVersion}`;
  const imageAlt = `Prévia da publicação de ${authorName}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "FéConecta",
      images: [{ url: image, ...postShareImageSize, type: "image/jpeg", alt: imageAlt }],
      url,
      type: "article",
    },
    alternates: { canonical: url },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
    twitter: { card: "summary_large_image", title, description, images: [{ url: image, alt: imageAlt }] },
  };
}

export default async function PostPage({ params, searchParams }: Props) {
  const { id } = await params;
  const post = await readPublicPost(id);
  if (!post) notFound();

  const authorId = post.author_id || post.user_id;
  const profile = await readPostAuthor(authorId);

  const initialPost = {
    ...post,
    author_name: profile?.full_name || 'FéConecta',
    author_username: profile?.username || 'feconecta',
    author_id: authorId,
    author_avatar: profile?.avatar_url,
    created_date: post.created_at,
    display_date: post.created_at,
    likes: post.likes || [],
    likes_count: post.likes_count || (post.likes ? post.likes.length : 0),
    is_verified: profile?.is_verified,
    verification_label: profile?.verification_label,
  };

  const comment = searchParams?.comment;
  const activeCommentId = typeof comment === 'string' && activityUuid.test(comment) ? comment : undefined;
  return <PostPageClient postId={id} initialPost={initialPost} openComments={searchParams?.activity === 'comments'} activeCommentId={activeCommentId} />;
}
