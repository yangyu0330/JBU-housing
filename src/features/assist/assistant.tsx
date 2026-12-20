import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowRight, LockKeyhole, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Focus } from "@/lib/ai";
import type { RentalData, TermNo } from "@/domain/types";
import { freshInput, type Pair, type Snapshot } from "../compare/model";
import { sections, type Page } from "./launch";
import { useAvailability } from "./use-ai";
import { AccountLink } from "../account";
import { comparisonFor, selectedDeals, singleRooms } from "./state";
import type { Tools } from "./shared";
import { Town } from "./town";
import { StudentWeek } from "./week";
import { CompareVisit } from "./question";

type Props = {
  entry: Page;
  workspace: Snapshot | null;
  data: RentalData | null;
  scenario: string;
  pair?: Pair;
  setPair: (pair: Pair) => void;
  save: (next: Snapshot) => boolean;
  pick: Tools["pick"];
  editRoom: Tools["editRoom"];
  close: () => void;
  demo: boolean;
  startDemo: () => void;
  problem: string;
};
export default function Assistant({
  entry,
  workspace,
  data,
  scenario,
  pair,
  setPair,
  save,
  pick,
  editRoom,
  close,
  demo,
  startDemo,
  problem,
}: Props) {
  const access = useAvailability();
  const [page, open] = useState(entry);
  const [term, set] = useState<TermNo>(1);
  const [weeks, week] = useState<Partial<Record<TermNo, string>>>({});
  const [notice, tell] = useState("");
  const [focus, ask] = useState<Focus>();
  const [phrasing, remember] = useState<Tools["phrasing"]>();
  const [revision, bump] = useState(0);
  const [selection, choose] = useState<Pair | undefined>(pair);
  const body = useRef<HTMLDivElement>(null);
  const w = useMemo(() => workspace ?? freshInput(), [workspace]);
  const filtered = useMemo(() => selectedDeals(data, w.input.filter), [data, w]);
  const info = useMemo(() => {
    try {
      return { value: comparisonFor(w, filtered, scenario), issue: "" };
    } catch (e) {
      return { value: null, issue: e instanceof Error ? e.message : "비교 조건을 확인하세요." };
    }
  }, [filtered, w, scenario]);
  const available = singleRooms(w);
  const rows = info.value?.rows ?? [];
  const rooms = info.value
    ? rows.flatMap((r) => available.filter((x) => x.planId === r.id))
    : available;
  const anchor = selection ? rooms.find((x) => x.planId === selection[0]) : rooms[0];
  const destination = selection ? rooms.find((x) => x.planId === selection[1]) : rooms[1];
  const target = destination ?? rooms.find((x) => x !== anchor) ?? anchor;
  const reference = anchor && anchor !== target ? anchor : rooms.find((x) => x !== target);
  function top() {
    requestAnimationFrame(() => {
      body.current?.closest(".dialog")?.scrollTo({ top: 0, behavior: "instant" });
      body.current
        ?.querySelector<HTMLButtonElement>('[aria-current="page"]')
        ?.focus({ preventScroll: true });
    });
  }
  function go(next: Page, f?: Focus, sentence?: string) {
    remember(f && sentence ? { focus: f, sentence } : undefined);
    tell("");
    ask(f);
    open(next);
    top();
  }
  const tools: Tools = {
    phrasing,
    w,
    access,
    data,
    pick,
    editRoom,
    go,
    scenario,
    filtered,
    comparison: info.value,
    existing: !!workspace,
    selected: scenario
      .split("-")
      .flatMap((x) => (x === "1" || x === "2" ? [Number(x) as TermNo] : [])),
    rooms,
    target,
    reference,
    term,
    week: weeks[term],
    setWeek: (day) => week({ ...weeks, [term]: day }),
    demo,
    setTerm: (n) => {
      if (n !== term) {
        set(n);
        tell("");
        top();
      }
    },
    choose: (plan, isReference = false) => {
      const next = rooms.find((x) => x.planId === plan);
      if (!next || !target) return;
      const ref = isReference ? next : next === reference ? target : reference;
      const dest = isReference ? (next === target ? reference : target) : next;
      if (ref && dest && ref !== dest) {
        const pair: Pair = [ref.planId, dest.planId];
        choose(pair);
        setPair(pair);
        ask(undefined);
        remember(undefined);
        tell("");
      }
    },
    commit: (next, message, nextPage) => {
      if (!save(next)) {
        tell("");
        top();
        return false;
      }
      if (reference && target) {
        const pair: Pair = [reference.planId, target.planId];
        choose(pair);
        setPair(pair);
      }
      bump((n) => n + 1);
      ask(undefined);
      remember(undefined);
      tell(message);
      if (nextPage) open(nextPage);
      top();
      return true;
    },
  };
  const replaced = !!selection && (!destination || !anchor);
  return (
    <Modal title="자취방 선택 도우미" onClose={close} wide>
      <div ref={body} className="ai-tools ai-stack">
        <nav aria-label="도우미 메뉴" className="ai-pages">
          {(Object.keys(sections) as Page[]).map((k) => {
            const { icon: Icon, name } = sections[k];
            return (
              <button
                key={k}
                type="button"
                aria-current={page === k ? "page" : undefined}
                onClick={() => {
                  if (page !== k) go(k);
                }}
              >
                <Icon />
                <span>{name}</span>
              </button>
            );
          })}
        </nav>
        {!workspace && (
          <Button variant="secondary" className="ai-demo" onClick={startDemo}>
            <Sparkles />방 두 곳으로 한 주 체험
            <ArrowRight />
          </Button>
        )}
        {demo && (
          <small className="ai-caption">
            체험용 두 방 · 가격은 과거 계약 참고, 생활 조건은 예시예요.
          </small>
        )}
        <AccountLink hint="로그인하면 조건 정리, 시간표 읽기와 실시간 안내를 쓸 수 있어요." />
        {access.pending ? (
          <small role="status">AI 연결 가능 여부 확인 중…</small>
        ) : !access.flags.text ? (
          <small className="ai-caption">
            현재 직접 입력 모드예요. 지도·주간 계산·우선 질문을 쓸 수 있어요.
          </small>
        ) : (
          <small className="ai-caption">
            생성형 AI 초안은 직접 확인해 주세요.{" "}
            <Link href="/privacy#transfer" target="_blank" rel="noreferrer" prefetch={false}>
              전송 정보 확인
            </Link>
          </small>
        )}
        {problem && (
          <p role="alert" className="warn">
            {problem}
          </p>
        )}
        {notice && (
          <p role="status" className="note">
            {notice}
          </p>
        )}
        {replaced && page !== "areas" && (
          <p className="warn">
            이전 비교 중 단독 자취 계획이 아닌 방이나 제외된 방이 있어요. 아래에서 대상 방을 다시
            확인해 주세요.
          </p>
        )}
        {info.issue && workspace && page !== "areas" && <small>{info.issue}</small>}
        <div
          key={[revision, target?.planId, reference?.planId, term, scenario, data?.snapshotId].join(
            "|",
          )}
        >
          {page === "areas" ? (
            <Town tools={tools} />
          ) : page === "week" ? (
            <StudentWeek tools={tools} />
          ) : (
            <CompareVisit page={page} tools={tools} focus={focus} />
          )}
        </div>
        <small className="ai-private">
          <LockKeyhole />
          직접 입력한 비교 조건은 새로고침하면 사라져요. AI에 보낼 내용은 버튼을 누르기 전에
          확인하세요.
        </small>
        <Button variant="outline" onClick={close}>
          {workspace ? "비교 화면으로 돌아가기" : "도우미 닫기"}
        </Button>
      </div>
    </Modal>
  );
}
