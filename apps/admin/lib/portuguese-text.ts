const decoder = new TextDecoder();

export function normalizePortugueseText(text: string): string {
  return text.replace(/[ÃÂ][\u0080-\u00bf]/g, pair =>
    decoder.decode(Uint8Array.of(pair.charCodeAt(0), pair.charCodeAt(1)))
  ).normalize("NFC");
}

export function portugueseSearchKey(text: string): string {
  return normalizePortugueseText(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}
