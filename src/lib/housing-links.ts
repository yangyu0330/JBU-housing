import { campusRoute, type BusPick } from "./campus-buses";
import { districtSlug, type District } from "./housing-market";

// These are links for the student to open, not HTTP targets for the server.
export function housingLinks(area: District, bus?: BusPick) {
  const stop = bus ? campusRoute(bus, "to").start : null;
  return {
    stop,
    naver: stop
      ? "https://new.land.naver.com/rooms?ms=" + stop.lat + "," + stop.lng + ",16&b=B2"
      : "https://land.naver.com/",
    daangn:
      "https://realty.daangn.com/map/경기도/" +
      districtSlug(area).replace(" ", "%20") +
      "/" +
      area +
      "/원룸/월세",
  };
}
