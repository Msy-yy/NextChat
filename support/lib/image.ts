// Adapted from NextChat app/utils/chat.ts. Re-encode to discard EXIF metadata before use.
export async function compressImage(file: Blob): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1024 ** 2)
    throw Error("Use one JPEG, PNG or WebP up to 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 48000000)
      throw Error("Image is too large. Try a smaller screenshot.");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image preview unavailable.");
    let scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    for (let i = 0; i < 6; i++) {
      canvas.width = Math.max(1, bitmap.width * scale);
      canvas.height = Math.max(1, bitmap.height * scale);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.9 - i * 0.06);
      if (url.length < 3400000) return url;
      scale *= 0.85;
    }
    throw Error("Try a smaller screenshot.");
  } finally {
    bitmap.close();
  }
}

export async function readScreenshot(url: string) {
  const { createWorker, OEM } = await import("tesseract.js");
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: "/workers/ocr.js",
    workerBlobURL: false,
    corePath: "/workers/core.js",
    langPath: "/workers",
  });
  try {
    const { data } = await worker.recognize(url);
    return data.confidence >= 45 ? data.text.trim().replace(/\s+/g, " ").slice(0, 400) : "";
  } finally {
    await worker.terminate();
  }
}
