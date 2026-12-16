"use client";

// NO.965 1차 DB 「성과」 탭 — 계약 분야 도넛과 범례(시안 v2 renderDonut).
// 자금조달·기업인증만 센다(경정청구 계약은 세지 않는다). 범례 단추를 누르면 업체 표가 그 분야만 보이고, 다시 누르면 풀린다.
import { useId } from "react";
import { VISIT_CONTRACT_KIND_LABEL, type VisitContractKind } from "./types";
import { cn } from "../ui/cn";
import PerfCard from "./PerfCard";
import { KIND_BG, KIND_FILL, KIND_STROKE } from "./performance-colors";
import { formatPct, type PerfStats, type PerfTableFilter } from "./performance-view";

const CX = 75;
const CY = 75;
const OUTER = 62;
const INNER = 40;
/** 조각이 하나뿐이거나 하나도 없을 때 고리 반지름(바깥·안쪽 반지름의 가운데) */
const RING_R = 51;
const RING_W = 22;
const KINDS: VisitContractKind[] = ["fund", "cert"];

function pointAt(radius: number, angle: number): string {
  return `${(CX + radius * Math.cos(angle)).toFixed(2)} ${(CY + radius * Math.sin(angle)).toFixed(2)}`;
}

/** 두 조각일 때 한 조각의 부채꼴 고리 경로 */
export function donutSlicePath(startAngle: number, endAngle: number): string {
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${pointAt(OUTER, startAngle)} A ${OUTER} ${OUTER} 0 ${large} 1 ${pointAt(OUTER, endAngle)} L ${pointAt(INNER, endAngle)} A ${INNER} ${INNER} 0 ${large} 0 ${pointAt(INNER, startAngle)} Z`;
}

function Rings({ stats }: { stats: PerfStats }) {
  const parts = KINDS.map((k) => ({ kind: k, n: stats[k] })).filter((p) => p.n > 0);
  const total = stats.fund + stats.cert;
  if (total === 0) {
    return <circle data-ring="empty" cx={CX} cy={CY} r={RING_R} fill="none" strokeWidth={RING_W} className="stroke-wedly-bg-gray" />;
  }
  if (parts.length === 1) {
    return <circle data-ring={parts[0].kind} cx={CX} cy={CY} r={RING_R} fill="none" strokeWidth={RING_W} className={KIND_STROKE[parts[0].kind]} />;
  }
  // 앞 조각들의 건수 합으로 시작 각도를 구한다(렌더 중에 변수를 다시 넣지 않는다)
  return (
    <>
      {parts.map((p, i) => {
        const before = parts.slice(0, i).reduce((sum, q) => sum + q.n, 0);
        const a0 = -Math.PI / 2 + (before / total) * Math.PI * 2;
        const a1 = a0 + (p.n / total) * Math.PI * 2;
        return <path key={p.kind} data-slice={p.kind} d={donutSlicePath(a0, a1)} strokeWidth={2} className={cn("stroke-white", KIND_FILL[p.kind])} />;
      })}
    </>
  );
}

export default function ContractDonut({
  stats,
  filter,
  onPick,
}: {
  stats: PerfStats;
  filter: PerfTableFilter;
  onPick: (next: PerfTableFilter) => void;
}) {
  const headingId = useId();
  const total = stats.fund + stats.cert;

  return (
    <PerfCard role="region" aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} className="text-wedly-section font-bold text-wedly-navy">
        계약 분야
      </h2>
      <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">경정청구 계약은 세지 않습니다. 분야를 누르면 그 분야 업체만 봅니다.</p>
      <div className="flex flex-wrap items-center gap-[18px]">
        <svg width={150} height={150} viewBox="0 0 150 150" role="img" aria-label="계약 분야 비율" className="shrink-0">
          <Rings stats={stats} />
          <text x={CX} y={72} textAnchor="middle" fontSize={22} fontWeight={700} className="fill-wedly-navy tabular-nums">
            {total}
          </text>
          <text x={CX} y={92} textAnchor="middle" fontSize={11.5} className="fill-wedly-muted">
            계약
          </text>
        </svg>
        <div className="grid min-w-[170px] flex-1 gap-2">
          {KINDS.map((k) => {
            const pressed = filter === k;
            return (
              <button
                key={k}
                type="button"
                data-kind={k}
                aria-pressed={pressed}
                onClick={() => onPick(pressed ? "all" : k)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                  pressed ? "border-wedly-accent bg-wedly-bg-blue" : "border-transparent hover:bg-wedly-bg-gray",
                )}
              >
                <i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", KIND_BG[k])} />
                {VISIT_CONTRACT_KIND_LABEL[k]}
                <span className="ml-auto font-bold tabular-nums text-wedly-navy">{stats[k]}건</span>
                <span className="min-w-[44px] text-right text-xs tabular-nums text-wedly-muted">{total ? formatPct(stats[k], total) : "—"}</span>
              </button>
            );
          })}
          {total === 0 && <div className="py-1.5 text-xs text-wedly-muted">이 기간에는 계약이 없습니다.</div>}
        </div>
      </div>
    </PerfCard>
  );
}
