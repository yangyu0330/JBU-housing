// Loaded on the first file selection. The image stays in browser memory.
export async function readScreenshot(
  file: File,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > 8 * 1024 * 1024
  )
    throw new Error("8MB 이하의 PNG, JPG, WebP 캡처를 선택해 주세요.");
  const image = new Image();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h || w * h > 20000000 || Math.max(w, h) > 10000)
      throw new Error("가격과 동네가 보이는 부분만 잘라서 다시 시도해 주세요.");
    signal.throwIfAborted();
    const scale = Math.min(2, 1900 / w, 3200 / h, Math.sqrt(4500000 / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이 브라우저에서는 글자를 읽을 수 없어요.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { createWorker, PSM, OEM } = await import("tesseract.js");
    signal.throwIfAborted();
    const root = location.origin + "/ocr";
    const starting = createWorker("kor", OEM.LSTM_ONLY, {
      workerPath: root + "/worker.min.js",
      corePath: root,
      langPath: root,
      workerBlobURL: false,
      cacheMethod: "none",
      logger: ({ status, progress: fraction }) => {
        if (!signal.aborted && status === "recognizing text")
          progress("글자를 읽고 있어요 · " + Math.round(fraction * 100) + "%");
      },
      errorHandler: () => {},
    });
    // terminate() alone can leave a recognition job pending. Race initialization,
    // configuration and recognition, then dispose even a late-starting worker.
    let end!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      end = () => reject(signal.reason);
    });
    signal.addEventListener("abort", end, { once: true });
    try {
      signal.throwIfAborted();
      const worker = await Promise.race([starting, aborted]);
      await Promise.race([
        worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }),
        aborted,
      ]);
      const { data } = await Promise.race([worker.recognize(canvas), aborted]);
      return data.text.trim().slice(0, 12000);
    } finally {
      signal.removeEventListener("abort", end);
      void starting.then((worker) => worker.terminate()).catch(() => {});
    }
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}
