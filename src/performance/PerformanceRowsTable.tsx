"use client";

// NO.965 1차 DB 「성과」 탭 — 방문접수 업체 줄 표(시안 v2). 맨 아래 「방문접수 업체」와 영업자별 펼침 안쪽이 같이 쓴다.
// 줄을 누르거나 키보드로 Enter·Space 를 누르면 그 업체의 진행 기록 창이 열린다.
// 맨 끝 「계약일」 열(NO.1001)은 shortDay 로 「12/05」, 계약일을 모르면(빈 글자·없음·달력에 없는 날) 방문접수일 칸과 같은 「—」이고 title 도 없다. 마우스를 올리면(title) 전체 날짜.
// 진행 기록 창이 없는 앱(onOpen 을 안 줌 — 일루아)은 줄이 눌리는 모양(손가락 커서·초점·hover)을 띠지 않고 눌러도 아무 일이 없다.
import type { KeyboardEvent, Ref } from "react";
import type { VisitPerformanceRow } from "./types";
import { cn } from "../ui/cn";
import { ContractBadge, KindBadge, LookupBadge } from "./PerfBadges";
import { isCalendarDay, shortDay } from "./performance-view";

export type OpenRow = (row: VisitPerformanceRow, trigger: HTMLElement) => void;

// th 에는 글자 크기를 적지 않는다 — thead(text-wedly-tablehead 12px)에서 물려받는다(표 머리 층 검사).
const TH =
  "sticky top-0 whitespace-nowrap border-b border-wedly-bd bg-wedly-bg-gray px-2.5 py-2 text-left font-medium text-wedly-t2";
const TD = "whitespace-nowrap border-b border-wedly-bg-gray px-2.5 py-2";

export function PerformanceRowsTable({
  rows,
  showRep,
  onOpen,
  label,
  maxHeightClass,
  emptyText = "조건에 맞는 업체가 없습니다.",
  scrollRef,
}: {
  rows: ReadonlyArray<VisitPerformanceRow>;
  /** 영업자 칸을 둘지(영업자별 펼침 안쪽은 영업자가 같아 뺀다) */
  showRep: boolean;
  /** 줄을 누르면 부른다. 없으면 줄은 읽기 전용이다 */
  onOpen?: OpenRow;
  /** 표 이름(보조 기기용) */
  label: string;
  /** 표 높이 제한 클래스 — 글자 그대로 적어야 Tailwind 가 만든다(예: "max-h-[430px]") */
  maxHeightClass: string;
  emptyText?: string;
  scrollRef?: Ref<HTMLDivElement>;
}) {
  const columns = showRep ? 7 : 6;
  const onKey = (row: VisitPerformanceRow, e: KeyboardEvent<HTMLTableRowElement>) => {
    if (onOpen && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onOpen(row, e.currentTarget);
    }
  };

  return (
    <div ref={scrollRef} className={cn("overflow-auto rounded-[10px] border border-wedly-bd bg-white", maxHeightClass)}>
      <table className="w-full border-collapse text-[12.5px]" aria-label={label}>
        <thead className="text-wedly-tablehead">
          <tr>
            <th scope="col" className={TH}>업체</th>
            <th scope="col" className={TH}>방문접수일</th>
            {showRep && <th scope="col" className={TH}>영업자</th>}
            <th scope="col" className={TH}>조회</th>
            <th scope="col" className={TH}>계약</th>
            <th scope="col" className={TH}>계약 분야</th>
            <th scope="col" className={TH}>계약일</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              data-row-id={row.id}
              tabIndex={onOpen ? 0 : undefined}
              onClick={onOpen ? (e) => onOpen(row, e.currentTarget) : undefined}
              onKeyDown={onOpen ? (e) => onKey(row, e) : undefined}
              className={
                onOpen
                  ? "cursor-pointer hover:bg-wedly-bg-page focus:outline-none focus-visible:bg-wedly-bg-page focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-wedly-accent"
                  : undefined
              }
            >
              <td className={TD}>{row.companyName}</td>
              <td className={cn(TD, "tabular-nums")}>{shortDay(row.visitDay)}</td>
              {showRep && <td className={TD}>{row.rep}</td>}
              <td className={TD}>
                <LookupBadge done={row.lookupDone} />
              </td>
              <td className={TD}>
                <ContractBadge kind={row.contract} />
              </td>
              <td className={TD}>
                <KindBadge kind={row.contract} />
              </td>
              <td className={cn(TD, "tabular-nums")} title={isCalendarDay(row.contractDay ?? "") ? row.contractDay : undefined}>
                {shortDay(row.contractDay ?? "")}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns} className="p-6 text-center text-wedly-muted">
                {emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
