import { supabase } from "@/lib/supabase";

export interface RankedTrack {
  id: string;
  provider: string;
  providerTrackId: string;
  title: string;
  artist: string;
  cover: string | null;
  duration?: number | null;
  playCount: number;
  listenerCount: number;
}

export async function fetchRankedTrackPage(limit: number, offset = 0) {
  const { data, error } = await supabase.rpc("femusic_playback_rank", { p_limit: limit, p_offset: offset });
  if (error) throw error;
  return data as { total: number; tracks: RankedTrack[] };
}

export async function fetchTopRankedTracks(limit = 10) {
  return (await fetchRankedTrackPage(limit)).tracks;
}
