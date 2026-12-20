"use client";

import { useEffect, useRef, useState } from "react";
import { useInteractive } from "@/lib/use-interactive";
import { Button } from "@/components/ui/button";
import { clearDeviceData } from "@/lib/device-data";

export function ClearSavedData() {
  const ready = useInteractive();
  const button = useRef<HTMLButtonElement>(null);
  const focus = useRef(false);
  const [state, set] = useState<"idle" | "confirm" | "busy" | "deleted" | "failed">("idle");
  useEffect(() => {
    if (focus.current && state !== "busy") {
      button.current?.focus();
      focus.current = false;
    }
  }, [state]);
  async function clear() {
    focus.current = true;
    if (state !== "confirm") return;
    set("busy");
    try {
      await clearDeviceData();
      set("deleted");
    } catch {
      set("failed");
    }
  }
  return (
    <div className="device-data">
      {state === "confirm" || state === "busy" ? (
        <>
          <p id="erase-warning">
            보관한 방과 메모, 찜, 맞춤 알림을 모두 지울까요? 삭제 후에는 되돌릴 수 없어요.
          </p>
          <div>
            <Button
              ref={button}
              variant="outline"
              disabled={state === "busy"}
              onClick={() => {
                focus.current = true;
                set("idle");
              }}
            >
              취소
            </Button>
            <Button
              variant="danger"
              aria-describedby="erase-warning"
              disabled={state === "busy"}
              onClick={clear}
            >
              {state === "busy" ? "삭제 중…" : "저장 자료 모두 삭제"}
            </Button>
          </div>
        </>
      ) : (
        <Button
          ref={button}
          variant="outline"
          disabled={!ready}
          onClick={() => {
            focus.current = true;
            set("confirm");
          }}
        >
          이 브라우저의 집부대 자료 지우기
        </Button>
      )}
      <div role="status">
        {state === "deleted"
          ? "집부대의 보관한 방, 찜과 맞춤 알림을 삭제했어요."
          : state === "failed"
            ? "일부 자료를 삭제하지 못했어요. 브라우저의 사이트 데이터 설정에서 확인해 주세요."
            : ""}
      </div>
    </div>
  );
}
