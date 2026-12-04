import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { videoLiveLabEnabled } from "@/lib/video-live-lab";
import { VideoLiveLab } from "@/components/video-live-lab/VideoLiveLab";

export const metadata = { title: "Lives de vídeo | FéConecta", robots: { index: false, follow: false } };

export default function VideoLiveLabPage({ searchParams }: { searchParams: { live?: string | string[] } }) {
  if (!videoLiveLabEnabled(headers().get("host"))) notFound();

  return <VideoLiveLab inviteId={typeof searchParams.live === "string" ? searchParams.live : undefined} />;
}
