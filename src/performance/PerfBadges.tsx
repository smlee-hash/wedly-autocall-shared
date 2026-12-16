"use client";

// NO.965 1차 DB 「성과」 탭 — 표 칸의 작은 딱지 셋(시안 v2 .badge): 조회 · 계약 · 계약 분야. 값이 없으면 「—」.
import { VISIT_CONTRACT_KIND_LABEL, type VisitContractKind } from "./types";
import { cn } from "../ui/cn";

const BASE = "inline-flex h-[22px] items-center rounded-md px-2 text-[11.5px] font-semibold";

const KIND_BADGE: Record<VisitContractKind, string> = {
  fund: "bg-wedly-bg-blue text-wedly-accent-ink",
  cert: "bg-wedly-bg-purple text-wedly-purple-ink",
};

export function Dash() {
  return <span className="text-[11.5px] text-wedly-muted">—</span>;
}

export function LookupBadge({ done }: { done: boolean }) {
  return done ? (
    <span className={cn(BASE, "bg-wedly-bg-blue text-wedly-accent-ink")}>조회 완료</span>
  ) : (
    <span className={cn(BASE, "bg-wedly-bg-gray font-medium text-wedly-t2")}>조회 전</span>
  );
}

export function ContractBadge({ kind }: { kind: VisitContractKind | null }) {
  return kind ? <span className={cn(BASE, "bg-wedly-accent text-white")}>계약</span> : <Dash />;
}

export function KindBadge({ kind }: { kind: VisitContractKind | null }) {
  return kind ? <span className={cn(BASE, KIND_BADGE[kind])}>{VISIT_CONTRACT_KIND_LABEL[kind]}</span> : <Dash />;
}
