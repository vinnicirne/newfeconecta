const maxImageBytes = 8 * 1024 * 1024;
export const maxShareImagePixels = 24_000_000;

export async function downloadShareImage(url: URL) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(3000), redirect: "error", cache: "no-store",
  });
  if (!response.ok || !response.body || !/^image\/(?:jpeg|png|webp|avif|gif|bmp|tiff)(?:;|$)/i.test(response.headers.get("content-type") || "")
    || Number(response.headers.get("content-length")) > maxImageBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > maxImageBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}
