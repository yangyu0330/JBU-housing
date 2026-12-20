import { providerAllowed } from "@/server/deployment";
import { actorFor } from "@/server/access";
import { reply } from "@/server/route-api";

// This same-origin check never contacts either external provider.
export function GET(request: Request = new Request("http://localhost")) {
  if (!actorFor(request)) return reply({ places: false, transit: false });
  return reply({
    places: providerAllowed("places") && Boolean(process.env.KAKAO_REST_API_KEY?.trim()),
    transit: providerAllowed("transit") && Boolean(process.env.ODSAY_API_KEY?.trim()),
  });
}
