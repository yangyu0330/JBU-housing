import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

// Never load a user's image, worker or language model from a third-party CDN.
const output = "public/ocr";
await mkdir(output, { recursive: true });
const core = "node_modules/tesseract.js-core";
for (const filename of await readdir(core)) {
  if (filename.endsWith(".wasm.js")) await copyFile(join(core, filename), join(output, filename));
}
for (const [from, to] of [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz", "kor.traineddata.gz"],
  ["tesseract.js/LICENSE.md", "tesseract-license.txt"],
  ["tesseract.js-core/LICENSE", "core-license.txt"],
])
  await copyFile(join("node_modules", from), join(output, to));
