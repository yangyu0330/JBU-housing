import { useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Button, Toggle } from "@/components/ui/button";
import { Fold } from "@/components/ui/fields";
import { place, placesRequest, type Place } from "@/lib/route-api";
import { useLookup, type Providers } from "./use-lookup";
import { useSession } from "../account";

type Props = { origin?: Place; choose: (place?: Place) => void; providers: Providers };
export function OriginPicker({ origin, choose, providers }: Props) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"keyword" | "address">("keyword");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const lookup = useLookup("places", place, providers);
  const session = useSession();
  const { places, transit } = providers.enabled;
  const coords = place.safeParse({ label: "직접 지정한 위치", lat: Number(lat), lng: Number(lng) });
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  const validCoords = decimal.test(lat.trim()) && decimal.test(lng.trim()) && coords.success;
  const params = placesRequest.safeParse({ query, kind });
  function select(value?: Place) {
    lookup.reset();
    choose(value);
    setQuery("");
    setLat("");
    setLng("");
  }
  if (!places && !transit && !origin)
    return (
      <small>
        {session.enabled && !session.expires
          ? "로그인 전에는 편도 요금과 시간을 직접 입력할 수 있어요."
          : session.expires && providers.checked
            ? "지금은 외부 조회가 꺼져 있어요. 편도 요금과 시간을 직접 입력할 수 있어요."
            : "위치를 보내지 않고 편도 요금과 시간을 직접 입력할 수 있어요."}
      </small>
    );
  return (
    <div className="origin-block substack">
      <div className="row wrap-row">
        <strong className="icon-text">
          <MapPin /> {origin?.label ?? "출발 위치 선택"}
        </strong>
        {origin && (
          <Button variant="ghost" size="sm" onClick={() => select()}>
            위치 지우기
          </Button>
        )}
      </div>
      {origin && (
        <small>
          위도 {origin.lat} · 경도 {origin.lng} · 이 탭에서만 사용
        </small>
      )}
      {places && (
        <Fold title={origin ? "다른 장소·주소 찾기" : "장소·주소 찾기"} open={!origin}>
          <div className="segmented">
            {(["keyword", "address"] as const).map((k) => (
              <Toggle
                size="sm"
                key={k}
                pressed={kind === k}
                onClick={() => {
                  lookup.reset();
                  setKind(k);
                }}
              >
                {k === "keyword" ? "장소명" : "주소"}
              </Toggle>
            ))}
          </div>
          <label className="field">
            {kind === "keyword" ? "장소명 검색어" : "주소 검색어"}
            <input
              autoComplete="off"
              maxLength={80}
              placeholder={kind === "keyword" ? "예) 삼송역" : "도로명 또는 지번 주소"}
              value={query}
              onChange={(e) => {
                lookup.reset();
                setQuery(e.currentTarget.value);
              }}
            />
          </label>
          <small>
            검색을 누르면 입력한 {kind === "keyword" ? "장소명" : "주소"}을 카카오에 보내 위치를
            찾습니다. 동·호수는 빼고 입력해 주세요.
          </small>
          {lookup.loading ? (
            <Button variant="outline" onClick={lookup.reset}>
              장소 검색 취소
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={!params.success}
              onClick={() => {
                if (params.success) void lookup.run(params.data);
              }}
            >
              <Search />
              장소 검색
            </Button>
          )}
          <div role="status" className="substack lookup-results">
            {lookup.message && <p>{lookup.message}</p>}
            {lookup.items?.map((item, i) => (
              <Button key={i} variant="outline" onClick={() => select(item)}>
                <span>
                  {item.label}
                  <small>
                    {item.lat}, {item.lng}
                  </small>
                </span>
              </Button>
            ))}
          </div>
        </Fold>
      )}
      {transit && (
        <Fold title="좌표로 지정하기" open={!places && !origin}>
          <div className="fields">
            <label className="field">
              위도
              <input
                autoComplete="off"
                inputMode="decimal"
                placeholder="−90 ~ 90"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
              />
            </label>
            <label className="field">
              경도
              <input
                autoComplete="off"
                inputMode="decimal"
                placeholder="−180 ~ 180"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
              />
            </label>
          </div>
          <Button
            disabled={!validCoords}
            variant="secondary"
            onClick={() => {
              if (validCoords) select(coords.data);
            }}
          >
            출발 위치 지정
          </Button>
        </Fold>
      )}
      {!transit && (
        <small>경로 조회가 꺼져 있어요. 선택한 위치의 교통비와 시간을 직접 입력해 주세요.</small>
      )}
      {origin && (
        <small>
          출발 위치를 바꾸면 이전 위치에서 조회한 값은 해제돼요. 직접 입력한 값은 유지됩니다.
        </small>
      )}
    </div>
  );
}
