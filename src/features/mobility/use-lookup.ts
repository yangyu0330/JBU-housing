import { useEffect, useRef, useState } from "react";
import { useSession } from "../account";
import { z } from "zod";
import { capabilities, type Capabilities, type ErrorCode, errorCodes } from "@/lib/route-api";

const unavailable: Capabilities = { places: false, transit: false };
export function useCapabilities() {
  const { expires } = useSession();
  const [result, setResult] = useState<{ expires: number; enabled: Capabilities }>();
  const current = result?.expires === expires ? result.enabled : undefined;
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/capabilities", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((value) => {
        const checked = capabilities.safeParse(value);
        if (!controller.signal.aborted && checked.success)
          setResult({ expires, enabled: checked.data });
      })
      .catch(() => {
        /* Manual inputs are always available. */
      });
    return () => controller.abort();
  }, [expires]);
  return {
    enabled: current ?? unavailable,
    checked: !!current,
    disable: (name: keyof Capabilities) =>
      setResult((last) =>
        last?.expires === expires ? { ...last, enabled: { ...last.enabled, [name]: false } } : last,
      ),
  };
}
export type Providers = ReturnType<typeof useCapabilities>;
const messages: Record<ErrorCode, string> = {
  INVALID_INPUT: "검색어와 위치 형식을 확인해 주세요.",
  FORBIDDEN: "이 주소에서는 외부 조회를 사용할 수 없어요. 직접 입력해 주세요.",
  REQUEST_TIMEOUT: "요청 시간이 초과됐어요. 입력값을 유지했으니 다시 시도해 주세요.",
  TOO_LARGE: "보내는 정보가 너무 커요. 검색어와 위치를 확인해 주세요.",
  UNSUPPORTED_ROUTE:
    "이 구간은 도시 내 길찾기로 조회할 수 없어요. 요금과 시간을 직접 입력해 주세요.",
  RATE_LIMITED: "조회 한도에 도달했어요. 잠시 후 직접 다시 시도하거나 수동으로 입력해 주세요.",
  UPSTREAM_INVALID: "응답을 확인할 수 없어요. 기존 값을 유지했어요.",
  NOT_CONFIGURED: "지금은 직접 입력만 가능해요.",
  UPSTREAM_TIMEOUT: "조회 시간이 초과됐어요. 입력값을 유지했으니 다시 시도할 수 있어요.",
};
type Lookup<T> = { loading?: boolean; message?: string; items?: T[] };

export function useLookup<T>(name: keyof Capabilities, schema: z.ZodType<T>, providers: Providers) {
  const active = useRef<AbortController | null>(null);
  const [state, setState] = useState<Lookup<T>>({});
  useEffect(() => () => active.current?.abort(), []);

  function reset() {
    active.current?.abort();
    active.current = null;
    setState({});
  }
  async function run(body: unknown) {
    active.current?.abort();
    const controller = (active.current = new AbortController());
    const timer = setTimeout(() => {
      controller.abort();
      if (active.current === controller) setState({ message: messages.UPSTREAM_TIMEOUT });
    }, 6500);
    controller.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    setState({ loading: true });
    try {
      const response = await fetch("/api/" + name, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: controller.signal,
      });
      const data: unknown = await response.json();
      if (controller.signal.aborted || active.current !== controller) return;
      if (!response.ok) {
        const error = z
          .object({ error: z.object({ code: z.enum(Object.keys(errorCodes) as ErrorCode[]) }) })
          .safeParse(data);
        const code = error.success ? error.data.error.code : "UPSTREAM_INVALID";
        if (code === "NOT_CONFIGURED" || code === "FORBIDDEN") providers.disable(name);
        setState({ message: messages[code] });
        return;
      }
      const { items } = z.object({ items: z.array(schema) }).parse(data);
      setState(
        items.length
          ? { items }
          : {
              message:
                name === "places"
                  ? "일치하는 장소가 없어요. 다른 검색어를 써 보세요."
                  : "이 방향의 경로를 찾지 못했어요. 직접 입력할 수 있어요.",
            },
      );
    } catch {
      if (!controller.signal.aborted && active.current === controller)
        setState({ message: messages.UPSTREAM_INVALID });
    } finally {
      clearTimeout(timer);
    }
  }
  return { ...state, run, reset };
}
