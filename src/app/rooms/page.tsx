import { HousingApp } from "@/features/compare/housing-app";
import { roomSearch, routeTitle } from "@/lib/room-address";

export const metadata = {
  title: routeTitle,
  description:
    "중부대학교 고양창의캠퍼스 등하교 정류장 근처에 공개된 월세와 단기 숙소를 확인하세요.",
};
export default async function Rooms({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return <HousingApp {...roomSearch(await searchParams)} />;
}
