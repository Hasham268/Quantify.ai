import path from "node:path";
import url from "node:url";
import { createCanvas } from "@napi-rs/canvas";

const RENDER_SCALE = 2.0;

function pdfjsAssetDir(sub: string): string {
  const pkgDir = path.dirname(require.resolve("pdfjs-dist/package.json"));
  return url.pathToFileURL(path.join(pkgDir, sub) + path.sep).href;
}

export async function renderPdfPageToPng(buffer: Buffer, pageNumber: number): Promise<Buffer> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    standardFontDataUrl: pdfjsAssetDir("standard_fonts"),
    cMapUrl: pdfjsAssetDir("cmaps"),
    cMapPacked: true,
  });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(Math.max(1, Math.min(pageNumber, doc.numPages)));
    const viewport = page.getViewport({ scale: RENDER_SCALE });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    await page.render({
      // @napi-rs/canvas's 2D context is API-compatible with the browser Canvas2D context pdf.js expects.
      canvasContext: context as unknown as CanvasRenderingContext2D,
      viewport,
    }).promise;
    return canvas.toBuffer("image/png");
  } finally {
    await doc.destroy();
  }
}
