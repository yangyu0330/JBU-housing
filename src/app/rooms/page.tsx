import { HousingApp } from "@/features/compare/housing-app";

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
  const { line, stopMeters } = await searchParams;
  return (
    <HousingApp
      startNearBus={{
        line: line === "033" || line === "85" ? line : null,
        wide: stopMeters === "1000",
      }}
    />
  );
}
