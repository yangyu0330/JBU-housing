"use client";
import { ChevronDown, Check, Plus, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn, month } from "@/lib/format";
import { parseNumber } from "@/domain/amounts";
import { Button, Toggle } from "./button";

export function reveal(element: HTMLElement | null) {
  for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
  element?.focus();
  element?.scrollIntoView({ block: "center" });
}
export function validate(root: HTMLElement | null) {
  const invalid = root?.querySelector<HTMLElement>(
    "input:invalid, select:invalid, [aria-invalid=true], [data-invalid=true]",
  );
  if (!invalid) return true;
  reveal(invalid);
  // The inline error is already associated with the field. A second native
  // popup can cover the next control after the value has been corrected.
  if (
    (invalid instanceof HTMLInputElement || invalid instanceof HTMLSelectElement) &&
    invalid.getAttribute("aria-invalid") !== "true"
  )
    invalid.reportValidity();
  return false;
}

type Unit = Parameters<typeof parseNumber>[1];
type NumericProps = {
  label: string;
  value?: number | null;
  onValue: (n: number | null) => void;
  unit?: Unit;
  required?: boolean;
  placeholder?: string;
  max?: number;
  min?: number;
  hint?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  clearOnError?: boolean;
};
export function Numeric({
  label,
  value,
  onValue,
  unit = "won",
  required,
  placeholder = "미정",
  max,
  min,
  hint,
  className,
  ariaLabel,
  disabled,
  clearOnError = false,
}: NumericProps) {
  const id = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const unitText = {
    won: "원",
    man: "만 원",
    min: "분",
    sqm: "㎡",
    count: "회",
    months: "개월",
    percent: "%",
    hours: "시간",
    weeks: "주",
    people: "명",
  }[unit];
  const scale = unit === "man" ? 10000 : unit === "percent" || unit === "hours" ? 100 : 1;
  const bound = (n: number) =>
    (n / scale).toLocaleString("ko-KR", { maximumFractionDigits: 4 }) + unitText;
  const shown = value == null ? "" : String(value / scale);
  return (
    <label className={cn("field", className)}>
      <span>
        {label}
        {required && <b aria-hidden="true"> *</b>}
      </span>
      <span className="input-wrap">
        <input
          inputMode={scale > 1 || unit === "sqm" ? "decimal" : "numeric"}
          autoComplete="off"
          disabled={disabled}
          aria-label={ariaLabel ?? label}
          placeholder={placeholder}
          required={required}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem || hint ? id : undefined}
          value={editing ?? shown}
          onChange={(e) => {
            const input = e.currentTarget;
            setEditing(input.value);
            let error = "";
            try {
              const number = parseNumber(input.value, unit);
              if (number !== null && max !== undefined && number > max)
                throw new Error(bound(max) + " 이하로 입력해 주세요.");
              if (number !== null && min !== undefined && number < min)
                throw new Error(bound(min) + " 이상으로 입력해 주세요.");
              if (number === null && required) error = label + " 입력이 필요해요.";
              onValue(number);
            } catch (e) {
              error = e instanceof Error ? e.message : "입력값을 확인해 주세요.";
              if (clearOnError) onValue(null);
            }
            input.setCustomValidity(error);
            setProblem(error);
          }}
          onBlur={() => {
            if (!problem) setEditing(null);
          }}
        />
        <span>{unitText}</span>
      </span>
      {(problem || hint) && (
        <small id={id} className={problem ? "error" : ""}>
          {problem ? "수정 중 · " + problem : hint}
        </small>
      )}
    </label>
  );
}
export type Option<T extends string> = readonly [T, string];
export function Select<T extends string>({
  label,
  value,
  options,
  onValue,
  className,
  ariaLabel,
  required,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onValue: (next: T) => void;
  className?: string;
  ariaLabel?: string;
  required?: boolean;
}) {
  return (
    <label className={cn("field", className)}>
      <span>{label}</span>
      <span className="select-wrap">
        <select
          aria-label={ariaLabel ?? label}
          value={value}
          required={required}
          onChange={(e) => onValue(e.currentTarget.value as T)}
        >
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  );
}
export function CheckField({
  children,
  checked,
  onCheck,
  disabled,
}: {
  children: ReactNode;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onCheck(e.currentTarget.checked)}
        disabled={disabled}
      />
      <span>
        <Check />
      </span>
      {children}
    </label>
  );
}
export function Fold({
  title,
  children,
  open = false,
  className,
  subtitle,
}: {
  title: ReactNode;
  children: ReactNode;
  open?: boolean;
  className?: string;
  subtitle?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(open);
  return (
    <details
      className={cn("fold", className)}
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        <span>{title}</span>
        {subtitle && <small>{subtitle}</small>}
        <ChevronDown className="expand" />
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}
export function MonthButtons({
  months,
  options,
  onChange,
  label = "적용 월",
}: {
  months: string[];
  options: string[];
  onChange: (next: string[]) => void;
  label?: string;
}) {
  return (
    <fieldset className="month-picks">
      <legend>{label}</legend>
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
        {options.map((ym) => (
          <Toggle
            key={ym}
            size="sm"
            pressed={months.includes(ym)}
            onClick={() =>
              onChange(months.includes(ym) ? months.filter((m) => m !== ym) : [...months, ym])
            }
          >
            {month(ym)}
          </Toggle>
        ))}
      </div>
    </fieldset>
  );
}
export function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>
      <X />
    </Button>
  );
}
export function Add({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button variant="secondary" onClick={onClick}>
      <Plus />
      {children}
    </Button>
  );
}
