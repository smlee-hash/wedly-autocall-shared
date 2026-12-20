"use client";

// NO.965·NO.1007 1차 DB 「성과」 탭 — 조회·계약 흐름(승인 시안 no1007-flow-chart.html 「바꾼 모습」). 손으로 그린 SVG, 차트 라이브러리 없음.
//  · 위 칸: 조회율(%) — 옅어지는 면 + 2px 선(방문접수 0건인 칸에서 끊는다). 아래 칸: 방문접수 막대 + 조회 선(청록) + 계약 선(파랑)과 건수 숫자.
//    가로(날짜·주·달)는 같이 쓰고 세로 축은 칸마다 따로(이중 축 없음). 칸 머리에 칸별 범례(조회율 / 방문접수·조회·계약·단위)를 그린다.
//  · 일별·주별·월별 탭(onGrain 을 줄 때만): 고른 단위로 점을 묶어 같은 모양으로 그린다. 처음은 주별. 단위를 정하고 묶는 일은 부르는 쪽이 한다(flowPoints).
//    일별에서 onRange 를 주면 머리 줄 아래에 「최근 7일·14일·30일·전체」 범위 단추를 보인다(영업일로 거르는 일도 부르는 쪽이 한다).
//    average 를 주면 설명글 아래에 한 칸(하루·주·달) 평균 띠를 보인다(계산은 부르는 쪽 flowAverage).
//  · 칸 한 줄 전체가 누르는 자리(이웃 칸과 빈틈 없음) — 마우스를 올리거나 키보드 초점이 오면 칸이 옅게 칠해지고 설명(방문접수·조회·계약·조회율)이 뜬다.
//    일별로 여러 달을 보면 칸이 손가락보다 좁아지므로, 손가락을 옆으로 밀면 설명이 그 자리의 칸을 따라간다(위아래로 밀면 화면이 움직인다).
//  · 방문접수·조회·계약이 있는 칸만 그린다(빈 칸을 0건으로 채우지 않는다). 계약은 계약일이 든 날·주·달에 센다(NO.1001).
//    조회는 택스봇에서 조회한 날·주·달에 센다(NO.1012 — 방문접수보다 먼저 조회했으면 방문접수한 칸, 조회일을 모르면 방문접수한 칸).
//    그래서 방문접수가 0건인 칸(조회·계약만 있는 칸)은 막대·조회율 점·값을 그리지 않고 조회율 선과 면은 그 칸에서 끊는다.
//    조회율은 칸마다 그 칸 조회 ÷ 그 칸 방문접수라 100% 를 넘을 수 있다 — 점·선은 100% 높이에 붙이고 숫자는 그대로 적는다.
//    계약일을 모르는 계약은 그리지 않고(undatedContracts) 그 건수를 설명글에 알린다.
//    조회율(점·선·숫자·설명·평균)은 칸마다의 rateBase 로 낸다 — 방문접수한 다음 영업일이 오기 전인 접수는 분모·분자에서 뺀다(NO.1033).
//    막대·건수는 그대로 다 센다. 그래서 방문접수가 있어도 다음 영업일 전 접수뿐인 칸은 조회율 점이 없다(hasRate).
//  · 숫자(조회율·건수)와 가로 이름표를 적을 자리는 performance-chart-labels.ts 가 고른다(겹치지 않게, 좁으면 마지막 칸부터 거꾸로 건너뛰며).
//  · 설명 풍선은 띄운 뒤 실제 폭·높이를 재서 자리를 정한다(오른쪽이 모자라면 왼쪽). 폭이 560px 보다 좁으면 차트 아래에 붙이고 이름표를 짧게 쓴다.
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "../ui/cn";
import { ChartTip, type ChartTipLine } from "./ChartTip";
import PerfCard from "./PerfCard";
import { PerfChip } from "./PerfChip";
import { PERF_BG, SERIES } from "./performance-colors";
import type { CountKey } from "./performance-chart-labels";
import { CURRENT_NAME, layoutWeekChart, rateRuns, slotIndexAt, tipPosition, weekSegments, WEEK_CHART, type WeekChartPoint } from "./performance-chart-geometry";
import { formatPct, PERF_DAY_RANGES, PERF_GRAINS, rateExcludedNote, type FlowAverage, type FlowPoint, type PerfDayRange, type PerfGrain } from "./performance-view";
import { useElementWidth } from "./use-element-width";

/** 방문접수·조회는 어느 날·주·달에 세는지, 계약은 어느 날·주·달에 세는지 */
const GRAIN_UNIT: Record<PerfGrain, string> = { day: "날", week: "주", month: "달" };
const GRAIN_THIS: Record<PerfGrain, string> = { day: "그날", week: "그 주", month: "그 달" };
const GRAIN_CONTRACT: Record<PerfGrain, string> = { day: "계약은 계약일", week: "계약은 계약일이 든 주", month: "계약은 계약일이 든 달" };

/**
 * 단위마다 무엇을 기준으로 세는지 알리는 설명 — 범위 단추(onRange)가 있는 일별에서만 최근 7일·14일·30일 안내를 붙인다.
 * 조회는 조회한 날 칸에 세므로(NO.1012) 칸 조회율·평균 조회율이 무엇인지, 카드·표의 조회(방문접수한 업체 중 조회된 곳)와 어떻게 다른지 함께 알린다.
 */
function grainNote(grain: PerfGrain, withRange: boolean): string {
  const range = grain === "day" && withRange ? "(최근 7일·14일·30일도 영업일로 셉니다)" : "";
  const unit = GRAIN_UNIT[grain];
  const self = GRAIN_THIS[grain];
  return (
    `주말·공휴일 제외${range} · 방문접수는 방문접수한 ${unit}, 조회는 조회한 ${unit}(방문접수보다 먼저 조회했으면 방문접수한 ${unit}), ${GRAIN_CONTRACT[grain]} 기준입니다. ` +
    `조회율은 ${self} 조회 ÷ ${self} 방문접수라 100%를 넘을 수 있고, ${AVERAGE_TITLE[grain]} 조회율도 같은 방식입니다. ` +
    `${RATE_DUE_RULE} ` +
    "위쪽 카드와 아래쪽 표는 이 기간에 방문접수한 업체 중 조회된 곳을 세고, 주말·공휴일도 들어 있습니다."
  );
}

/** 조회율에서 빼는 접수의 규칙(NO.1033) — 방문은 보통 다음 영업일에 가므로 그 전에는 조회율에 넣지 않는다 */
const RATE_DUE_RULE = "방문접수한 다음 영업일이 오기 전(금요일 접수는 월요일 전)에는 그 접수를 조회율에서 뺍니다.";

/** 계약일을 몰라 그래프에 넣지 않은 계약이 있을 때 설명글 아래에 붙이는 글 */
function undatedContractNote(count: number): string {
  return `계약일을 모르는 계약 ${count}건은 그래프에 넣지 않았습니다(위쪽 카드에는 셉니다).`;
}

/** 칸이 하나도 없을 때 문구 — 좁은 배치에서는 두 줄로 나눠 그린다(합치면 같은 문장) */
const EMPTY_HEAD = "이 기간의 영업일에 ";
const EMPTY_TAIL = "방문접수·조회·계약한 업체가 없습니다.";

/** 손가락이 옆으로 이만큼(px) 움직여야 「밀기」로 본다 — 누를 때의 떨림은 거른다 */
const SWIPE_START = 6;

/** 건수 숫자 글자 — 방문접수는 보조 글자색(500), 조회·계약은 진한 자기 색(700) */
const COUNT_TEXT: Record<CountKey, { weight: number; fill: string }> = {
  visit: { weight: 500, fill: "fill-wedly-t2" },
  lookup: { weight: 700, fill: "fill-wedly-teal-ink" },
  contract: { weight: 700, fill: "fill-wedly-accent-ink" },
};

/** 숫자 글자를 흰 테두리로 감싸 선·점 위에서도 읽히게 한다 */
const HALO = "[paint-order:stroke] stroke-white";

/** 평균 띠 제목·작은 글 */
const AVERAGE_TITLE: Record<PerfGrain, string> = { day: "하루 평균", week: "주 평균", month: "월 평균" };
const AVERAGE_WITHOUT: Record<PerfGrain, string> = {
  day: "오늘 제외 · 0건인 날 포함",
  week: "이번 주 제외 · 0건인 주 포함",
  month: "이번 달 제외 · 0건인 달 포함",
};

/** 평균 옆 작은 글 — 무엇을 빼고 냈는지. 기간이 가운데를 자른 주·달은 빼고, 그런 칸뿐이면 그 값으로 냈다고 적는다 */
function averageNote(average: FlowAverage, grain: PerfGrain): string {
  if (!average.withoutCurrent) return "아직 진행 중";
  const unit = grain === "month" ? "달" : "주";
  if (average.cut === "only") return `온전한 ${unit}${grain === "month" ? "이" : "가"} 없어 일부만 든 ${unit}로 계산`;
  if (average.cut === "dropped") return `이번 ${unit}·일부만 든 ${unit} 제외 · 0건인 ${unit} 포함`;
  return AVERAGE_WITHOUT[grain];
}

function grainLabel(grain: PerfGrain): string {
  return PERF_GRAINS.find((g) => g.key === grain)?.label ?? "";
}

function tipTitle(p: WeekChartPoint, grain: PerfGrain): string {
  return `${p.name}${p.current ? ` · ${CURRENT_NAME[grain]}` : ""}`;
}

/** 설명 풍선의 작은 설명 글 — 칸 조회율이 무엇인지, 다음 영업일 전이라 조회율에서 뺀 접수 건수, 조회일을 몰라 방문접수한 칸에 센 조회가 있으면 그 건수 */
function tipNotes(p: WeekChartPoint, grain: PerfGrain): string[] {
  const unit = GRAIN_UNIT[grain];
  const notes = p.hasRate ? [`조회율 = 이 ${unit} 조회 ÷ 이 ${unit} 방문접수 — 앞서 방문접수한 업체의 조회도 들어가 100%를 넘을 수 있습니다.`] : [];
  if (p.rateBase.excluded > 0) notes.push(`조회율은 ${rateExcludedNote(p.rateBase.excluded)} — 방문접수한 다음 영업일부터 셉니다.`);
  if (p.lookupUndated > 0) notes.push(`조회일을 모르는 ${p.lookupUndated}건은 방문접수한 ${unit}에 셌습니다.`);
  return notes;
}

function tipLines(p: WeekChartPoint): ChartTipLine[] {
  const { visit, lookup, contract } = p.stats;
  return [
    { key: "visit", label: "방문접수", value: `${visit}건`, markerClass: PERF_BG.visit },
    { key: "lookup", label: "조회 완료", value: `${lookup}건`, markerClass: PERF_BG.lookup },
    { key: "contract", label: "계약", value: `${contract}건`, markerClass: PERF_BG.contract, square: true },
    { key: "rate", label: "조회율", value: formatPct(p.rateBase.lookup, p.rateBase.visit), markerClass: PERF_BG.rate },
  ];
}

function pointLabel(p: WeekChartPoint): string {
  const { visit, lookup, contract } = p.stats;
  return `${p.name}: 방문접수 ${visit}건, 조회 ${lookup}건, 계약 ${contract}건, 조회율 ${formatPct(p.rateBase.lookup, p.rateBase.visit)}`;
}

/** 방문접수 막대 윤곽 — 윗모서리만 둥글다(반지름 4px, 폭의 절반·막대 높이 이하). 아래는 열어 둔다(칸 바닥선이 닫는다) */
function barPath(x: number, w: number, y: number, base: number): string {
  const r = Math.max(0, Math.min(4, w / 2, base - y));
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${base}`;
}

function GridLine({ y, label, zero, left, right }: { y: number; label: string; zero: boolean; left: number; right: number }) {
  return (
    <g>
      <line x1={left} x2={right} y1={y} y2={y} strokeWidth={zero ? 1.5 : 1} className="stroke-wedly-bg-gray" />
      <text x={left - 8} y={y + 4} textAnchor="end" fontSize={10.5} className="fill-wedly-muted tabular-nums opacity-80">
        {label}
      </text>
    </g>
  );
}

/** 칸 머리 범례(차트 안) — 위 칸은 조회율, 아래 칸은 방문접수·조회·계약·단위 */
function ChartLegends() {
  const { left, rateTitleY, countsTitleY } = WEEK_CHART;
  return (
    <g className="pointer-events-none">
      <g transform={`translate(${left} ${rateTitleY})`} fontSize={12} fontWeight={600} className="fill-wedly-navy">
        <line x1={0} x2={16} y1={-4} y2={-4} strokeWidth={2} className={SERIES.rate.stroke} />
        <circle cx={8} cy={-4} r={3.5} className={SERIES.rate.fill} />
        <text x={22}>조회율</text>
      </g>
      <g transform={`translate(${left} ${countsTitleY})`} fontSize={12} fontWeight={600} className="fill-wedly-navy">
        <rect x={0} y={-9} width={10} height={10} rx={2.5} className="fill-wedly-bg-blue stroke-wedly-bd-blue" />
        <text x={16}>방문접수</text>
        <g transform="translate(76 0)">
          <line x1={0} x2={16} y1={-4} y2={-4} strokeWidth={2} className={SERIES.lookup.stroke} />
          <circle cx={8} cy={-4} r={4} className={SERIES.lookup.fill} />
          <text x={22}>조회</text>
        </g>
        <g transform="translate(134 0)">
          <line x1={0} x2={16} y1={-4} y2={-4} strokeWidth={3} className={SERIES.contract.stroke} />
          <rect x={3.5} y={-8.5} width={9} height={9} rx={2} className={SERIES.contract.fill} />
          <text x={22}>계약</text>
        </g>
        <text x={190} fontSize={11} fontWeight={400} className="fill-wedly-muted">
          단위: 건
        </text>
      </g>
    </g>
  );
}

function DashedLegendIcon() {
  return (
    <svg width={22} height={10} aria-hidden="true">
      <line x1={1} y1={5} x2={21} y2={5} strokeWidth={2} strokeDasharray="4 3" className="stroke-wedly-t2" />
    </svg>
  );
}

/** 차트 아래 범례 — 점선(현재 칸으로 이어지는 구간) 하나만 남긴다. 나머지는 칸 머리 범례가 맡는다 */
function Legend({ grain }: { grain: PerfGrain }) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-3.5 text-[11.5px] text-wedly-t2">
      <span className="inline-flex items-center gap-[5px]">
        <DashedLegendIcon />
        {`${CURRENT_NAME[grain]}(아직 조회가 진행 중이라 낮게 보일 수 있음)`}
      </span>
    </div>
  );
}

/** 평균 건수 글자 — 소수 한 자리. 드문 계약(0.1건 미만)은 「0.0건」이 되지 않게 두 자리까지, 그보다 작으면 「0.01건 미만」으로 적는다 */
function averageCount(v: number): string {
  if (v > 0 && v < 0.005) return "0.01건 미만";
  return `${v.toFixed(v > 0 && v < 0.1 ? 2 : 1)}건`;
}

/** 한 칸(하루·주·달) 평균 띠 — 넓으면 한 줄, 좁으면 값 네 개를 두 칸 두 줄로 */
function AverageStrip({ average, grain, narrow }: { average: FlowAverage; grain: PerfGrain; narrow: boolean }) {
  const rows = [
    { key: "visit", label: "방문접수", value: averageCount(average.visit), markerClass: PERF_BG.visit, square: false },
    { key: "lookup", label: "조회", value: averageCount(average.lookup), markerClass: PERF_BG.lookup, square: false },
    { key: "contract", label: "계약", value: averageCount(average.contract), markerClass: PERF_BG.contract, square: true },
    { key: "rate", label: "조회율", value: average.rate === null ? "—" : `${average.rate.toFixed(1)}%`, markerClass: PERF_BG.rate, square: false },
  ];
  return (
    <div data-flow-average="" className={cn("mb-3 rounded-lg bg-wedly-bg-gray px-3 py-2", narrow ? "grid gap-y-2" : "flex flex-wrap items-center gap-x-6 gap-y-1.5")}>
      <div className={cn("flex gap-x-2", narrow ? "flex-col gap-y-0.5" : "items-baseline")}>
        <span className="text-[12px] font-semibold text-wedly-navy">{AVERAGE_TITLE[grain]}</span>
        <span className="text-[11px] text-wedly-muted">{averageNote(average, grain)}</span>
        {average.rateExcluded > 0 && (
          <span data-perf-note="rate-excluded" className="text-[11px] tabular-nums text-wedly-muted">
            {`조회율은 ${rateExcludedNote(average.rateExcluded)}`}
          </span>
        )}
      </div>
      <dl className={narrow ? "grid grid-cols-2 gap-x-4 gap-y-1.5" : "flex flex-wrap items-center gap-x-5 gap-y-1"}>
        {rows.map((r) => (
          <div key={r.key} data-average={r.key} className={cn("flex min-w-0 items-center gap-1.5", narrow && "justify-between")}>
            <dt className="inline-flex items-center gap-1.5 text-[12px] text-wedly-t2">
              <i aria-hidden="true" className={cn("inline-block shrink-0", r.square ? "size-2 rounded-[2px]" : "size-[9px] rounded-[3px]", r.markerClass)} />
              {r.label}
            </dt>
            <dd className="text-[13px] font-bold tabular-nums text-wedly-navy">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function WeeklyChart({
  points,
  grain = "week",
  onGrain,
  range,
  onRange,
  average,
  undatedContracts = 0,
}: {
  points: ReadonlyArray<FlowPoint>;
  /** 묶는 단위 — 점을 묶는 일은 부르는 쪽이 한다. 이 차트는 이름·설명·범례를 단위에 맞춰 보여 준다 */
  grain?: PerfGrain;
  /** 주면 머리 줄에 「일별·주별·월별」 탭을 보인다. 안 주면 탭 없이 고른 단위로만 그린다 */
  onGrain?: (grain: PerfGrain) => void;
  /** 일별에서 고른 범위(최근 7일·14일·30일·전체) — 거르는 일은 부르는 쪽이 한다. 이 차트는 단추의 눌림만 보여 준다 */
  range?: PerfDayRange;
  /** 주면 일별일 때 머리 줄 아래에 범위 단추를 보인다 */
  onRange?: (next: PerfDayRange) => void;
  /** 주면(null 이 아니면) 설명글 아래에 한 칸 평균 띠를 보인다 */
  average?: FlowAverage | null;
  /** 계약일을 몰라 그래프에 넣지 않은 계약 수(NO.1012) — 0 보다 크면 설명글 아래에 알린다 */
  undatedContracts?: number;
}) {
  const headingId = useId();
  const tabRefs = useRef<Partial<Record<PerfGrain, HTMLButtonElement | null>>>({});
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  // 숫자 자리 고르기(후보 최대 7×5×5 조합)까지 이 안에서 끝낸다 — 폭·점이 바뀔 때만 다시 계산
  const layout = useMemo(() => layoutWeekChart(points, boxWidth, grain), [points, boxWidth, grain]);
  const [activeStart, setActiveStart] = useState<string | null>(null);
  // 단위·점(범위·기간·영업자)이 바뀌면 열려 있던 설명 풍선을 닫는다 — 같은 start 가 남아 있어도, 밀어서 띄운 것이어도 옛 풍선이 남지 않게
  const [shown, setShown] = useState({ grain, points });
  if (shown.grain !== grain || shown.points !== points) {
    setShown({ grain, points });
    setActiveStart(null);
  }
  const active = activeStart === null ? null : (layout.points.find((p) => p.start === activeStart) ?? null);

  const { left, right, rate: P1, counts: P2 } = WEEK_CHART;
  const xEnd = layout.width - right;
  const rateBase = P1.top + P1.h;
  const countsBase = P2.top + P2.h;
  const tipRef = useRef<HTMLDivElement>(null);

  const panelId = `${headingId}-panel`;
  const tabId = (key: PerfGrain) => `${headingId}-tab-${key}`;
  // url(#…) 에 쓰는 이름 — useId 의 콜론·꺾쇠 같은 글자는 빼서 어느 React 판에서도 안전하게 한다
  const areaId = `perf-area-${headingId.replace(/[^A-Za-z0-9_-]/g, "")}`;

  const hide = () => setActiveStart(null);
  const onColKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Escape") hide();
  };
  // 손가락(펜)으로 옆으로 밀기 — 위아래보다 옆으로 더 움직였을 때만 시작한다. 마우스는 칸마다의 onMouseEnter 가 맡는다
  const swipe = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    swipe.current = e.pointerType === "mouse" ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, moving: false };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const from = swipe.current;
    if (!from || from.id !== e.pointerId) return;
    if (!from.moving) {
      const dx = Math.abs(e.clientX - from.x);
      if (dx < SWIPE_START || dx <= Math.abs(e.clientY - from.y)) return;
      from.moving = true;
    }
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    const index = slotIndexAt(layout, ((e.clientX - box.left) / box.width) * layout.width);
    if (index >= 0) setActiveStart(layout.points[index].start);
  };
  const endSwipe = () => {
    swipe.current = null;
  };
  // WAI-ARIA 탭 패턴 — 왼쪽·오른쪽 화살표(끝에서 반대쪽으로 돈다)·Home·End 로 탭을 고르고 그 탭에 초점을 옮긴다
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = PERF_GRAINS.length - 1;
    let next: number;
    if (e.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (e.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    const key = PERF_GRAINS[next].key;
    onGrain?.(key);
    tabRefs.current[key]?.focus();
  };

  // 넓은 배치의 설명 풍선 — 띄운 직후(화면에 그려지기 전) 실제 폭·높이를 재서 자리를 정한다(시안 show()).
  // 좁은 배치에서는 차트 아래에 붙으므로 직접 정한 자리를 비운다.
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    if (layout.narrow || !active) {
      el.style.left = "";
      el.style.top = "";
      return;
    }
    const pos = tipPosition({
      pointX: active.x,
      boxWidth: layout.width,
      boxHeight: layout.height,
      tipWidth: el.offsetWidth,
      tipHeight: el.offsetHeight,
    });
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
  }, [active, layout.narrow, layout.width, layout.height]);

  const big = layout.big;
  const areas = rateRuns(layout.points);
  const emptyX = layout.width / 2;
  const emptyY = P1.top + P1.h / 2 + 4;

  return (
    <PerfCard role="region" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-wedly-section font-bold text-wedly-navy">
          조회·계약 흐름
        </h2>
        {onGrain && (
          <div role="tablist" aria-label="묶는 단위" className="inline-flex rounded-lg border border-wedly-bd bg-wedly-bg-gray p-0.5">
            {PERF_GRAINS.map((g, i) => {
              const selected = g.key === grain;
              return (
                <button
                  key={g.key}
                  ref={(el) => {
                    tabRefs.current[g.key] = el;
                  }}
                  type="button"
                  role="tab"
                  id={tabId(g.key)}
                  aria-selected={selected}
                  aria-controls={panelId}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onGrain(g.key)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={cn(
                    "cursor-pointer rounded-md px-3 py-1 text-[12px] font-semibold transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                    selected ? "bg-wedly-navy text-white" : "text-wedly-t2 hover:text-wedly-navy",
                  )}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {grain === "day" && onRange && (
        <div role="group" aria-label="일별 범위" className="mt-2.5 flex flex-wrap items-center gap-2">
          {PERF_DAY_RANGES.map((r) => (
            <PerfChip key={r.key} pressed={r.key === range} onClick={() => onRange(r.key)}>
              {r.label}
            </PerfChip>
          ))}
        </div>
      )}
      <p className="mb-3 mt-2 text-[11.5px] text-wedly-muted">{grainNote(grain, onRange !== undefined)}</p>
      {undatedContracts > 0 && (
        <p data-flow-note="undated-contract" className="-mt-2 mb-3 text-[11.5px] text-wedly-muted">
          {undatedContractNote(undatedContracts)}
        </p>
      )}
      {average && <AverageStrip average={average} grain={grain} narrow={layout.narrow} />}

      <div
        ref={boxRef}
        className="relative"
        data-narrow={layout.narrow ? "true" : "false"}
        id={onGrain ? panelId : undefined}
        role={onGrain ? "tabpanel" : undefined}
        aria-labelledby={onGrain ? tabId(grain) : undefined}
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="block h-[420px] w-full touch-pan-y touch-pinch-zoom"
          role="group"
          aria-label={`${grainLabel(grain)} 조회율, 방문접수, 조회, 계약 차트`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          {layout.rateGrid.map((g) => (
            <GridLine key={`r${g.label}`} y={g.y} label={g.label} zero={g.zero} left={left} right={xEnd} />
          ))}
          {layout.countGrid.map((g, i) => (
            <GridLine key={`c${i}`} y={g.y} label={g.label} zero={g.zero} left={left} right={xEnd} />
          ))}

          {layout.points.length === 0 ? (
            <text
              x={emptyX}
              y={emptyY}
              textAnchor="middle"
              fontSize={13}
              strokeWidth={4}
              strokeLinejoin="round"
              className={cn("fill-wedly-muted", HALO)}
            >
              {layout.narrow ? (
                <>
                  <tspan x={emptyX} dy={-9}>
                    {EMPTY_HEAD}
                  </tspan>
                  <tspan x={emptyX} dy={18}>
                    {EMPTY_TAIL}
                  </tspan>
                </>
              ) : (
                `${EMPTY_HEAD}${EMPTY_TAIL}`
              )}
            </text>
          ) : (
            <>
              {/* 칸마다 세로 한 줄 전체가 누르는 자리 — 눌린 칸은 위 칸 머리부터 아래 칸 바닥까지 옅게 칠해진다(막대·선보다 뒤에 깔린다) */}
              {layout.points.map((p) => (
                <g
                  key={p.start}
                  data-slot={p.start}
                  tabIndex={0}
                  role="button"
                  aria-label={pointLabel(p)}
                  aria-pressed={active?.start === p.start}
                  className="group cursor-pointer outline-none"
                  onMouseEnter={() => setActiveStart(p.start)}
                  onMouseLeave={hide}
                  onFocus={() => setActiveStart(p.start)}
                  onBlur={hide}
                  onClick={() => setActiveStart(p.start)}
                  onKeyDown={onColKey}
                >
                  <rect
                    data-hit=""
                    x={left + layout.slot * p.index}
                    y={P1.top - 24}
                    width={layout.slot}
                    height={countsBase - P1.top + 40}
                    className="fill-transparent"
                  />
                  <rect
                    data-guide=""
                    x={left + layout.slot * p.index}
                    y={P1.top - 8}
                    width={layout.slot}
                    height={countsBase - P1.top + 8}
                    rx={4}
                    fillOpacity={0.55}
                    className={cn("fill-wedly-bg-gray", active?.start === p.start ? "opacity-100" : "opacity-0")}
                  />
                  <rect
                    x={left + layout.slot * p.index + 1}
                    y={P1.top - 24}
                    width={Math.max(0, layout.slot - 2)}
                    height={countsBase - P1.top + 40}
                    rx={6}
                    strokeWidth={1.5}
                    className="fill-transparent stroke-transparent group-focus-visible:stroke-wedly-accent"
                  />
                </g>
              ))}

              <g className="pointer-events-none">
                {/* 조회율 면 — 방문접수가 이어진 묶음마다 위에서 아래로 옅어지는 남색(방문접수 0건인 칸에서 끊는다) */}
                <defs>
                  <linearGradient id={areaId} gradientUnits="userSpaceOnUse" x1={0} y1={P1.top} x2={0} y2={rateBase}>
                    <stop offset={0} stopOpacity={0.16} className="[stop-color:var(--color-wedly-navy)]" />
                    <stop offset={1} stopOpacity={0.02} className="[stop-color:var(--color-wedly-navy)]" />
                  </linearGradient>
                </defs>
                {areas.map((run) => (
                  <path
                    key={`area-${run[0].start}`}
                    data-area=""
                    d={`M${run[0].x} ${rateBase}${run.map((p) => `L${p.x} ${p.yRate}`).join("")}L${run[run.length - 1].x} ${rateBase}Z`}
                    fill={`url(#${areaId})`}
                  />
                ))}
                {/* 조회율 선 */}
                {weekSegments(layout.points, "rate").map((seg) => (
                  <line
                    key={seg.key}
                    data-series="rate"
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeDasharray={seg.dashed ? "5 4" : undefined}
                    className={SERIES.rate.stroke}
                  />
                ))}
                {/* 방문접수 막대 — 방문접수 0건인 칸은 그리지 않는다. 현재 칸은 흰 속 + 테두리(큰 칸은 점선, 좁은 칸은 실선) */}
                {layout.points.map((p) => {
                  if (!p.hasVisit) return null;
                  const w = Math.max(3, Math.min(44, layout.slot * 0.62));
                  return (
                    <path
                      key={`visit-${p.start}`}
                      data-mark="visit"
                      d={barPath(p.x - w / 2, w, p.yVisit, countsBase)}
                      strokeWidth={big ? 1.5 : 1}
                      strokeDasharray={p.current && big ? "4 3" : undefined}
                      className={p.current ? "fill-white stroke-wedly-bd-blue" : "fill-wedly-bg-blue"}
                    />
                  );
                })}
                {/* 조회 선(청록)·계약 선(파랑) — 현재 칸으로 이어지는 마지막 구간만 점선 */}
                {weekSegments(layout.points, "lookup").map((seg) => (
                  <line
                    key={seg.key}
                    data-series="lookup"
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeDasharray={seg.dashed ? "5 4" : undefined}
                    className={SERIES.lookup.stroke}
                  />
                ))}
                {weekSegments(layout.points, "contract").map((seg) => (
                  <line
                    key={seg.key}
                    data-series="contract"
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeDasharray={seg.dashed ? "5 4" : undefined}
                    className={SERIES.contract.stroke}
                  />
                ))}
                {/* 점과 숫자 — 칸이 좁으면(16px 미만) 현재 칸에만 작은 점(조회율 점은 조회율이 있는 마지막 칸에). 현재 칸은 흰 속 + 자기 색 테두리, 나머지는 자기 색 + 흰 테두리 */}
                {layout.points.map((p) => {
                  const dots = big || p.current;
                  const rateDot = big || p.index === layout.rateTail;
                  const side = big ? 9 : 6;
                  const edge = p.current ? 2 : 1.5;
                  return (
                    <g key={p.start} data-point={p.start}>
                      {rateDot && p.hasRate && (
                        <circle
                          data-mark="rate"
                          cx={p.x}
                          cy={p.yRate}
                          r={big ? 3.5 : 3}
                          strokeWidth={edge}
                          className={p.current ? cn("fill-white", SERIES.rate.stroke) : cn(SERIES.rate.fill, "stroke-white")}
                        />
                      )}
                      {dots && (
                        <circle
                          data-mark="lookup"
                          cx={p.x}
                          cy={p.yLookup}
                          r={big ? 4 : 3}
                          strokeWidth={edge}
                          className={p.current ? cn("fill-white", SERIES.lookup.stroke) : cn(SERIES.lookup.fill, "stroke-white")}
                        />
                      )}
                      {dots && (
                        <rect
                          data-mark="contract"
                          x={p.x - side / 2}
                          y={p.yContract - side / 2}
                          width={side}
                          height={side}
                          rx={2}
                          strokeWidth={edge}
                          className={p.current ? cn("fill-white", SERIES.contract.stroke) : cn(SERIES.contract.fill, "stroke-white")}
                        />
                      )}
                      {p.rateText && (
                        <text
                          data-value="rate"
                          x={p.x}
                          y={p.rateText.y}
                          textAnchor={p.rateText.anchor}
                          fontSize={11}
                          fontWeight={600}
                          strokeWidth={3}
                          strokeLinejoin="round"
                          className={cn("fill-wedly-navy tabular-nums", HALO)}
                        >
                          {p.rateText.text}
                        </text>
                      )}
                      {p.countTexts.map((t) => (
                        <text
                          key={t.key}
                          data-value={t.key}
                          x={p.x}
                          y={t.y + 4}
                          textAnchor="middle"
                          fontSize={11}
                          fontWeight={COUNT_TEXT[t.key].weight}
                          strokeWidth={3}
                          strokeLinejoin="round"
                          className={cn(COUNT_TEXT[t.key].fill, "tabular-nums", HALO)}
                        >
                          {p.stats[t.key]}
                        </text>
                      ))}
                    </g>
                  );
                })}
              </g>
            </>
          )}

          <ChartLegends />

          {layout.axisLabels.map((label) => (
            <text
              key={label.index}
              data-axis={label.current ? "current" : ""}
              x={label.x}
              y={WEEK_CHART.axisLabelY}
              textAnchor="middle"
              fontSize={11}
              fontWeight={label.current ? 600 : 400}
              className={label.current ? "fill-wedly-navy" : "fill-wedly-muted"}
            >
              {label.text}
            </text>
          ))}
        </svg>

        <div role="status">
          {active && (
            <ChartTip ref={tipRef} title={tipTitle(active, grain)} lines={tipLines(active)} notes={tipNotes(active, grain)} stacked={layout.narrow} />
          )}
        </div>
      </div>

      <Legend grain={grain} />
    </PerfCard>
  );
}
