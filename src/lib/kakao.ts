// The SDK is requested only after the user chooses 지도.
type Position = object;
type Bounds = { extend: (position: Position) => void };
type MapView = {
  setBounds: (bounds: Bounds, top?: number, right?: number, bottom?: number, left?: number) => void;
  relayout: () => void;
};
type Maps = {
  load: (ready: () => void) => void;
  event?: {
    addListener: (map: MapView, name: "bounds_changed", fn: () => void) => void;
    removeListener: (map: MapView, name: "bounds_changed", fn: () => void) => void;
  };
  LatLng: new (lat: number, lng: number) => Position;
  LatLngBounds: new () => Bounds;
  Map: new (element: HTMLElement, options: { center: Position; level: number }) => MapView;
  CustomOverlay: new (options: {
    map: MapView;
    content: HTMLElement;
    position: Position;
    clickable: boolean;
  }) => { setMap: (view: MapView | null) => void };
};
declare global {
  interface Window {
    kakao?: { maps?: Maps };
  }
}

let loading: Promise<Maps> | undefined;
export const canUseMap = !!process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY;
export function loadMaps() {
  if (loading) return loading;
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY;
  if (!key) return Promise.reject(new Error("지도 미설정"));
  loading = new Promise<Maps>((resolve, reject) => {
    const script = document.createElement("script");
    function fail() {
      clearTimeout(timeout);
      script.onerror = null;
      script.onload = null;
      script.remove();
      loading = undefined;
      reject(new Error("지도 로드 실패"));
    }
    const timeout = window.setTimeout(fail, 8000);
    script.async = true;
    script.src =
      "https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey=" + encodeURIComponent(key);
    script.onerror = fail;
    script.onload = () => {
      const api = window.kakao?.maps;
      if (!api?.load) return fail();
      try {
        api.load(() => {
          if (typeof api.Map !== "function" || typeof api.CustomOverlay !== "function")
            return fail();
          clearTimeout(timeout);
          resolve(api);
        });
      } catch {
        fail();
      }
    };
    document.head.appendChild(script);
  });
  return loading;
}
