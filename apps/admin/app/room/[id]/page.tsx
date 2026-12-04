import type { Metadata } from "next";
import { readPublicRoom } from "@/lib/public-room";
import { OFFICIAL_SITE_URL } from "@/lib/seo";
import { roomShareImageSize, roomSharePreviewPath, roomShareUrl } from "@/lib/room-share";
import dynamicImport from "next/dynamic";

export const dynamic = "force-dynamic";

// Impedindo que o código do LiveKit (client-only) quebre a renderização de metadados no servidor
const WarRoomPageClient = dynamicImport(() => import("@/features/room/WarRoomPageClient"), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-[#3fff8b] border-t-transparent rounded-full animate-spin" />
    </div>
  )
});

interface Props {
  params: { id: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const room = await readPublicRoom(params.id);
  const url = roomShareUrl(params.id);
  const title = room?.name || "Sala de Guerra | FéConecta";
  const creator = room?.profile?.full_name;
  const description = creator
    ? `Participe de um momento de oração e intercessão com ${creator} no FéConecta.`
    : "Participe de um momento de oração e intercessão no FéConecta.";
  const images = room
    ? [{ url: `${OFFICIAL_SITE_URL}${roomSharePreviewPath(params.id)}`, ...roomShareImageSize, type: "image/jpeg", alt: `Capa de ${title}` }]
    : [{ url: `${OFFICIAL_SITE_URL}/icons/icon-512.png`, width: 512, height: 512, alt: "FéConecta" }];

  return {
    title,
    description,
    alternates: { canonical: url },
    ...(room ? {} : { robots: { index: false } }),
    openGraph: { title, description, images, url, siteName: "FéConecta", type: "website" },
    twitter: { card: room ? "summary_large_image" : "summary", title, description, images },
  };
}

export default function RoomPage({ params }: Props) {
  return <WarRoomPageClient roomId={params.id} />;
}
