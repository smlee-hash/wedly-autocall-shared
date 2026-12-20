"use client";

// NO.965 1차 DB 「성과」 탭 — 영업자별 성과(시안 v2 renderReps).
//  · 영업자 = 방문접수를 등록한 사람. 방문접수 많은 순으로 한 줄씩: 막대 셋(방문접수·그중 조회·그중 계약), 숫자, 조회율·계약율.
//  · 방문접수가 5건 미만이면 이름 아래 「건수가 적어 비율은 참고만」.
//  · 이름 줄을 누르면 그 영업자가 방문접수한 업체 표가 줄 아래에 펼쳐지고, 다시 누르면 접힌다(aria-expanded·aria-controls).
//    누른 줄로 초점을 되돌려 키보드로 이어서 쓸 수 있게 한다.
//  · 기간 모드(contractByDate, NO.1001)에서는 계약을 계약일로 세므로 계약이 방문접수보다 클 수 있다 — 막대 축척은 방문접수·계약 중 가장 큰 값,
//    막대·비율 칸 폭은 100% 에서 자른다(글자는 실제 값 그대로). 문구도 「이 기간 방문접수·이 기간 계약」 기준으로 바꾼다.
//  · 조회율은 다음 영업일이 오지 않은 방문접수를 뺀 바탕(g.rateBase)으로 낸다(NO.1033). 뺀 건수가 있으면 범례에 알린다. 건수·막대·계약율은 그대로다.
import { useEffect, useId, useRef } from "react";
import { cn } from "../ui/cn";
import PerfCard from "./PerfCard";
import { PERF_BAR } from "./performance-colors";
import { PerformanceRowsTable, type OpenRow } from "./PerformanceRowsTable";
import { formatPct, rateExcludedNote, rateOf, type RepGroup } from "./performance-view";

export const FEW_VISITS_BELOW = 5;

const ROW_GRID =
  "grid grid-cols-6 items-center gap-x-2 gap-y-1.5 min-[901px]:grid-cols-[132px_minmax(0,1fr)_60px_60px_60px_116px_116px] min-[901px]:gap-x-2.5 min-[901px]:gap-y-0";
// 숫자 칸 — 좁은 배치에서는 「방문접수 12」처럼 이름을 앞에 붙여 왼쪽 맞춤, 넓은 배치에서는 오른쪽 맞춤
const COUNT_CELL =
  "col-span-2 text-left text-wedly-sub tabular-nums before:mr-1.5 before:text-[11.5px] before:font-normal before:text-wedly-muted before:content-[attr(data-label)] min-[901px]:col-span-1 min-[901px]:text-right min-[901px]:before:content-none";
const RATE_CELL =
  "col-span-3 flex items-center justify-start gap-1.5 before:mr-1.5 before:text-[11.5px] before:font-normal before:text-wedly-muted before:content-[attr(data-label)] min-[901px]:col-span-1 min-[901px]:justify-end min-[901px]:before:content-none";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cn("mt-0.5 size-3.5 shrink-0 text-wedly-t2 transition-transform duration-150", open && "rotate-90 text-wedly-accent-ink")}
    >
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RateCell({ label, a, b, barClass }: { label: string; a: number; b: number; barClass: string }) {
  return (
    <span className={RATE_CELL} data-label={label}>
      <span className="h-2 w-[54px] shrink-0 overflow-hidden rounded bg-wedly-bg-gray max-[900px]:flex-1 max-[900px]:basis-0">
        <i className={cn("block h-full", barClass)} style={{ width: `${Math.min(100, rateOf(a, b) ?? 0)}%` }} />
      </span>
      <b className="min-w-[44px] text-right text-wedly-sub tabular-nums">{formatPct(a, b)}</b>
    </span>
  );
}

const BAR_KEYS = ["visit", "lookup", "contract"] as const;

/**
 * 막대 세 개는 모두 왼쪽에서 시작해 겹치므로 넓은 것부터 뒤에(먼저) 그린다 — 기간을 고르면 계약이 방문접수보다 많을 수 있는데,
 * 그때도 방문접수·조회 막대가 계약 막대에 가려지지 않는다. 같은 폭이면 방문접수 → 조회 → 계약 순서 그대로(정렬은 안정 정렬).
 * 「전체」도 숫자·폭은 0.9.19 와 같고 겹치는 순서만 다르다 — 계약이 조회보다 많은 영업자는 예전엔 조회 막대가 계약 막대에 가려졌는데 이제 보인다.
 */
function barOrder(stats: RepGroup["stats"]): Array<(typeof BAR_KEYS)[number]> {
  return [...BAR_KEYS].sort((a, b) => stats[b] - stats[a]);
}

function repLabel(g: RepGroup): string {
  const { visit, lookup, contract } = g.stats;
  const { excluded } = g.rateBase;
  const rate = `${formatPct(g.rateBase.lookup, g.rateBase.visit)}${excluded > 0 ? `(${rateExcludedNote(excluded)})` : ""}`;
  return `${g.rep}: 방문접수 ${visit}건, 조회 ${lookup}건, 계약 ${contract}건, 조회율 ${rate}, 계약율 ${formatPct(contract, visit)}`;
}

export default function RepBreakdown({
  groups,
  open,
  onToggle,
  onOpenRow,
  contractByDate = false,
}: {
  /** 기간으로 거른 줄의 영업자별 묶음(방문접수 많은 순) */
  groups: ReadonlyArray<RepGroup>;
  /** 펼쳐 둔 영업자 이름들 */
  open: ReadonlySet<string>;
  onToggle: (rep: string) => void;
  /** 펼친 표의 업체 줄을 누르면 부른다. 없으면(진행 기록 창이 없는 앱) 줄은 읽기 전용이고 「줄을 누르면…」 안내도 뺀다 */
  onOpenRow?: OpenRow;
  /** 계약을 계약일 기준으로 센 기간 모드인지 — 참이면 머리 칸·빈 상태·펼침 머리·범례 문구를 계약일 기준으로 바꾼다 */
  contractByDate?: boolean;
}) {
  const baseId = useId();
  const headingId = `${baseId}-title`;
  // 막대 축척 — 모든 묶음의 방문접수·계약 중 가장 큰 값(계약일 기준이면 계약이 방문접수보다 클 수 있다). 0건이어도 1
  const scale = groups.reduce((m, g) => Math.max(m, g.stats.visit, g.stats.contract), 1);
  const barWidth = (n: number): string => `${Math.min(100, (n / scale) * 100)}%`;
  // 조회율에서 뺀 방문접수(다음 영업일 전 접수) — 모든 영업자를 더해 범례에 한 번 알린다
  const excluded = groups.reduce((n, g) => n + g.rateBase.excluded, 0);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<string | null>(null);

  // 누른 영업자 줄로 초점을 되돌린다 — 줄이 다시 그려져도 키보드 위치를 잃지 않게
  useEffect(() => {
    const rep = refocus.current;
    if (rep === null) return;
    refocus.current = null;
    buttons.current.get(rep)?.focus();
  });

  return (
    <PerfCard role="region" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-wedly-section font-bold text-wedly-navy">
        영업자별 성과
      </h2>
      <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">
        영업자는 방문접수를 등록한 사람입니다. 이름 줄을 누르면 그 영업자가 방문접수한 업체 목록이 줄 아래에 펼쳐집니다. 다시 누르면 접힙니다.
      </p>

      <div className={cn(ROW_GRID, "hidden border-b border-wedly-bd px-1.5 pb-1.5 text-[11.5px] text-wedly-muted min-[901px]:grid")}>
        <span>영업자</span>
        <span>{contractByDate ? "방문접수·조회·계약" : "방문접수 중 조회·계약"}</span>
        <span className="text-right">방문접수</span>
        <span className="text-right">조회</span>
        <span className="text-right">계약</span>
        <span className="text-right">조회율</span>
        <span className="text-right">계약율</span>
      </div>

      <div>
        {groups.length === 0 && (
          <div className="py-1.5 text-xs text-wedly-muted">
            {contractByDate ? "이 기간에 방문접수하거나 계약한 업체가 없습니다." : "이 기간에 방문접수한 업체가 없습니다."}
          </div>
        )}
        {groups.map((g, idx) => {
          const isOpen = open.has(g.rep);
          const detailId = `${baseId}-detail-${idx}`;
          const few = g.stats.visit < FEW_VISITS_BELOW;
          return (
            <div key={g.rep}>
              <button
                type="button"
                data-rep={g.rep}
                ref={(el) => {
                  if (el) buttons.current.set(g.rep, el);
                  else buttons.current.delete(g.rep);
                }}
                aria-expanded={isOpen}
                aria-controls={detailId}
                aria-label={repLabel(g)}
                onClick={() => {
                  refocus.current = g.rep;
                  onToggle(g.rep);
                }}
                className={cn(
                  ROW_GRID,
                  "w-full cursor-pointer border-b px-1.5 py-2.5 text-left hover:bg-wedly-bg-page focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent min-[901px]:py-2",
                  isOpen ? "rounded-t-lg border-b-transparent bg-wedly-bg-blue hover:bg-wedly-bg-blue" : "rounded-lg border-wedly-bg-gray",
                )}
              >
                <span className="col-span-full flex items-start gap-[5px] text-[13px] font-semibold min-[901px]:col-span-1">
                  <Chevron open={isOpen} />
                  <span>
                    {g.rep}
                    {few && <span className="block whitespace-nowrap text-wedly-label font-normal text-wedly-muted">건수가 적어 비율은 참고만</span>}
                  </span>
                </span>
                <span className="relative col-span-full block h-[22px] min-[901px]:col-span-1" aria-hidden="true">
                  {barOrder(g.stats).map((k) => (
                    <span key={k} data-bar={k} className={cn("absolute left-0 top-0 block h-full rounded transition-[width] duration-250", PERF_BAR[k])} style={{ width: barWidth(g.stats[k]) }} />
                  ))}
                </span>
                <span className={COUNT_CELL} data-label="방문접수">{g.stats.visit}</span>
                <span className={COUNT_CELL} data-label="조회">{g.stats.lookup}</span>
                <span className={COUNT_CELL} data-label="계약">{g.stats.contract}</span>
                <RateCell label="조회율" a={g.rateBase.lookup} b={g.rateBase.visit} barClass={PERF_BAR.lookup} />
                <RateCell label="계약율" a={g.stats.contract} b={g.stats.visit} barClass={PERF_BAR.contract} />
              </button>
              {isOpen && (
                <div
                  id={detailId}
                  role="region"
                  aria-label={`${g.rep} 방문접수 업체`}
                  className="mb-1.5 rounded-b-lg border border-t-0 border-wedly-bg-blue bg-wedly-bg-page px-3 pb-3 pt-2.5 max-[900px]:px-2"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-wedly-t2">
                    {contractByDate ? (
                      <span>
                        <b className="whitespace-nowrap text-wedly-navy">{g.rep}</b> 님 업체{" "}
                        <b className="tabular-nums text-wedly-navy">{g.rows.length}곳</b>
                        {" — 이 기간 방문접수 "}
                        <b className="tabular-nums text-wedly-navy">{g.stats.visit}곳</b>
                        {", 이 기간 계약 "}
                        <b className="tabular-nums text-wedly-navy">{g.stats.contract}곳</b>
                      </span>
                    ) : (
                      <span>
                        <b className="whitespace-nowrap text-wedly-navy">{g.rep}</b> 님이 방문접수한 업체{" "}
                        <b className="tabular-nums text-wedly-navy">{g.rows.length}곳</b>
                      </span>
                    )}
                    {onOpenRow && <span className="text-[11.5px] text-wedly-muted">줄을 누르면 진행 기록이 열립니다</span>}
                  </div>
                  <PerformanceRowsTable rows={g.rows} showRep={false} onOpen={onOpenRow} label={`${g.rep} 방문접수 업체 목록`} maxHeightClass="max-h-[300px]" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-3.5 text-[11.5px] text-wedly-t2">
        <span className="inline-flex items-center gap-[5px]">
          <i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BAR.visit)} />
          방문접수
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BAR.lookup)} />
          {contractByDate ? "조회 완료" : "그중 조회 완료"}
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <i aria-hidden="true" className={cn("size-[9px] shrink-0 rounded-[3px]", PERF_BAR.contract)} />
          {contractByDate ? "계약(계약일 기준)" : "그중 계약"}
        </span>
        <span>{contractByDate ? "조회율 = 방문접수 수 대비, 계약율 = 이 기간 계약 수 ÷ 이 기간 방문접수 수" : "조회율·계약율 = 방문접수 수 대비"}</span>
        {excluded > 0 && <span data-perf-note="rate-excluded">{`조회율은 ${rateExcludedNote(excluded)}`}</span>}
      </div>
    </PerfCard>
  );
}
