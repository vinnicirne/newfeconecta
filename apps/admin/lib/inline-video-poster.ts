// Android WebView supplies its own play artwork when a video has no poster.
const blankVideoPoster = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC";

export function inlineVideoPoster(...covers: (string | null | undefined)[]) {
  for (const cover of covers) {
    const url = typeof cover === "string" ? cover.trim() : "";
    if (url && /^(?:https?:\/\/|\/|blob:|data:image\/)/i.test(url)) return url;
  }
  return blankVideoPoster;
}
