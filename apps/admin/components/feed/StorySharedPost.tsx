import Link from "next/link";
import { ArrowUpRight, FileText } from "lucide-react";
import useSWR from "swr";
import { supabase } from "@/lib/supabase";

async function fetchSharedPost([, postId]: [string, string]) {
  const { data, error } = await supabase.from("posts")
    .select("content")
    .eq("id", postId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data;
}

export default function StorySharedPost({ postId, onOpen }: { postId: string; onOpen: () => void }) {
  const { data: post, error } = useSWR(["story-shared-post", postId], fetchSharedPost, {
    dedupingInterval: 60_000,
  });

  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center px-8">
      <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-zinc-900 p-5 text-white shadow-xl">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-5 text-whatsapp-green" aria-hidden="true" />
          Publicação compartilhada
        </div>
        {post?.content && <p className="mt-3 line-clamp-4 whitespace-pre-line break-words text-sm text-zinc-200">{post.content}</p>}
        {post ? (
          <Link
            href={`/post/${encodeURIComponent(postId)}`}
            onClick={onOpen}
            className="pointer-events-auto mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-whatsapp-green px-3 text-sm font-bold text-zinc-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Ver publicação <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        ) : (
          <p className="mt-3 text-sm text-zinc-300" role="status">
            {error || post === null ? "Publicação indisponível." : "Carregando publicação…"}
          </p>
        )}
      </div>
    </div>
  );
}
