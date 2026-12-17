"use client";

// NO.965 1차 DB 「성과」 탭 — 맨 위 도구줄(시안 v2 .toolbar).
//  · 기간 알약 넷(전체·이번 달·지난달·최근 4주) — 눌린 것은 aria-pressed. 방문접수·조회는 방문접수일, 계약은 계약일로 거른다(NO.1001).
//    시작일(since)을 받은 앱(컨설턴트 앱)은 지난달이 통째로 그 앞인 동안 「지난달」을 뺀다(NO.1007).
//  · 영업자 고르기. 시안의 기본 select 는 디자인 검사(native-select)에 걸려 앱의 고르기 칸(ERP·일루아 CustomSelect)을 `Select` 로 받아 그린다
//    (높이 30·모서리 8·12.5px·가장 긴 항목 폭). 앱이 안 넘기면 이 꾸러미의 기본 `<select>`(DefaultSelect)를 쓴다.
//  · 오른쪽 끝에 지금 고른 기간의 날짜 범위 안내(「전체 기간」, 기간을 고르면 예: 「12/1 ~ 12/15 · 방문접수·조회는 방문접수일, 계약은 계약일 기준」).
//    시작일(since)이 있으면 「전체」에서도 「12/1 ~ 12/17 · …」로 적는다.
import { useMemo } from "react";
import DefaultSelect from "../primary-target/DefaultSelect";
import type { AutocallSelect } from "../settings/types";
import { PerfChip } from "./PerfChip";
import { periodOptions, periodRangeLabel, type PerfPeriod } from "./performance-view";

export const ALL_REPS_LABEL = "전체 영업자";

export default function PerformanceToolbar({
  period,
  onPeriod,
  rep,
  onRep,
  reps,
  today,
  since = "",
  Select = DefaultSelect,
}: {
  period: PerfPeriod;
  onPeriod: (next: PerfPeriod) => void;
  /** 고른 영업자(전체면 빈 글자) */
  rep: string;
  onRep: (next: string) => void;
  /** 고를 수 있는 영업자 이름들(방문접수 많은 순, 맨 끝 「기록 없음」) */
  reps: ReadonlyArray<string>;
  /** 한국 시간 오늘(YYYY-MM-DD) — 범위 안내에 쓴다 */
  today: string;
  /** 이 날부터의 수치만 보여 주는 앱의 시작일(YYYY-MM-DD). 없으면 빈 글자 */
  since?: string;
  /** 앱의 고르기 칸(ERP·일루아 CustomSelect). 안 넘기면 기본 `<select>` */
  Select?: AutocallSelect;
}) {
  const options = useMemo(() => [{ value: "", label: ALL_REPS_LABEL }, ...reps.map((r) => ({ value: r, label: r }))], [reps]);
  // 시안의 기본 select 는 가장 긴 항목에 맞춰 폭이 정해진다. 앱 고르기 칸(CustomSelect)은 고른 글자 폭만 차지하고
  // 목록 폭도 단추 폭을 따르므로, 가장 긴 이름 폭만큼 눈에 안 보이는 자리를 같은 칸에 겹쳐 둔다(글자는 CSS 로만 그려 읽기 도구에 안 읽힌다).
  const widest = useMemo(() => options.reduce((a, o) => (o.label.length > a.length ? o.label : a), ""), [options]);

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="mr-0.5 text-wedly-tablehead text-wedly-muted">기간</span>
      <div role="group" aria-label="기간" className="flex flex-wrap items-center gap-2">
        {periodOptions(today, since).map((p) => (
          <PerfChip key={p.key} pressed={period === p.key} onClick={() => onPeriod(p.key)}>
            {p.label}
          </PerfChip>
        ))}
      </div>
      <span className="ml-2.5 mr-0.5 text-wedly-tablehead text-wedly-muted">영업자</span>
      <div className="inline-grid">
        <span
          aria-hidden="true"
          data-widest={widest}
          className="invisible col-start-1 row-start-1 h-0 whitespace-nowrap border px-2 pr-8 text-[12.5px] before:content-[attr(data-widest)]"
        />
        {/* 펼친 목록도 단추 폭을 따른다 — 목록 줄은 14px(고른 줄은 굵게)에 좌우 12px·✓(ml-2 + 16px)이라
            단추 글자 폭만 잡으면 「전체 영업자」가 「전체 ...」로 잘린다. 목록 줄 모양으로도 한 번 더 폭을 잡는다(+2px 반올림 여유). */}
        <span
          aria-hidden="true"
          data-widest-menu={widest}
          className="invisible col-start-1 row-start-1 h-0 whitespace-nowrap border px-3 pr-[38px] text-sm font-bold before:content-[attr(data-widest-menu)]"
        />
        <Select
          aria-label="영업자"
          value={rep}
          onChange={onRep}
          options={options}
          className="col-start-1 row-start-1"
          controlClassName="h-[30px] rounded-lg border border-wedly-bd bg-white px-2 py-0 pr-8 text-[12.5px] text-wedly-t1"
        />
      </div>
      <span className="flex-1" />
      <span className="text-[11.5px] text-wedly-muted">
        {period === "all" && !since
          ? periodRangeLabel(period, today)
          : `${periodRangeLabel(period, today, since)} · 방문접수·조회는 방문접수일, 계약은 계약일 기준`}
      </span>
    </div>
  );
}
