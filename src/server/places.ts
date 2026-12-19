import { z } from "zod";
import { place, placesRequest } from "@/lib/route-api";

const coord = z
  .string()
  .trim()
  .regex(/^-?\d+(?:\.\d+)?$/)
  .transform(Number);
const documents = z.object({ documents: z.array(z.unknown()) });
const location = z.object({
  x: coord,
  y: coord,
  address_name: z.string().optional(),
  place_name: z.string().optional(),
});

export function kakao(input: z.infer<typeof placesRequest>, key: string) {
  const kind = input.kind ?? "keyword";
  const url = new URL("https://dapi.kakao.com/v2/local/search/" + kind + ".json");
  url.searchParams.set("query", input.query);
  url.searchParams.set("size", "5");
  return {
    url,
    headers: { Authorization: "KakaoAK " + key },
    read(raw: unknown) {
      return documents
        .parse(raw)
        .documents.slice(0, 5)
        .map((item) => {
          const doc = location.parse(item);
          return place.parse({
            label: kind === "address" ? doc.address_name : doc.place_name,
            lat: doc.y,
            lng: doc.x,
          });
        });
    },
  };
}
