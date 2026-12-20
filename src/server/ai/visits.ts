import { channel } from "node:diagnostics_channel";
import { requestDigest, usageFault } from "../usage";
import { usagePool } from "../usage-db";
import { hosted, accessIssues } from "../deployment";
import { monitor, type VisitOwner } from "./live-control";
import {
  confirmVisit,
  bringForward,
  rememberVisit,
  recoveryWorker,
  type Recovery,
} from "./live-guard";

type Registry = typeof globalThis & {
  __jbuVisits?: Map<string, ReturnType<typeof monitor>>;
  __jbuLiveRecovery?: ReturnType<typeof setInterval>;
  __jbuCleanup?: ReturnType<typeof setInterval>;
};
const state = globalThis as Registry;
function active() {
  return (state.__jbuVisits ??= new Map<string, ReturnType<typeof monitor>>());
}
function slot(subject: string, id: string) {
  return subject + "." + id;
}

export async function stopVisit(owner: VisitOwner, requestId: string) {
  const id = requestDigest(requestId);
  const control = active().get(slot(owner.subject, id));
  control?.stop();
  if (owner.shared) await bringForward(owner.subject, id, !!control);
}
function startGuard(
  record: Recovery,
  owner: VisitOwner,
  key: string,
  deadline: number,
  signal?: AbortSignal,
  stopOnly = false,
) {
  const tag = slot(owner.subject, record.request_id);
  const existing = active().get(tag);
  if (existing) {
    if (stopOnly) existing.stop();
    return existing;
  }
  const control = monitor({
    providerId: record.provider_id,
    key,
    deadline,
    signal,
    stopOnly,
    onFinish: (confirmed, seconds) => {
      active().delete(tag);
      channel("jbu.live.finish").publish({ confirmed, seconds, recovery: stopOnly });
      if (confirmed) {
        if (owner.shared) void confirmVisit(record).catch(usageFault);
        console.info(JSON.stringify({ event: "jbu.live.closed", seconds, recovery: stopOnly }));
      } else {
        console.error(
          JSON.stringify({ event: "jbu.live.close_unconfirmed", seconds, recovery: stopOnly }),
        );
      }
    },
  });
  active().set(tag, control);
  return control;
}
export async function guardVisit(
  owner: VisitOwner,
  requestId: string,
  providerId: string,
  key: string,
  deadline: number,
  signal: AbortSignal,
) {
  const record = {
    subject: owner.subject,
    request_id: requestDigest(requestId),
    provider_id: providerId,
  };
  if (owner.shared) {
    try {
      await rememberVisit(record, deadline - Date.now());
    } catch {
      usageFault();
      startGuard(record, { ...owner, shared: false }, key, Date.now(), undefined, true);
      return false;
    }
  }
  const control = startGuard(record, owner, key, deadline, signal);
  const ok = await control.attached;
  if (!ok || signal.aborted) {
    await stopVisit(owner, requestId).catch(usageFault);
    return false;
  }
  return true;
}

export function startOperations() {
  if (!hosted() || accessIssues().length) return;
  if (!state.__jbuCleanup) {
    const prune = () =>
      void usagePool()
        .query(
          "DELETE FROM jbu_ops.reservation WHERE created_at<=statement_timestamp()-interval '1 day'",
        )
        .catch(usageFault);
    prune();
    state.__jbuCleanup = setInterval(prune, 3600000);
    state.__jbuCleanup.unref();
  }
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || state.__jbuLiveRecovery) return;
  // Keep draining obligations from the previous version even after new
  // visits are disabled. A stopped process cannot clear a durable deadline.
  state.__jbuLiveRecovery = recoveryWorker((record) => {
    startGuard(record, { subject: record.subject, shared: true }, key, Date.now(), undefined, true);
  });
}
