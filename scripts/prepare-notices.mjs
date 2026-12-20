import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Build from the lockfile plus the packages installed for this platform.
// No network or package scripts are needed. Include bundled browser code and
// the font, OCR worker and language data alongside direct dependencies.
const read = (name) => readFileSync(name, "utf8").replaceAll("\r\n", "\n").trim();
const lock = JSON.parse(read("package-lock.json"));
const entries = [];
const recognized = /^(?:licen[cs]es?|notice|copyright|copying)(?:$|[._-])/i;
function missing(name, path, manifest) {
  if (name === "pretendard") return read(join(path, "dist/LICENSE.txt"));
  if (name === "client-only") return read("node_modules/react/LICENSE");
  if (name === "pg-types" || name === "pgpass") {
    const license = read(join(path, "README.md"))
      .split(/^## license\s*$/im)
      .at(-1)
      .trim();
    if (license.includes("Permission is hereby granted")) return license;
  }
  if (name === "boolbase")
    return (
      "https://github.com/fb55/boolbase/blob/master/LICENSE\n" +
      read("third-party/boolbase/LICENSE")
    );
  if (name === "tr46")
    return (
      "https://github.com/jsdom/tr46/blob/main/LICENSE.md\n" + read("third-party/tr46/LICENSE.md")
    );
  if (name === "@tesseract.js-data/kor") {
    const grant = read("node_modules/react/LICENSE").split("Permission is hereby granted")[1];
    if (!grant || manifest.license !== "MIT") throw new Error("Check OCR data packaging");
    const apache = read("node_modules/tesseract.js/LICENSE.md");
    return [
      "npm package · MIT",
      "Author · " + manifest.author,
      "Permission is hereby granted" + grant,
      "Korean trained data · https://github.com/naptha/tessdata/blob/gh-pages/LICENSE",
      apache,
    ].join("\n\n");
  }
  throw new Error("Check the missing license text for " + name);
}
for (const [path, item] of Object.entries(lock.packages).sort(([a], [b]) =>
  a.localeCompare(b, "en"),
)) {
  if (!path || (item.dev && path !== "node_modules/tailwindcss")) continue;
  if (!existsSync(path) && item.optional) continue;
  const manifest = JSON.parse(read(join(path, "package.json")));
  const { name, version } = manifest;
  if (version !== item.version) throw new Error("Run npm ci before generating notices for " + name);
  const files = readdirSync(path, { withFileTypes: true })
    .filter((f) => f.isFile() && recognized.test(f.name))
    .map((f) => f.name)
    .sort();
  // libvips ships a separate binary on macOS and Linux. Its licensing
  // table is in README.md. On Windows it ships with the native sharp addon.
  const notices = files.map((file) => read(join(path, file)));
  if (name.startsWith("@img/sharp-") && String(manifest.license).includes("LGPL")) {
    const table = read(join(path, "README.md"));
    if (!table.includes("libvips") || !table.includes("LGPLv3"))
      throw new Error("Check the libvips distribution notice for " + name);
    notices.push(
      table,
      "https://github.com/lovell/sharp-libvips",
      read("third-party/libvips/LGPL-3.txt"),
      read("third-party/libvips/GPL-3.txt"),
    );
  }
  const text = notices.length ? notices.join("\n\n") : missing(name, path, manifest);
  if (!text) throw new Error("Empty license for " + name);
  entries.push([name + "@" + version + " · " + String(item.license ?? manifest.license), text]);
}
for (const root of ["node_modules/next/dist/compiled", "node_modules/tesseract.js/dist"]) {
  const bundled = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /(^|[.\\/])(?:LICEN[CS]E|COPYING|NOTICE)(?:\.(txt|md))?$/i.test(file))
    .sort();
  for (const file of bundled) {
    const text = read(join(root, file));
    if (text)
      entries.push([root.slice("node_modules/".length) + "/" + file.replaceAll("\\", "/"), text]);
  }
}
const divider = "=".repeat(72);
const title = "집부대 오픈소스 소프트웨어 고지 · Third-party notices";
const body = entries.map(([name, text]) => [divider, name, divider, text].join("\n")).join("\n\n");
const output = [title, entries.map(([name]) => name).join("\n"), body].join("\n\n") + "\n";
for (const required of [
  "react@",
  "react-dom@",
  "lucide-react@",
  "Copyright (c) Meta Platforms",
  "Lucide Icons and Contributors",
  "SIL Open Font License",
  "@tesseract.js-data/kor@",
  "Permission is hereby granted",
  "Permission to use, copy",
]) {
  if (!output.includes(required)) throw new Error("Build notice is incomplete: " + required);
}
writeFileSync("public/third-party-notices.txt", output);
console.log("Generated notices", entries.length);
