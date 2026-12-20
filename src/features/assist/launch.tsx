import { createContext, useContext, type ReactNode } from "react";
import { CalendarDays, Camera, Lightbulb, MapPinned, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export const sections = {
  areas: { name: "동네 추천", icon: MapPinned },
  week: { name: "내 한 주", icon: CalendarDays },
  question: { name: "우선 질문", icon: Lightbulb },
  visit: { name: "방 보러 가기", icon: Camera },
};
export type Page = keyof typeof sections;
export const AssistLink = createContext<{ open: (page: Page) => void } | null>(null);

export function Launch({
  page,
  children,
  className,
  small = false,
  disabled,
}: {
  page: Page;
  children: ReactNode;
  className?: string;
  small?: boolean;
  disabled?: boolean;
}) {
  const actions = useContext(AssistLink);
  if (!actions) return null;
  const Icon = page === "areas" ? Sparkles : sections[page].icon;
  return (
    <Button
      size={small ? "sm" : "normal"}
      variant="secondary"
      disabled={disabled}
      className={className}
      aria-haspopup="dialog"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        actions.open(page);
      }}
    >
      <Icon />
      {children}
    </Button>
  );
}
export function StudyLinks({ multiple }: { multiple: boolean }) {
  return (
    <section className="card ai-entry" aria-label="자취 생활 도우미">
      <div>
        <strong className="icon-text">
          <Sparkles />
          자취 생활 미리 보기
        </strong>
        <small className="block">내 시간표로 살아 보고, 답에 따라 달라지는 비용을 확인해요.</small>
      </div>
      <div className="segmented">
        <Launch page="week" small>
          일주일 살아보기
        </Launch>
        {multiple && (
          <Launch page="question" small>
            선택을 바꾸는 질문
          </Launch>
        )}
        <Launch page="visit" small>
          AI와 방 보러 가기
        </Launch>
      </div>
    </section>
  );
}
