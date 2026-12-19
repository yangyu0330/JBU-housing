import { createContext } from "react";
import type { TermNo } from "@/domain/types";
export type Panel = "cost" | "history" | "ride";
export type View = { tab?: Panel; term: TermNo; area?: string; prefer?: string };
export const DecisionLinks = createContext<((view: View) => void) | null>(null);
