import { useState } from "react";
import useSWR from "swr";
import { signRoomCover } from "./roomCoverStorage";

export default function RoomCoverImage({ path, viewerId, className }: {
  path?: string | null;
  viewerId: string | null;
  className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const { data: url } = useSWR(path ? ["room-cover", path, viewerId] : null, ([, coverPath]) => signRoomCover(coverPath), {
    dedupingInterval: 60_000,
    refreshInterval: 12 * 60_000,
    errorRetryInterval: 60_000,
    errorRetryCount: 1,
  });

  if (!url || url === failedUrl) return null;

  return <img src={url} alt="" className={className} loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />;
}
