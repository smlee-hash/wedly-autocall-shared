"use client";

// NO.965 1차 DB 「성과」 탭 — 조회·계약 흐름(시안 v2 renderWeeks). 손으로 그린 SVG, 차트 라이브러리 없음.
//  · 위 칸: 조회율(%) 한 줄. 아래 칸: 조회 수·계약 수(건) 두 줄. 가로(날짜·주·달)는 같이 쓰고 세로 축은 칸마다 따로(이중 축 없음).
//  · 일별·주별·월별 탭(onGrain 을 줄 때만): 고른 단위로 점을 묶어 같은 모양으로 그린다. 처음은 주별. 단위를 정하고 묶는 일은 부르는 쪽이 한다(flowPoints).
//  · 칸 한 줄 전체가 누르는 자리(이웃 칸과 빈틈 없음) — 마우스를 올리거나 키보드 초점이 오면 안내선과 설명(방문접수·조회·계약·조회율)이 뜬다.
//    일별로 여러 달을 보면 칸이 손가락보다 좁아지므로, 손가락을 옆으로 밀면 설명이 그 자리의 칸을 따라간다(위아래로 밀면 화면이 움직인다).
//  · 방문접수나 계약이 있는 칸만 점으로 그린다(시안처럼 빈 칸을 0건으로 채우지 않는다). 계약은 계약일이 든 날·주·달에 센다(NO.1001).
//    그래서 방문접수가 0건인 칸(계약만 있는 칸)은 조회율을 정할 수 없어 조회율 원·값은 그리지 않고 조회율 선은 그 칸을 건너뛴다.
//  · 설명 풍선은 띄운 뒤 실제 폭·높이를 재서 자리를 정한다(오른쪽이 모자라면 왼쪽). 폭이 560px 보다 좁으면 차트 아래에 붙이고 이름표를 짧게 쓴다.
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "../ui/cn";
import { ChartTip, type ChartTipLine } from "./ChartTip";
import PerfCard from "./PerfCard";
import { PERF_BG, SERIES } from "./performance-colors";
import { CURRENT_NAME, layoutWeekChart, slotIndexAt, tipPosition, weekSegments, WEEK_CHART, type WeekChartPoint } from "./performance-chart-geometry";
import { formatPct, PERF_GRAINS, type FlowPoint, type PerfGrain } from "./performance-view";
import { useElementWidth } from "./use-element-width";

/** 단위마다 가로 칸이 무엇인지, 무엇을 기준으로 세는지 알리는 설명 */
const GRAIN_NOTE: Record<PerfGrain, string> = {
  day: "가로는 날짜입니다. 방문접수·조회는 방문접수한 날, 계약은 계약일에 셉니다. 위 차트는 그날 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 날짜에 마우스를 올리거나 누르면 그날의 방문접수·조회·계약 건수가 함께 보입니다.",
  week: "가로는 주(월요일 시작)입니다. 방문접수·조회는 방문접수한 주, 계약은 계약일이 든 주에 셉니다. 위 차트는 그 주에 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 주에 마우스를 올리거나 누르면 그 주의 방문접수·조회·계약 건수가 함께 보입니다.",
  month:
    "가로는 달입니다. 방문접수·조회는 방문접수한 달, 계약은 계약일이 든 달에 셉니다. 위 차트는 그 달에 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는 조회된 업체 수와 계약된 업체 수입니다. 달에 마우스를 올리거나 누르면 그 달의 방문접수·조회·계약 건수가 함께 보입니다.",
};

/** 손가락이 옆으로 이만큼(px) 움직여야 「밀기」로 본다 — 누를 때의 떨림은 거른다 */
const SWIPE_START = 6;

function grainLabel(grain: PerfGrain): string {
  return PERF_GRAINS.find((g) => g.key === grain)?.label ?? "";
}

function tipTitle(p: WeekChartPoint, grain: PerfGrain): string {
  return `${p.name}${p.current ? ` · ${CURRENT_NAME[grain]}` : ""}`;
}

function tipLines(p: WeekChartPoint): ChartTipLine[] {
  const { visit, lookup, contract } = p.stats;
  return [
    { key: "visit", label: "방문접수", value: `${visit}건`, markerClass: PERF_BG.visit },
    { key: "lookup", label: "조회 완료", value: `${lookup}건`, markerClass: PERF_BG.lookup },
    { key: "contract", label: "계약", value: `${contract}건`, markerClass: PERF_BG.contract, square: true },
    { key: "rate", label: "조회율", value: formatPct(lookup, visit), markerClass: PERF_BG.rate },
  ];
}

function pointLabel(p: WeekChartPoint): string {
  const { visit, lookup, contract } = p.stats;
  return `${p.name}: 방문접수 ${visit}건, 조회 ${lookup}건, 계약 ${contract}건, 조회율 ${formatPct(lookup, visit)}`;
}

function GridLine({ y, label, left, right }: { y: number; label: string; left: number; right: number }) {
  return (
    <g>
      <line x1={left} x2={right} y1={y} y2={y} className="stroke-wedly-bg-gray" />
      <text x={left - 8} y={y + 4} textAnchor="end" fontSize={11} className="fill-wedly-muted tabular-nums">
        {label}
      </text>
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

function Legend({ grain }: { grain: PerfGrain }) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-3.5 text-[11.5px] text-wedly-t2">
      <span className="inline-flex items-center gap-[5px]">
        <svg width={22} height={10} aria-hidden="true">
          <line x1={1} y1={5} x2={21} y2={5} strokeWidth={2} className={SERIES.rate.stroke} />
          <circle cx={11} cy={5} r={3.5} className={SERIES.rate.fill} />
        </svg>
        조회율 (위)
      </span>
      <span className="inline-flex items-center gap-[5px]">
        <svg width={22} height={10} aria-hidden="true">
          <line x1={1} y1={5} x2={21} y2={5} strokeWidth={2} className={SERIES.lookup.stroke} />
          <circle cx={11} cy={5} r={3.5} className={SERIES.lookup.fill} />
        </svg>
        조회 수 (아래)
      </span>
      <span className="inline-flex items-center gap-[5px]">
        <svg width={22} height={10} aria-hidden="true">
          <line x1={1} y1={5} x2={21} y2={5} strokeWidth={2} className={SERIES.contract.stroke} />
          <rect x={7.5} y={1.5} width={7} height={7} rx={1.5} className={SERIES.contract.fill} />
        </svg>
        계약 수 (아래)
      </span>
      <span className="inline-flex items-center gap-[5px]">
        <DashedLegendIcon />
        {`${CURRENT_NAME[grain]}(아직 조회가 진행 중이라 낮게 보일 수 있음)`}
      </span>
    </div>
  );
}

export default function WeeklyChart({
  points,
  grain = "week",
  onGrain,
}: {
  points: ReadonlyArray<FlowPoint>;
  /** 묶는 단위 — 점을 묶는 일은 부르는 쪽이 한다. 이 차트는 이름·설명·범례를 단위에 맞춰 보여 준다 */
  grain?: PerfGrain;
  /** 주면 머리 줄에 「일별·주별·월별」 탭을 보인다. 안 주면 탭 없이 고른 단위로만 그린다 */
  onGrain?: (grain: PerfGrain) => void;
}) {
  const headingId = useId();
  const tabRefs = useRef<Partial<Record<PerfGrain, HTMLButtonElement | null>>>({});
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  const layout = useMemo(() => layoutWeekChart(points, boxWidth, grain), [points, boxWidth, grain]);
  const [activeStart, setActiveStart] = useState<string | null>(null);
  // 단위가 바뀌면 열려 있던 설명 풍선을 닫는다(같은 start 가 다른 단위에도 있을 수 있어 옛 풍선이 남지 않게)
  const [shownGrain, setShownGrain] = useState(grain);
  if (shownGrain !== grain) {
    setShownGrain(grain);
    setActiveStart(null);
  }
  const active = activeStart === null ? null : (layout.points.find((p) => p.start === activeStart) ?? null);

  const { left, right, rate: P1, counts: P2 } = WEEK_CHART;
  const xEnd = layout.width - right;
  const tipRef = useRef<HTMLDivElement>(null);

  const panelId = `${headingId}-panel`;
  const tabId = (key: PerfGrain) => `${headingId}-tab-${key}`;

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
      <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">{GRAIN_NOTE[grain]}</p>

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
          className="block h-[358px] w-full touch-pan-y touch-pinch-zoom"
          role="group"
          aria-label={`${grainLabel(grain)} 조회율, 조회 수, 계약 수 꺾은선 차트`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          <text x={0} y={WEEK_CHART.rateTitleY} fontSize={12} fontWeight={600} className="fill-wedly-t2">
            조회율
          </text>
          <text x={0} y={WEEK_CHART.countsTitleY} fontSize={12} fontWeight={600} className="fill-wedly-t2">
            조회 수 · 계약 수 (건)
          </text>
          {layout.rateGrid.map((g) => (
            <GridLine key={`r${g.label}`} y={g.y} label={g.label} left={left} right={xEnd} />
          ))}
          {layout.countGrid.map((g, i) => (
            <GridLine key={`c${i}`} y={g.y} label={g.label} left={left} right={xEnd} />
          ))}

          {layout.points.length === 0 ? (
            <text x={layout.width / 2} y={P2.top - 50} textAnchor="middle" fontSize={13} className="fill-wedly-muted">
              이 기간에 방문접수하거나 계약한 업체가 없습니다.
            </text>
          ) : (
            <>
              {/* 주마다 세로 한 줄 전체가 누르는 자리 — 위·아래 칸을 잇는 안내선이 함께 켜진다 */}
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
                    height={P2.top + P2.h - P1.top + 40}
                    className="fill-transparent"
                  />
                  <rect
                    x={left + layout.slot * p.index + 1}
                    y={P1.top - 24}
                    width={Math.max(0, layout.slot - 2)}
                    height={P2.top + P2.h - P1.top + 40}
                    rx={6}
                    strokeWidth={1.5}
                    className="fill-transparent stroke-transparent group-focus-visible:stroke-wedly-accent"
                  />
                  <line
                    data-guide=""
                    x1={p.x}
                    x2={p.x}
                    y1={P1.top - 6}
                    y2={P2.top + P2.h}
                    strokeWidth={1.5}
                    className={cn("stroke-wedly-bd", active?.start === p.start ? "opacity-100" : "opacity-0")}
                  />
                </g>
              ))}

              {/* 선과 점 — 지난 주끼리는 실선, 이번 주로 이어지는 마지막 구간만 점선 */}
              <g className="pointer-events-none">
                {(["rate", "lookup", "contract"] as const).flatMap((series) =>
                  weekSegments(layout.points, series).map((seg) => (
                    <line
                      key={seg.key}
                      data-series={series}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeDasharray={seg.dashed ? "5 4" : undefined}
                      className={SERIES[series].stroke}
                    />
                  )),
                )}
                {layout.points.map((p) => (
                  <g key={p.start} data-point={p.start}>
                    {p.hasVisit && (
                      <circle
                        data-mark="rate"
                        cx={p.x}
                        cy={p.yRate}
                        r={4.5}
                        strokeWidth={2}
                        className={p.current ? cn("fill-white", SERIES.rate.stroke) : cn(SERIES.rate.fill, "stroke-white")}
                      />
                    )}
                    <circle
                      data-mark="lookup"
                      cx={p.x}
                      cy={p.yLookup}
                      r={4.5}
                      strokeWidth={2}
                      className={p.current ? cn("fill-white", SERIES.lookup.stroke) : cn(SERIES.lookup.fill, "stroke-white")}
                    />
                    <rect
                      data-mark="contract"
                      x={p.x - 4.5}
                      y={p.yContract - 4.5}
                      width={9}
                      height={9}
                      rx={2}
                      strokeWidth={2}
                      className={p.current ? cn("fill-white", SERIES.contract.stroke) : cn(SERIES.contract.fill, "stroke-white")}
                    />
                    {layout.showValues && (
                      <>
                        {/* 조회율은 점 위에 적는다. 조회 수·계약 수는 더 높은 점의 숫자를 위로, 낮은 점의 숫자를 아래로 보내 겹치지 않게 한다.
                            계약은 계약일로 세므로(NO.1001) 계약 수가 조회 수보다 많은 묶음이 있다. 같으면 조회 수가 위다. */}
                        {p.hasVisit && (
                          <text x={p.x} y={p.yRate - 10} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-wedly-navy tabular-nums">
                            {formatPct(p.stats.lookup, p.stats.visit)}
                          </text>
                        )}
                        <text x={p.x} y={p.stats.contract > p.stats.lookup ? p.yLookup + 17 : p.yLookup - 10} textAnchor="middle" fontSize={11.5} fontWeight={600} className="fill-wedly-navy tabular-nums">
                          {p.stats.lookup}
                        </text>
                        <text x={p.x} y={p.stats.contract > p.stats.lookup ? p.yContract - 10 : p.yContract + 17} textAnchor="middle" fontSize={11.5} fontWeight={600} className="fill-wedly-navy tabular-nums">
                          {p.stats.contract}
                        </text>
                      </>
                    )}
                  </g>
                ))}
              </g>

              {layout.axisLabels.map((label) => (
                <text key={label.index} x={label.x} y={WEEK_CHART.axisLabelY} textAnchor="middle" fontSize={12} className="fill-wedly-t2">
                  {label.text}
                </text>
              ))}
            </>
          )}
        </svg>

        <div role="status">
          {active && (
            <ChartTip ref={tipRef} title={tipTitle(active, grain)} lines={tipLines(active)} stacked={layout.narrow} />
          )}
        </div>
      </div>

      <Legend grain={grain} />
    </PerfCard>
  );
}
