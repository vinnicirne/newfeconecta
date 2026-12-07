import type { MusicTrack } from "./entities/MusicTrack";

const normalize = (value: string | null | undefined) => (value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim();

const worshipTerms = /\b(gospel|louvor(?:es)?|adoracao|hinos?|harpa crista|worship|gabriela rocha|casa worship|isadora pompeo|theo rubia|fernandinho|julliany souza|midian lima|get worship)\b/;
const normalizeTitle = (title: string) => normalize(title)
  .replace(/\s*[([](?:ao vivo|video oficial|oficial|official|live)[^\])]*[\])]/g, "")
  .replace(/\s*[-–|]\s*(?:ao vivo|video oficial|oficial|official|live)$/, "")
  .trim();

export function curateWorshipTracks(tracks: MusicTrack[], previous: MusicTrack[] = []) {
  const seenIds = new Set(previous.map(track => track.providerTrackId || track.id));
  const seenTitles = new Set(previous.map(track => normalizeTitle(track.title)));
  return tracks.filter(track => {
    const id = track.providerTrackId || track.id;
    const title = normalizeTitle(track.title);
    if (!id || !title || seenIds.has(id) || seenTitles.has(title)) return false;
    if (!worshipTerms.test(`${title} ${normalize(track.artist)}`)) return false;
    seenIds.add(id);
    seenTitles.add(title);
    return true;
  });
}
