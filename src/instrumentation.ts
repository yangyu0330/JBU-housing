export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build")
    return;
  if (process.env.JBU_DEPLOYMENT === "public") {
    const { startOperations } = await import("./server/ai/visits");
    startOperations();
  }
  const mode = process.env.JBU_ROOM_FEED;
  // A long-lived npm start server keeps the list up to date even between visits.
  // Short-lived runtimes, dev and tests can just fetch on first use.
  const continuous = (setting?: string) =>
    setting === "continuous" ||
    (!setting &&
      process.env.NODE_ENV === "production" &&
      process.env.npm_lifecycle_event === "start");
  if (continuous(mode)) {
    const { keepRoomFeedFresh } = await import("./server/room-cache");
    keepRoomFeedFresh();
  }
  if (process.env.JBU_ROUTE_FEED === "continuous") {
    const { keepRouteFeedsFresh } = await import("./server/route-cache");
    keepRouteFeedsFresh();
  }
  if (continuous(process.env.JBU_PUBLIC_FEED || mode)) {
    const { keepPublicFeedsFresh } = await import("./server/market-cache");
    keepPublicFeedsFresh();
  }
}
