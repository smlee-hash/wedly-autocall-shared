"use client";

// NO.965 1차 DB 「성과」 탭 — 「방문접수 업체」 표 구역(시안 v2 renderTable).
// 위 숫자·깔때기·도넛에서 고른 거르기와 같은 값(filter)을 쓴다. 영업자를 골랐으면 알약과 「영업자 전체로」 단추가 보인다.
// 계약 거르기(계약·자금조달·기업인증)는 계약일로 거른 줄(contractRows)을 계약일 내림차순으로, 나머지는 방문접수일로 거른 줄(rows)을 방문접수일 내림차순으로 보여 준다(NO.1001).
import { useId, useMemo, type Ref } from "react";
import type { VisitPerformanceRow } from "./types";
import PerfCard from "./PerfCard";
import { PerfChip } from "./PerfChip";
import { PerformanceRowsTable, type OpenRow } from "./PerformanceRowsTable";
import { matchesTableFilter, PERF_TABLE_FILTERS, sortByContractDayDesc, sortByDayDesc, type PerfTableFilter } from "./performance-view";

export default function PerformanceTable({
  rows,
  contractRows,
  filter,
  onFilter,
  rep,
  onClearRep,
  onOpen,
  scrollRef,
}: {
  /** 기간·영업자로 이미 거른 줄(방문접수일 기준) */
  rows: ReadonlyArray<VisitPerformanceRow>;
  /** 기간·영업자로 이미 거른 계약 줄(계약일 기준) — 계약·자금조달·기업인증 거르기가 이 줄을 쓴다. 안 넘기면 rows 를 쓴다(정렬만 계약일 순) */
  contractRows?: ReadonlyArray<VisitPerformanceRow>;
  filter: PerfTableFilter;
  onFilter: (next: PerfTableFilter) => void;
  /** 고른 영업자(없으면 빈 글자) */
  rep: string;
  onClearRep: () => void;
  /** 줄을 누르면 부른다. 없으면(진행 기록 창이 없는 앱) 줄은 읽기 전용이고 「줄을 누르면…」 안내도 뺀다 */
  onOpen?: OpenRow;
  /** KPI 카드를 눌렀을 때 표로 스크롤하려고 쓰는 표 상자 */
  scrollRef?: Ref<HTMLDivElement>;
}) {
  const headingId = useId();
  const shown = useMemo(() => {
    if (filter === "contract" || filter === "fund" || filter === "cert") {
      return sortByContractDayDesc((contractRows ?? rows).filter((r) => matchesTableFilter(r, filter)));
    }
    return sortByDayDesc(rows.filter((r) => matchesTableFilter(r, filter)));
  }, [rows, contractRows, filter]);

  return (
    <PerfCard role="region" aria-labelledby={headingId}>
      <h2 id={headingId} className={onOpen ? "text-wedly-section font-bold text-wedly-navy" : "mb-3 text-wedly-section font-bold text-wedly-navy"}>
        방문접수 업체
      </h2>
      {onOpen && <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">줄을 누르면 그 업체의 진행 기록이 열립니다. 경정청구 기록은 보이지 않습니다.</p>}

      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        {PERF_TABLE_FILTERS.map((f) => (
          <PerfChip key={f.key} pressed={filter === f.key} onClick={() => onFilter(f.key)}>
            {f.label}
          </PerfChip>
        ))}
        {rep && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-wedly-bg-blue px-2 py-1 text-wedly-tablehead text-wedly-accent-ink">
            <span>영업자: {rep}</span>
            <button type="button" onClick={onClearRep} className="cursor-pointer underline focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent">
              영업자 전체로
            </button>
          </span>
        )}
        <span className="ml-auto text-wedly-tablehead tabular-nums text-wedly-t2">{shown.length}곳 표시</span>
      </div>

      <PerformanceRowsTable rows={shown} showRep onOpen={onOpen} label="방문접수 업체 목록" maxHeightClass="max-h-[430px]" scrollRef={scrollRef} />
    </PerfCard>
  );
}
