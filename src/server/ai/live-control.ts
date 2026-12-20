import { WebSocket } from "undici";

// The absolute deadline belongs to the visit, never to a particular WebSocket.
// Losing the control channel must not release the only server-side stop timer.
export const visitLimit = 180;
type Timer = ReturnType<typeof setTimeout>;
export type VisitOwner = { subject: string; shared: boolean };
export type ControlOptions = {
  providerId: string;
  key: string;
  deadline: number;
  signal?: AbortSignal;
  onFinish: (confirmed: boolean, seconds: number | null) => void;
  connect?: () => WebSocket;
  stopOnly?: boolean;
};

export function monitor(options: ControlOptions) {
  let connected = false,
    stopping = !!options.stopOnly,
    done = false;
  let socket: WebSocket | undefined;
  let retry: Timer | undefined, handshake: Timer | undefined, drain: Timer | undefined;
  let failures = 0,
    stopAttempts = 0,
    usage: number | null = null;
  let ready!: (ok: boolean) => void;
  const attached = new Promise<boolean>((resolve) => {
    ready = resolve;
  });
  const left = Math.max(0, options.deadline - Date.now());
  const deadline = setTimeout(stop, left);
  const init = setTimeout(() => {
    if (!connected) stop();
  }, 6000);
  let abandon: Timer | undefined;

  function remove(link: WebSocket) {
    link.onclose = null;
    link.onopen = null;
    link.onmessage = null;
    link.onerror = () => {};
    try {
      link.close();
    } catch {
      /* The connection has already gone away. */
    }
    if (socket === link) socket = undefined;
    clearTimeout(handshake);
    clearTimeout(drain);
  }
  // After exhausting early recovery, keep the original deadline as a final
  // independent close attempt even for local development without a database.
  function unconfirmed() {
    if (done) return;
    if (!options.stopOnly && Date.now() + 1000 < options.deadline) {
      if (socket) remove(socket);
      clearTimeout(retry);
      clearTimeout(abandon);
      abandon = undefined;
      stopAttempts = 0;
      return;
    }
    finish(false);
  }
  function finish(confirmed: boolean) {
    if (done) return;
    done = true;
    ready(false);
    options.signal?.removeEventListener("abort", stop);
    for (const h of [deadline, init, retry, handshake, drain, abandon]) clearTimeout(h);
    if (socket) remove(socket);
    options.onFinish(confirmed, usage);
  }
  function retryAfterLoss(link?: WebSocket) {
    if (done || link !== socket) return;
    if (link) remove(link);
    failures++;
    if (!stopping)
      console.warn(JSON.stringify({ event: "jbu.live.sideband_lost", retry: failures }));
    if (!stopping && (failures >= 3 || Date.now() >= options.deadline)) {
      stop();
      return;
    }
    if (stopping && stopAttempts >= 3) {
      unconfirmed();
      return;
    }
    clearTimeout(retry);
    retry = setTimeout(attach, Math.min(3000, 300 * 2 ** Math.min(failures - 1, 4)));
  }
  function sendClose(link: WebSocket) {
    if (done || socket !== link) return;
    try {
      // Keep the receiver until session.closed supplies final cumulative usage.
      drain = setTimeout(() => retryAfterLoss(link), 4000);
      link.send(JSON.stringify({ type: "session.close" }));
    } catch {
      retryAfterLoss(link);
    }
  }
  function stop() {
    if (done || abandon !== undefined) return;
    stopping = true;
    clearTimeout(init);
    clearTimeout(retry);
    ready(false);
    abandon = setTimeout(unconfirmed, 15000);
    if (socket?.readyState === WebSocket.OPEN) {
      stopAttempts++;
      sendClose(socket);
    } else if (!socket) attach();
  }
  function attach() {
    if (done) return;
    if (stopping) stopAttempts++;
    let link: WebSocket;
    try {
      link =
        options.connect?.() ??
        new WebSocket(
          "wss://api.openai.com/v1/live/sessions/" +
            encodeURIComponent(options.providerId) +
            "/attach",
          { headers: { Authorization: "Bearer " + options.key } },
        );
    } catch {
      retryAfterLoss();
      return;
    }
    socket = link;
    handshake = setTimeout(() => retryAfterLoss(link), 4000);
    link.onopen = () => {
      if (done || socket !== link) return;
      clearTimeout(handshake);
      if (stopping) {
        sendClose(link);
        return;
      }
      if ((!connected && options.signal?.aborted) || Date.now() >= options.deadline) {
        stop();
        return;
      }
      clearTimeout(init);
      connected = true;
      options.signal?.removeEventListener("abort", stop);
      ready(true);
    };
    link.onclose = () => retryAfterLoss(link);
    link.onerror = () => retryAfterLoss(link);
    link.onmessage = (event) => {
      if (done || socket !== link || typeof event.data !== "string" || event.data.length > 256000)
        return;
      // Never log or retain reflected audio, images, transcripts or the session snapshot.
      try {
        const m = JSON.parse(event.data);
        if (m.type !== "session.closed" && m.type !== "session.usage.updated") return;
        const seconds = m.usage?.seconds;
        if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0)
          usage = Math.max(usage ?? 0, seconds);
        if (m.type === "session.closed") {
          finish(true);
          return;
        }
        if (usage !== null && usage >= visitLimit) stop();
      } catch {
        /* Only the two control events are relevant. */
      }
    };
  }
  if (options.stopOnly || options.signal?.aborted || left === 0) stop();
  else {
    options.signal?.addEventListener("abort", stop, { once: true });
    attach();
  }
  return { attached, stop };
}
