import { HousingApp } from "@/features/compare/housing-app";
import { isBusArea, linesFor } from "@/lib/campus-buses";
import { defaultRouteView } from "@/lib/route-offers";

export const metadata = {
  title: "033번·85번 노선 매물 · 집부대",
  description:
    "중부대학교 고양창의캠퍼스 등하교 정류장 근처에 공개된 월세와 단기 숙소를 확인하세요.",
};
export default async function Rooms({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { line, stopMeters, area } = await searchParams;
  const selected = line === "033" || line === "85" ? line : null;
  return (
    <HousingApp
      startNearBus={{
        ...defaultRouteView,
        line: selected,
        area:
          typeof area === "string" &&
          isBusArea(area) &&
          (!selected || linesFor(area).includes(selected))
            ? area
            : null,
        wide: stopMeters === "1000",
      }}
    />
  );
}
