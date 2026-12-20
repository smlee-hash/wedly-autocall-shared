"use client";

// NO.965 1차 DB 「성과」 탭 — 방문접수 → 조회 → 계약 깔때기(시안 v2 renderFunnel).
// 막대 길이는 방문접수 수를 100으로 놓은 비율(0건이 아니면 최소 1.5%, 100%는 넘지 않는다 — 계약일 기준이면 계약 수가 방문접수 수보다 클 수 있다).
// 막대 줄을 누르면 아래 업체 표가 그 조건으로 걸러진다.
// 조회율 글자만 다음 영업일이 오지 않은 방문접수를 뺀 바탕(rateBase)으로 낸다(NO.1033) — 막대 길이·건수·계약율은 그대로다.
import { useId } from "react";
import { cn } from "../ui/cn";
import PerfCard from "./PerfCard";
import { PERF_BAR } from "./performance-colors";
import { formatPct, rateExcludedNote, type LookupRateBase, type PerfStats, type PerfTableFilter } from "./performance-view";

type Step = { name: string; count: number; filter: Extract<PerfTableFilter, "all" | "lookup" | "contract">; barClass: string; rateLabel: string; rate: string };

/** 막대 폭(%) — 방문접수가 0이면 0, 건수가 있으면 최소 1.5, 100을 넘지 않는다 */
export function funnelWidth(count: number, visit: number): number {
  return visit ? Math.min(100, Math.max((count / visit) * 100, count ? 1.5 : 0)) : 0;
}

export default function PerformanceFunnel({
  stats,
  rateBase,
  filter,
  onPick,
  contractByDate = false,
}: {
  stats: PerfStats;
  /** 조회율 바탕(NO.1033) — 안 주면 방문접수·조회 수를 그대로 쓴다(뺀 접수 0건) */
  rateBase?: LookupRateBase;
  filter: PerfTableFilter;
  onPick: (next: PerfTableFilter) => void;
  /** 계약을 계약일 기준으로 센 기간 모드인지 — 참이면 「조회한 업체 중 계약 …」 줄을 계약일 기준 안내로 바꾼다 */
  contractByDate?: boolean;
}) {
  const headingId = useId();
  const base = rateBase ?? { visit: stats.visit, lookup: stats.lookup, excluded: 0 };
  const steps: Step[] = [
    { name: "방문접수", count: stats.visit, filter: "all", barClass: PERF_BAR.visit, rateLabel: "기준", rate: "" },
    { name: "조회", count: stats.lookup, filter: "lookup", barClass: PERF_BAR.lookup, rateLabel: "조회율", rate: formatPct(base.lookup, base.visit) },
    { name: "계약", count: stats.contract, filter: "contract", barClass: PERF_BAR.contract, rateLabel: "계약율", rate: formatPct(stats.contract, stats.visit) },
  ];

  return (
    <PerfCard role="region" aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} className="text-wedly-section font-bold text-wedly-navy">
        방문접수 → 조회 → 계약
      </h2>
      <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">
        막대 길이는 방문접수 수를 100으로 놓은 비율입니다. 막대를 누르면 아래 업체 목록이 그 업체만 보여 줍니다.
      </p>
      {steps.map((st, i) => (
        <div key={st.filter}>
          <button
            type="button"
            data-funnel={st.filter}
            aria-pressed={filter === st.filter}
            onClick={() => onPick(st.filter)}
            className="my-2.5 grid w-full cursor-pointer grid-cols-[72px_minmax(0,1fr)_120px] items-center gap-2.5 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          >
            <span className="text-[12.5px] font-semibold text-wedly-t1">{st.name}</span>
            <span className="relative block h-[30px] overflow-hidden rounded-md bg-wedly-bg-gray">
              <span
                data-funnel-bar=""
                className={cn("block h-full rounded-md transition-[width] duration-250", st.barClass)}
                style={{ width: `${funnelWidth(st.count, stats.visit)}%` }}
              />
            </span>
            <span className="text-right text-[12.5px] tabular-nums text-wedly-t2">
              <b className="text-sm text-wedly-t1">{st.count}건</b>
              {i > 0 && ` · ${st.rateLabel} ${st.rate}`}
            </span>
          </button>
          {i === 1 && (
            <div className="-mt-1 ml-[82px] text-[11.5px] tabular-nums text-wedly-muted">
              조회 안 된 업체 {stats.visit - stats.lookup}건
              {base.excluded > 0 && <span data-perf-note="rate-excluded">{` · 조회율은 ${rateExcludedNote(base.excluded)}`}</span>}
            </div>
          )}
          {i === 2 && (
            <div className="-mt-1 ml-[82px] text-[11.5px] tabular-nums text-wedly-muted">
              {contractByDate ? "계약은 계약일이 이 기간인 업체 수입니다" : `조회한 업체 중 계약 ${formatPct(stats.contract, stats.lookup)}`}
            </div>
          )}
        </div>
      ))}
    </PerfCard>
  );
}
