// Serve document and OCR workers locally. No third-party CDN sees an upload.
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/workers", { recursive: true });
for (const [source, file] of [
  ["tesseract.js/dist/worker.min.js", "ocr.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
])
  copyFileSync("node_modules/" + source, "public/workers/" + file);
