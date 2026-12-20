import { feedMode } from "@/server/deployment";
import { getRoomFeed } from "@/server/room-cache";
import { reply } from "@/server/route-api";

export const runtime = "nodejs";

export async function GET() {
  const feed = feedMode("room") === "off" ? null : await getRoomFeed();
  return feed ? reply(feed) : reply({ error: "ROOM_BOARD_UNAVAILABLE" }, 503);
}
