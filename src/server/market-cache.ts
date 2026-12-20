import { verifiedMarket, noticesSnapshot } from "@/lib/housing-market";
import { createFeedCache, diskStorage, retryMs } from "./feed-cache";
import { collectNotices } from "./lh";
import { collectMarket } from "./molit";

const hour = 3600000;
function sources() {
  return {
    market: createFeedCache({
      collect: collectMarket,
      storage: diskStorage("market-v1.json", verifiedMarket),
      interval: 24 * hour,
      maxAge: 72 * hour,
      retry: 6 * hour,
    }),
    notices: createFeedCache({
      collect: collectNotices,
      storage: diskStorage("notices-v1.json", noticesSnapshot),
      interval: 6 * hour,
      maxAge: 48 * hour,
      retry: hour,
    }),
  };
}

const server = globalThis as typeof globalThis & {
  jbuPublicSources?: ReturnType<typeof sources>;
  jbuPublicTimer?: NodeJS.Timeout;
};
export const publicSources = (server.jbuPublicSources ??= sources());
export const publicFeedsEnabled = () =>
  (process.env.JBU_PUBLIC_FEED || process.env.JBU_ROOM_FEED) !== "off";
export function keepPublicFeedsFresh() {
  if (server.jbuPublicTimer) return;
  const tick = () => {
    void Promise.allSettled([publicSources.market(), publicSources.notices()]);
  };
  server.jbuPublicTimer = setInterval(tick, retryMs);
  server.jbuPublicTimer.unref();
  tick();
}
