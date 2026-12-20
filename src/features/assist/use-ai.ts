import { useEffect, useRef, useState } from "react";
import { useSession } from "../account";
import {
  aiFlags,
  aiPreview,
  disabledAi,
  errorMessages,
  visitAnswer,
  type DraftPayload,
  type VisitRequest,
} from "@/lib/ai";
import type { z } from "zod";

type Session = { flags: typeof disabledAi; csrf: string; pending: boolean };
const empty: Session = { flags: disabledAi, csrf: "", pending: false };
export function useAvailability() {
  const { expires } = useSession();
  const [state, set] = useState<Session>({ ...empty, pending: true });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => controller.abort(), 6500);
    let alive = true;
    async function check() {
      try {
        const res = await fetch("/api/ai/capabilities", {
          cache: "no-store",
          signal,
          redirect: "error",
        });
        const csrf = res.headers.get("x-jbu-csrf");
        const flags = aiFlags.parse(await res.json());
        if (alive) set(res.ok && csrf ? { flags, csrf, pending: false } : empty);
      } catch {
        if (alive) set(empty);
      } finally {
        clearTimeout(timer);
      }
    }
    queueMicrotask(() => {
      if (alive) void check();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, expires]);
  return { ...state, refresh: () => retry((n) => n + 1) };
}
export type Access = ReturnType<typeof useAvailability>;
async function send<T extends { requestId: string }>(
  access: Access,
  kind: "visits" | "drafts",
  payload: DraftPayload | Omit<VisitRequest, "requestId">,
  schema: z.ZodType<T>,
  signal: AbortSignal,
): Promise<T> {
  if (!access.csrf) throw Error(errorMessages.NOT_CONFIGURED);
  const requestId = crypto.randomUUID();
  const res = await fetch("/api/ai/" + kind, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-JBU-CSRF": access.csrf },
    body: JSON.stringify({ ...payload, requestId }),
    cache: "no-store",
    redirect: "error",
    credentials: "same-origin",
    signal,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body?.error?.code;
    // Refresh session metadata only. Never replay a billed request or media offer.
    if (!signal.aborted && (code === "SESSION_REQUIRED" || code === "FORBIDDEN")) access.refresh();
    const message = Object.hasOwn(errorMessages, code)
      ? errorMessages[code as keyof typeof errorMessages]
      : errorMessages.UNAVAILABLE;
    throw Error(message);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success || parsed.data.requestId !== requestId)
    throw Error(errorMessages.UPSTREAM_INVALID);
  return parsed.data;
}
export function offerVisit(
  access: Access,
  payload: Omit<VisitRequest, "requestId">,
  signal: AbortSignal,
) {
  return send(access, "visits", payload, visitAnswer, signal);
}
export function useDraft(access: Access) {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );
  function cancel() {
    current.current?.abort();
    current.current = null;
    setBusy(false);
    setError("");
  }
  async function request(payload: DraftPayload) {
    cancel();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    const timer = setTimeout(() => controller.abort(), 36000);
    try {
      const res = await send(access, "drafts", payload, aiPreview, controller.signal);
      if (current.current !== controller || controller.signal.aborted) return;
      if (
        res.task !== payload.task ||
        ("focus" in payload && (!("field" in res.draft) || res.draft.field !== payload.focus))
      )
        throw Error(errorMessages.UPSTREAM_INVALID);
      return res;
    } catch (e) {
      if (current.current === controller)
        setError(
          controller.signal.aborted
            ? errorMessages.UPSTREAM_TIMEOUT
            : e instanceof Error && Object.values<string>(errorMessages).includes(e.message)
              ? e.message
              : errorMessages.UNAVAILABLE,
        );
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  return { request, busy, cancel, error };
}
