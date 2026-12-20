import type { Metadata } from "next";
import { HousingApp } from "@/features/compare/housing-app";
import { roomSearch, roomTitle } from "@/lib/room-address";

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { startNearby } = roomSearch(await searchParams);
  return {
    title: roomTitle(startNearby),
    description:
      "중부대학교 고양창의캠퍼스 등하교 정류장 근처에 공개된 월세와 단기 숙소를 확인하세요.",
  };
}

export default async function Rooms({ searchParams }: Props) {
  return <HousingApp {...roomSearch(await searchParams)} />;
}
