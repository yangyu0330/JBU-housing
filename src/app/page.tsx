import { HousingApp } from "@/features/compare/housing-app";

import { connection } from "next/server";

export default async function Page() {
  await connection();
  return <HousingApp />;
}
