import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { hosted } from "./deployment";
import { sharedFeed, type SharedSource } from "./shared-feed";
import { PublicResponseError } from "./public-source";

export const retryMs = 15 * 60 * 1000;
const folder = join(process.cwd(), ".room-cache");
export type Storage<T> = {
  shared?: SharedSource<T>;
  read: () => Promise<T>;
  write: (snapshot: T) => Promise<void>;
};

// Each source owns one fixed filename. Never persist HTML, CSV, tokens or failed responses.
export function diskStorage<T>(file: string, schema: z.ZodType<T>): Storage<T> {
  const path = join(folder, file);
  return {
    shared: { name: file, schema },
    async read() {
      return schema.parse(JSON.parse(await readFile(path, "utf8")));
    },
    async write(snapshot) {
      const data = schema.parse(snapshot);
      await mkdir(folder, { recursive: true });
      const temp = join(folder, randomUUID() + ".tmp");
      try {
        await writeFile(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
        await rename(temp, path);
      } finally {
        await unlink(temp).catch(() => {});
      }
    },
  };
}

export function createFeedCache<T extends { checkedAt: string }>({
  collect,
  refresh,
  storage,
  clock = Date.now,
  interval,
  maxAge,
  retry = retryMs,
}: {
  collect: (now: number) => Promise<T>;
  refresh?: (now: number, previous: T) => Promise<T>;
  storage: Storage<T>;
  clock?: () => number;
  interval: number;
  maxAge: number;
  retry?: number;
}) {
  let current: T | undefined;
  let pending: Promise<(T & { stale: boolean }) | null> | undefined;
  let retryAt = 0;
  let loaded = false;
  async function update() {
    if (storage.shared && hosted())
      return sharedFeed(storage.shared, { collect, refresh, interval, maxAge, retry });
    const now = clock();
    if (!loaded) {
      loaded = true;
      current = await storage.read().catch(() => undefined);
    }
    if (current && !(Date.parse(current.checkedAt) <= now)) current = undefined;
    if ((!current || now - Date.parse(current.checkedAt) >= interval) && now >= retryAt) {
      try {
        const snapshot = current && refresh ? await refresh(now, current) : await collect(now);
        current = snapshot;
        retryAt = 0;
        await storage.write(snapshot).catch(() => {
          if (storage.shared)
            console.warn(
              JSON.stringify({ event: "jbu.feed.local_save_failed", source: storage.shared.name }),
            );
        });
      } catch (error) {
        retryAt = Math.max(now + retry, error instanceof PublicResponseError ? error.retryAt : 0);
      }
    }
    if (!current || now - Date.parse(current.checkedAt) >= maxAge) return null;
    return { ...current, stale: retryAt > 0 };
  }
  return () => {
    pending ??= update().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
