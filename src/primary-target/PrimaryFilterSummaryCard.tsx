"use client";

// 적용 중인 ERP 오토콜 필터를 라벨-값 그리드(헤더 요약 + 2열 구분선 카드)로 구조화해 보여 준다.
import { Clock, Filter, MapPin, SlidersHorizontal } from "lucide-react";
import { cn } from "../ui/cn";
import { filterChipClass } from "./primary-autocall-view";
import type { ExternalPrimaryFilterSummary } from "./types";

export interface PrimaryFilterSummaryCardProps {
  filterSummary: ExternalPrimaryFilterSummary;
}

export default function PrimaryFilterSummaryCard({ filterSummary }: PrimaryFilterSummaryCardProps) {
  const assignedDb = filterSummary.assignedDb;
  const staffLabels = filterSummary.staffFilterLabels ?? [];
  const hasRegionFilter = [...filterSummary.targetFilterLabels, ...staffLabels].some(
    (lbl) => lbl.startsWith("지역") || lbl.startsWith("사업장 주소"),
  );
  const hasTargetOrStaff = filterSummary.targetFilterLabels.length > 0 || staffLabels.length > 0;

  return (
    <section
      aria-label="적용 중인 ERP 오토콜 필터"
      className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-wedly-resting"
    >
      {/* 헤더 띠 — 제목과 짧은 기준 정보(기준 탭 · 발신 시간)를 한 줄에 정돈한다 */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-wedly-bd/60 bg-wedly-bg-gray/55 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-wedly-accent-ink" aria-hidden="true" />
          <span className="text-wedly-sub font-semibold text-wedly-navy">ERP 적용 필터</span>
        </div>

        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", assignedDb && "min-w-0")}>
          {assignedDb ? (
            // 긴 DB 이름이 카드를 밀지 않게 줄 안에서 접는다. 설명은 말풍선으로만 붙인다.
            <span className="inline-flex min-w-0 items-center gap-1.5 text-wedly-hint" title={assignedDb.description || undefined}>
              <span className="shrink-0 font-medium text-wedly-t2">지정 DB</span>
              {/* cn(twMerge)은 글자 크기 토큰을 색 토큰과 합치며 버려 글자로 적는다 */}
              <span className="min-w-0 break-keep text-wedly-sub font-semibold text-wedly-accent-ink [overflow-wrap:anywhere]">
                {assignedDb.name}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-wedly-hint">
              <span className="font-medium text-wedly-t2">기준 탭</span>
              <span className="font-semibold text-wedly-navy">{filterSummary.tabLabel}</span>
            </span>
          )}
          <span aria-hidden="true" className="hidden h-3 w-px bg-wedly-bd sm:inline-block" />
          <span className="inline-flex items-center gap-1.5 text-wedly-hint">
            <Clock className="h-3.5 w-3.5 shrink-0 text-wedly-t2" aria-hidden="true" />
            <span className="font-medium text-wedly-t2">발신 시간</span>
            <span className="font-semibold tabular-nums text-wedly-navy">
              평일 {filterSummary.hours.start}~{filterSummary.hours.end}
            </span>
          </span>
        </div>
      </div>

      {/* 2열 라벨-값 그리드 — 좁은 화면에서도 두 칸(승인 시안)이고, 구분선은 넓은 화면에서만 긋는다 */}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-3 sm:px-5 lg:gap-0 lg:divide-x lg:divide-wedly-bd/60 lg:p-0">
        {/* 1열: 대상 조건 + 내 필터 */}
        <div className="min-w-0 break-keep lg:px-5 lg:py-3">
          <dt className="mb-1.5 flex items-center gap-1.5 text-wedly-hint font-semibold text-wedly-t2">
            <Filter className="h-3.5 w-3.5 shrink-0 text-wedly-accent-ink" aria-hidden="true" />
            <span>대상 조건</span>
          </dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]">
            {hasTargetOrStaff ? (
              <>
                {filterSummary.targetFilterLabels.map((lbl, idx) => (
                  <span
                    key={`tf-${idx}-${lbl}`}
                    className="break-keep rounded-lg border border-wedly-bd bg-white px-2.5 py-0.5 text-wedly-sub font-semibold text-wedly-navy"
                  >
                    {lbl}
                  </span>
                ))}
                {staffLabels.map((lbl, idx) => (
                  <span key={`sf-${idx}-${lbl}`} className={cn(filterChipClass("blue"), "break-keep")}>
                    내 필터 · {lbl}
                  </span>
                ))}
              </>
            ) : (
              <span className="text-wedly-sub text-wedly-muted">전체 대상 (추가 조건 없음)</span>
            )}
          </dd>
        </div>

        {/* 2열: 슬랙 지역 자동 연동 */}
        <div className="min-w-0 break-keep lg:px-5 lg:py-3">
          <dt className="mb-1.5 flex items-center gap-1.5 text-wedly-hint font-semibold text-wedly-t2">
            <MapPin
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                filterSummary.slackAutoEnabled ? "text-wedly-green-ink" : "text-wedly-t2",
              )}
              aria-hidden="true"
            />
            <span>슬랙 지역 자동 연동</span>
            {filterSummary.slackAutoEnabled ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-wedly-bd bg-white px-2 py-0.5 text-wedly-label font-semibold text-wedly-green-ink">
                <span className="h-1.5 w-1.5 rounded-full bg-wedly-green" aria-hidden="true" />
                ON
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-wedly-bd bg-wedly-bg-gray px-2 py-0.5 text-wedly-label font-semibold text-wedly-t2">
                OFF
              </span>
            )}
          </dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1.5 [overflow-wrap:anywhere]">
            {filterSummary.slackAutoEnabled ? (
              filterSummary.slackRegions.length > 0 ? (
                filterSummary.slackRegions.map((region, idx) => (
                  <span
                    key={`sr-${idx}-${region}`}
                    className="break-keep rounded-md border border-wedly-bd/80 bg-wedly-bg-gray/55 px-2 py-0.5 text-wedly-hint font-semibold text-wedly-navy"
                  >
                    {region}
                  </span>
                ))
              ) : (
                <span className="text-wedly-sub font-medium text-wedly-red-ink">지금 요청 없음</span>
              )
            ) : hasRegionFilter ? (
              <span className="text-wedly-sub text-wedly-t2">대상 조건 지역 기준</span>
            ) : (
              <span className="text-wedly-sub font-semibold text-wedly-navy">전국</span>
            )}
          </dd>
        </div>

      </dl>
    </section>
  );
}
