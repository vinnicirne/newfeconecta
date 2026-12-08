import type { useMediaUpload } from "@/hooks/useMediaUpload";

function captureVideoFrame(source: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(source);
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      clearTimeout(timeout);
      video.onloadeddata = video.onseeked = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
    const fail = () => {
      cleanup();
      reject(new Error("Falha ao capturar quadro do vídeo"));
    };
    const timeout = setTimeout(fail, 8000);

    const capture = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1200 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context || !canvas.width || !canvas.height) return fail();

      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((image) => {
          if (!image) return fail();
          cleanup();
          resolve(image);
        }, "image/jpeg", 0.82);
      } catch {
        fail();
      }
    };

    video.onloadeddata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return capture();
      video.onseeked = capture;
      video.currentTime = Math.min(1, video.duration * 0.1);
    };
    video.onerror = fail;
    video.src = url;
  });
}

export async function uploadVideoThumbnail(
  video: Blob,
  uploadMedia: ReturnType<typeof useMediaUpload>["uploadMedia"],
) {
  try {
    const image = await captureVideoFrame(video);
    return await uploadMedia(image, { bucket: "posts", folder: "thumbnails", compressImages: false });
  } catch {
    return null;
  }
}
