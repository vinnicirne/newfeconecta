import { useState } from "react";
import { Music } from "lucide-react";
import type { MusicTrack } from "../../domain/entities/MusicTrack";

export default function TrackCover({ track }: { track: MusicTrack }) {
  const [failedCover, setFailedCover] = useState<string>();
  const [failedFallback, setFailedFallback] = useState<string>();
  const providerId = track.providerTrackId || track.id;
  const fallback = track.provider === "youtube" && /^[\w-]{11}$/.test(providerId)
    ? `https://i.ytimg.com/vi/${providerId}/hqdefault.jpg`
    : undefined;
  const cover = track.cover && failedCover !== track.cover ? track.cover : fallback;
  if (!cover || cover === failedFallback) return <Music className="w-8 h-8 text-gray-400" aria-hidden="true" />;
  return (
    <img src={cover} alt={track.title} loading="lazy" decoding="async"
      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
      onError={() => cover === fallback ? setFailedFallback(cover) : setFailedCover(cover)}
    />
  );
}
