"use client";

// NO.965 1차 DB 「성과」 탭 — 맨 위 숫자 카드 네 장(시안 v2 .kpis).
// 방문접수·조회 완료·계약 카드는 누르면 아래 업체 표를 그 조건으로 거른다(눌린 카드는 aria-pressed).
// 네 번째 「계약 분야」 카드는 보기만 한다.
// 조회율은 다음 영업일이 오지 않은 방문접수를 뺀 바탕(rateBase)으로 내고, 뺀 건수가 있으면 그 아래에 알린다(NO.1033). 건수·계약율은 그대로다.
import type { ReactNode } from "react";
import { VISIT_CONTRACT_KIND_LABEL, type VisitContractKind } from "./types";
import { cn } from "../ui/cn";
import { PERF_CARD_CLASS } from "./PerfCard";
import { KIND_BG, PERF_BG } from "./performance-colors";
import { formatPct, rateExcludedNote, type LookupRateBase, type PerfStats, type PerfTableFilter } from "./performance-view";

// 시안 v2 .card.kpi — 구역 카드와 같은 한 겹 모양(그림자 없음), 마우스를 올리면 테두리만 옅은 파랑으로 바뀐다.
const CARD = cn(PERF_CARD_CLASS, "text-left hover:border-wedly-bd-blue");
const PRESSABLE = "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent";

function Value({ n }: { n: number }) {
  return (
    <div className="mt-1 text-[26px] font-bold leading-[1.15] tabular-nums text-wedly-navy">
      {n}
      <small className="ml-[3px] text-[13px] font-medium text-wedly-t2">건</small>
    </div>
  );
}

function KpiButton({
  target,
  filter,
  onPick,
  dot,
  title,
  children,
}: {
  target: Extract<PerfTableFilter, "all" | "lookup" | "contract">;
  filter: PerfTableFilter;
  onPick: (next: PerfTableFilter) => void;
  dot: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const pressed = filter === target;
  return (
    <button
      type="button"
      data-kpi={target}
      aria-pressed={pressed}
      onClick={() => onPick(target)}
      className={cn(CARD, PRESSABLE, "w-full", pressed && "border-wedly-accent ring-1 ring-inset ring-wedly-accent hover:border-wedly-accent")}
    >
      <div className="flex items-center gap-1.5 text-xs text-wedly-t2">
        {dot}
        {title}
      </div>
      {children}
    </button>
  );
}

function RateLine({ label, rate }: { label: string; rate: string }) {
  return (
    <div className="mt-1 text-xs text-wedly-t2">
      {label} <b className="text-sm tabular-nums text-wedly-accent-ink">{rate}</b>
    </div>
  );
}

export default function PerformanceKpis({
  stats,
  rateBase,
  filter,
  onPick,
}: {
  stats: PerfStats;
  /** 조회율 바탕(NO.1033) — 안 주면 카드의 방문접수·조회 완료 수를 그대로 쓴다(뺀 접수 0건) */
  rateBase?: LookupRateBase;
  filter: PerfTableFilter;
  onPick: (next: PerfTableFilter) => void;
}) {
  const kinds: VisitContractKind[] = ["fund", "cert"];
  const base = rateBase ?? { visit: stats.visit, lookup: stats.lookup, excluded: 0 };
  return (
    <div className="mb-3 grid grid-cols-2 gap-3 min-[901px]:grid-cols-4">
      <KpiButton target="all" filter={filter} onPick={onPick} title="방문접수" dot={<i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BG.visit)} />}>
        <Value n={stats.visit} />
        <div className="mt-1 text-xs text-wedly-t2">기준이 되는 수</div>
      </KpiButton>
      <KpiButton target="lookup" filter={filter} onPick={onPick} title="조회 완료" dot={<i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BG.lookup)} />}>
        <Value n={stats.lookup} />
        <RateLine label="조회율" rate={formatPct(base.lookup, base.visit)} />
        {base.excluded > 0 && (
          <div data-perf-note="rate-excluded" className="mt-0.5 text-[11px] tabular-nums text-wedly-muted">
            {rateExcludedNote(base.excluded)}
          </div>
        )}
      </KpiButton>
      <KpiButton target="contract" filter={filter} onPick={onPick} title="계약" dot={<i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BG.contract)} />}>
        <Value n={stats.contract} />
        <RateLine label="계약율" rate={formatPct(stats.contract, stats.visit)} />
      </KpiButton>
      <div className={cn(CARD, "cursor-default")}>
        <div className="text-xs text-wedly-t2">계약 분야</div>
        <div className="mt-2 text-[13px] leading-[1.9] text-wedly-t2">
          {kinds.map((k) => (
            <div key={k} className="flex items-center gap-1.5">
              <i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", KIND_BG[k])} />
              {VISIT_CONTRACT_KIND_LABEL[k]}
              <b className="ml-auto tabular-nums text-wedly-navy">{stats[k]}건</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
