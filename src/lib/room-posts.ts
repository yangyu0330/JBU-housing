import { z } from "zod";

const board = "https://www.joongbu.ac.kr/board.es?mid=a10502040000&bid=0022";
export const goyangBoard = board + "&cg_code=C02";
export const postUrl = (id: string) => board + "&act=view&list_no=" + encodeURIComponent(id);
export const postId = z.string().regex(/^[1-9]\d{0,9}$/);
export const postDays = 90;
export const refreshMs = 6 * 60 * 60 * 1000;
export const maxStaleMs = 48 * 60 * 60 * 1000;
export const locations = [
  "중부대 정문",
  "중부대 후문",
  "대자동",
  "고양동",
  "관산동",
  "내유동",
  "벽제동",
  "삼송역",
  "원흥역",
  "화정역",
  "백석역",
  "지축역",
  "원당역",
  "행신역",
  "화정동",
  "삼송동",
  "원흥동",
  "백석동",
  "신원동",
  "지축동",
  "행신동",
  "성사동",
  "주교동",
  "토당동",
  "동산동",
  "향동동",
  "식사동",
  "장흥면",
  "고양",
] as const;
export const buildingTypes = [
  "원룸텔",
  "고시텔",
  "고시원",
  "오피스텔",
  "1.5룸",
  "투룸",
  "원룸",
  "하숙",
  "아파트",
  "자취방",
] as const;

// Only fixed labels, dates, public post IDs and unambiguous prices can cross the server boundary.
export const advertisedPrice = z.strictObject({
  depositKrw: z.int().min(0).max(1_000_000_000),
  rentKrw: z.int().positive().max(10_000_000),
  window: z.enum(["창문 있음", "창문 없음"]).optional(),
});
export const roomPost = z.strictObject({
  id: postId,
  posted: z.iso.date(),
  location: z.enum(locations),
  type: z.enum(buildingTypes),
  loft: z.boolean(),
  options: z.array(advertisedPrice).max(10),
  earlier: z.array(postId).max(30),
  termMonths: z.int().positive().max(120).optional(),
});
export const roomSnapshot = z.strictObject({
  checkedAt: z.iso.datetime(),
  partial: z.boolean(),
  posts: z.array(roomPost).max(30),
  closedIds: z.array(postId).max(30).optional(),
});
export const roomFeed = roomSnapshot.extend({ stale: z.boolean() });
export type AdvertisedPrice = z.infer<typeof advertisedPrice>;
export type RoomPost = z.infer<typeof roomPost>;
export type RoomSnapshot = z.infer<typeof roomSnapshot>;
export type RoomFeed = z.infer<typeof roomFeed>;
export type PostReference = Pick<RoomPost, "id" | "posted"> & {
  location?: RoomPost["location"];
  termMonths?: number;
  price?: AdvertisedPrice;
};

export function koreaTime(at: number) {
  return new Date(at + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ");
}
export function ageInDays(posted: string, now: number) {
  return (Date.parse(koreaTime(now).slice(0, 10)) - Date.parse(posted)) / 86400000;
}
export function isRecent(posted: string, now: number) {
  const days = ageInDays(posted, now);
  return days >= 0 && days < postDays;
}
export function postName(post: RoomPost) {
  return post.location + (post.loft ? " 복층 " : " ") + post.type;
}
// In this explicit input only, students can use the common 만 원 shorthand.
export function parsePricePair(input: string) {
  const parts = input
    .normalize("NFKC")
    .trim()
    .match(
      /^(?:월세\s*)?(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(?:만\s*원?)?\s*\/\s*(\d{1,4}(?:\.\d{1,2})?)\s*(?:만\s*원?)?$/,
    );
  if (!parts) return null;
  const result = advertisedPrice.safeParse({
    depositKrw: Number(parts[1].replaceAll(",", "")) * 10000,
    rentKrw: Math.round(Number(parts[2]) * 10000),
  });
  return result.success ? result.data : null;
}
export function sameOption(
  ref: PostReference | undefined,
  post: RoomPost,
  price?: AdvertisedPrice,
) {
  return (
    !!ref &&
    (ref.id === post.id || post.earlier.includes(ref.id)) &&
    ref.price?.depositKrw === price?.depositKrw &&
    ref.price?.rentKrw === price?.rentKrw &&
    ref.price?.window === price?.window
  );
}
export function matchingPosts(
  posts: RoomPost[],
  budget: { deposit: number | null; rent: number | null },
) {
  if (budget.deposit === null && budget.rent === null) return posts;
  return posts.flatMap((post) => {
    const options = post.options.filter(
      (p) =>
        (budget.deposit === null || p.depositKrw <= budget.deposit) &&
        (budget.rent === null || p.rentKrw <= budget.rent),
    );
    return options.length ? [{ ...post, options }] : [];
  });
}
