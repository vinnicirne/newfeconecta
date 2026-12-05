export const slideWidth = 1920;
export const slideHeight = 1080;
const maxDeckBytes = 25 * 1024 * 1024;
const maxSlideCount = 500;
const imageTypes = new Set(["png", "jpg", "jpeg", "webp"]);
const documentTypes = new Set(["pdf", "ppt", "pptx"]);

type SlideFrame = HTMLCanvasElement | ImageBitmap;
export type SlideDeck = {
  title: string;
  count: number;
  render: (index: number) => Promise<SlideFrame>;
  dispose: () => void;
};

const extension = (file: File) => file.name.split(".").pop()?.toLowerCase() ?? "";
export const slideFileAccept = ".pdf,.ppt,.pptx,.png,.jpg,.jpeg,.webp";

export function validateSlideFiles(files: File[]) {
  if (!files.length || files.some(file => !file.size)) return "Escolha um arquivo de apresentação.";
  if (files.length > maxSlideCount || files.reduce((size, file) => size + file.size, 0) > maxDeckBytes) {
    return "Escolha até 500 slides e arquivos que somem até 25 MB.";
  }
  if (files.every(file => imageTypes.has(extension(file)))) return null;
  if (files.length === 1 && documentTypes.has(extension(files[0]))) return null;
  return "Escolha um PDF, PPT ou PPTX, ou selecione imagens JPG, PNG ou WebP.";
}

export async function openSlideDeck(files: File[]): Promise<SlideDeck> {
  const file = files[0];
  const type = extension(file);
  if (imageTypes.has(type)) {
    return {
      title: files.length === 1 ? file.name : "Apresentação de imagens",
      count: files.length,
      render: index => createImageBitmap(files[index]),
      dispose: () => {},
    };
  }

  if (type === "pdf") {
    const [pdf, data] = await Promise.all([import("pdfjs-dist"), file.arrayBuffer()]);
    pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
    const loading = pdf.getDocument({ data, useSystemFonts: true, useWasm: false });
    try {
      const deck = await loading.promise;
      return {
        title: file.name,
        count: deck.numPages,
        async render(index) {
          const page = await deck.getPage(index + 1);
          const viewport = page.getViewport({ scale: 1 });
          const scaled = page.getViewport({ scale: Math.min(slideWidth / viewport.width, slideHeight / viewport.height) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(scaled.width);
          canvas.height = Math.ceil(scaled.height);
          try {
            await page.render({ canvas, viewport: scaled }).promise;
            return canvas;
          } finally {
            page.cleanup();
          }
        },
        dispose: () => { void loading.destroy().catch(() => {}); },
      };
    } catch (error) {
      void loading.destroy().catch(() => {});
      throw error;
    }
  }

  const { parse, slideToPng } = await import("@web-ppt/core");
  const deck = await parse(file, { zip: { maxTotalBytes: 128 * 1024 * 1024 } });
  return {
    title: file.name,
    count: deck.slides.length,
    async render(index) {
      const scale = Math.min(slideWidth / deck.width, slideHeight / deck.height);
      if (!Number.isFinite(scale) || scale <= 0) throw new Error("Dimensões inválidas.");
      return createImageBitmap(await slideToPng(deck, deck.slides[index], scale));
    },
    dispose: () => deck.dispose?.(),
  };
}

export async function drawSlide(deck: SlideDeck, index: number, context: CanvasRenderingContext2D, signal: AbortSignal) {
  const frame = await deck.render(index);
  try {
    signal.throwIfAborted();
    const scale = Math.min(slideWidth / frame.width, slideHeight / frame.height);
    const width = frame.width * scale;
    const height = frame.height * scale;
    context.fillStyle = "#000";
    context.fillRect(0, 0, slideWidth, slideHeight);
    context.drawImage(frame, (slideWidth - width) / 2, (slideHeight - height) / 2, width, height);
  } finally {
    if ("close" in frame) frame.close();
    else frame.width = frame.height = 0;
  }
}
