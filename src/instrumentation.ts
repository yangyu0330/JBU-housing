export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build")
    return;
  if (process.env.JBU_DEPLOYMENT === "public") {
    const { startOperations } = await import("./server/ai/visits");
    startOperations();
  }
  const { feedMode } = await import("./server/deployment");
  if (feedMode("room") === "continuous") {
    const { keepRoomFeedFresh } = await import("./server/room-cache");
    keepRoomFeedFresh();
  }
  if (feedMode("route") === "continuous") {
    const { keepRouteFeedsFresh } = await import("./server/route-cache");
    keepRouteFeedsFresh();
  }
  if (feedMode("public") === "continuous") {
    const { keepPublicFeedsFresh } = await import("./server/market-cache");
    keepPublicFeedsFresh();
  }
}
