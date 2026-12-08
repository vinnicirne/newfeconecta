import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const maxVideoBytes = 50 * 1024 * 1024;
const rangeBytes = 1024 * 1024;

async function writeVideo(response: Response, path: string, signal: AbortSignal, maxBytes: number, offset?: number) {
  if (!response.ok || !response.body || !/^video\//i.test(response.headers.get("content-type") || "")
    || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error("Resposta de vídeo inválida");
  }

  const reader = response.body.getReader();
  let size = 0;
  const chunks = async function* () {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        size += value.byteLength;
        if (size > maxBytes) throw new Error("Vídeo excede o limite da prévia");
        yield value;
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  };
  const file = createWriteStream(path, offset === undefined ? undefined : { flags: "r+", start: offset });
  await pipeline(Readable.from(chunks(), { objectMode: false }), file, { signal });
  return size;
}

export async function readPostShareVideoFrame(url: URL): Promise<Buffer | null> {
  const executable = ffmpegPath;
  if (!executable) return null;
  const directory = await mkdtemp(join(tmpdir(), "feconecta-preview-"));
  const input = join(directory, "video");
  const signal = AbortSignal.timeout(15000);
  const fetchVideo = (range?: string) => fetch(url, {
    signal, redirect: "error", cache: "no-store", headers: range ? { Range: range } : undefined,
  });
  const extract = async () => {
    const { stdout } = await run(executable, [
      "-nostdin", "-v", "error", "-xerror",
      "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm",
      "-threads", "1", "-filter_threads", "1", "-max_pixels", "24000000", "-i", input,
      "-map", "0:V:0", "-frames:v", "1", "-vf", "scale=1200:1200:force_original_aspect_ratio=decrease",
      "-f", "image2pipe", "-c:v", "mjpeg", "pipe:1",
    ], { timeout: 5000, maxBuffer: 2 * 1024 * 1024, encoding: "buffer", windowsHide: true });
    return stdout.length ? stdout : null;
  };

  try {
    const head = await fetchVideo(`bytes=0-${rangeBytes - 1}`);
    if (head.status !== 206) {
      await writeVideo(head, input, signal, maxVideoBytes);
      return await extract();
    }

    const range = /^bytes 0-(\d+)\/(\d+)$/.exec(head.headers.get("content-range") || "");
    const headBytes = range ? Number(range[1]) + 1 : 0;
    const totalBytes = range ? Number(range[2]) : 0;
    if (!headBytes || headBytes > rangeBytes || totalBytes < headBytes || totalBytes > maxVideoBytes) {
      await head.body?.cancel();
      return null;
    }
    if (await writeVideo(head, input, signal, headBytes) !== headBytes) return null;
    if (totalBytes === headBytes) return await extract();

    // MP4 often stores its index at the end. Preserve byte offsets for the decoder.
    const tailStart = Math.max(headBytes, totalBytes - rangeBytes);
    const tail = await fetchVideo(`bytes=${tailStart}-${totalBytes - 1}`);
    if (tail.status === 206 && tail.headers.get("content-range") === `bytes ${tailStart}-${totalBytes - 1}/${totalBytes}`) {
      await truncate(input, totalBytes);
      if (await writeVideo(tail, input, signal, totalBytes - tailStart, tailStart) === totalBytes - tailStart) {
        try {
          const frame = await extract();
          if (frame) return frame;
        } catch {
          // The first frame or the index can be outside the downloaded ranges.
        }
      }
    } else {
      await tail.body?.cancel();
    }

    await writeVideo(await fetchVideo(), input, signal, maxVideoBytes);
    return await extract();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
