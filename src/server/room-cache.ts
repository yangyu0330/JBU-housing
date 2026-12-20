import {
  isRecent,
  maxStaleMs,
  refreshMs,
  roomSnapshot,
  type RoomFeed,
  type RoomSnapshot,
} from "@/lib/room-posts";
import { collectBoard } from "./room-board";
import { createFeedCache, diskStorage, retryMs, type Storage } from "./feed-cache";
export { retryMs };

const disk = diskStorage("posts-v1.json", roomSnapshot);
export const saveSnapshot = disk.write;

export function createRoomCache(
  collect: (at: number) => Promise<RoomSnapshot> = collectBoard,
  storage: Storage<RoomSnapshot> = disk,
  clock = Date.now,
) {
  const load = createFeedCache({
    collect,
    storage,
    clock,
    interval: refreshMs,
    maxAge: maxStaleMs,
  });
  return async (): Promise<RoomFeed | null> => {
    const result = await load();
    if (!result) return null;
    const now = clock();
    return { ...result, posts: result.posts.filter((post) => isRecent(post.posted, now)) };
  };
}

// Instrumentation and route handlers may be bundled separately in the same Node process.
const server = globalThis as typeof globalThis & {
  jbuRoomFeed?: ReturnType<typeof createRoomCache>;
  jbuRoomTimer?: NodeJS.Timeout;
};
export const getRoomFeed = (server.jbuRoomFeed ??= createRoomCache());

export function startRoomUpdates(load: typeof getRoomFeed) {
  const tick = () => {
    void load();
  };
  const timer = setInterval(tick, retryMs);
  timer.unref();
  tick();
  return timer;
}

export function keepRoomFeedFresh() {
  server.jbuRoomTimer ??= startRoomUpdates(getRoomFeed);
}
