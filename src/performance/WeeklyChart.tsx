"use client";

// NO.965 1차 DB 「성과」 탭 — 주별 조회·계약 흐름(시안 v2 renderWeeks). 손으로 그린 SVG, 차트 라이브러리 없음.
//  · 위 칸: 조회율(%) 한 줄. 아래 칸: 조회 수·계약 수(건) 두 줄. 가로(주)는 같이 쓰고 세로 축은 칸마다 따로(이중 축 없음).
//  · 주 한 줄 전체가 누르는 자리 — 마우스를 올리거나 키보드 초점이 오면 안내선과 설명(방문접수·조회·계약·조회율)이 뜬다.
//  · 방문접수나 계약이 있는 주만 점으로 그린다(시안처럼 빈 주를 0건 칸으로 채우지 않는다). 계약은 계약일이 든 주에 센다(NO.1001).
//    그래서 방문접수가 0건인 주(계약만 있는 주)는 조회율을 정할 수 없어 조회율 원·값은 그리지 않고 조회율 선은 그 주를 건너뛴다.
//  · 설명 풍선은 띄운 뒤 실제 폭·높이를 재서 자리를 정한다(오른쪽이 모자라면 왼쪽). 폭이 560px 보다 좁으면 차트 아래에 붙이고 이름표를 짧게 쓴다.
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../ui/cn";
import { ChartTip, type ChartTipLine } from "./ChartTip";
import PerfCard from "./PerfCard";
import { PERF_BG, SERIES } from "./performance-colors";
import { layoutWeekChart, tipPosition, weekSegments, WEEK_CHART, type WeekChartPoint } from "./performance-chart-geometry";
import { formatPct, type WeekPoint } from "./performance-view";
import { useElementWidth } from "./use-element-width";

function tipTitle(p: WeekChartPoint): string {
  return `${p.md} 주${p.current ? " · 이번 주" : ""}`;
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
  return `${p.md} 주: 방문접수 ${visit}건, 조회 ${lookup}건, 계약 ${contract}건, 조회율 ${formatPct(lookup, visit)}`;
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

function Legend() {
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
        이번 주(아직 조회가 진행 중이라 낮게 보일 수 있음)
      </span>
    </div>
  );
}

export default function WeeklyChart({ points }: { points: ReadonlyArray<WeekPoint> }) {
  const headingId = useId();
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  const layout = useMemo(() => layoutWeekChart(points, boxWidth), [points, boxWidth]);
  const [activeWeek, setActiveWeek] = useState<string | null>(null);
  const active = activeWeek === null ? null : (layout.points.find((p) => p.weekStart === activeWeek) ?? null);

  const { left, right, rate: P1, counts: P2 } = WEEK_CHART;
  const xEnd = layout.width - right;
  const tipRef = useRef<HTMLDivElement>(null);

  const hide = () => setActiveWeek(null);
  const onColKey = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === "Escape") hide();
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
      <h2 id={headingId} className="text-wedly-section font-bold text-wedly-navy">
        주별 조회·계약 흐름
      </h2>
      <p className="mb-3 mt-0.5 text-[11.5px] text-wedly-muted">
        가로는 주(월요일 시작)입니다. 방문접수·조회는 방문접수한 주, 계약은 계약일이 든 주에 셉니다. 위 차트는 그 주에 방문접수한 업체 중 지금까지 조회된 비율, 아래 차트는
        조회된 업체 수와 계약된 업체 수입니다. 주에 마우스를 올리거나 누르면 그 주의 방문접수·조회·계약 건수가 함께 보입니다.
      </p>

      <div ref={boxRef} className="relative" data-narrow={layout.narrow ? "true" : "false"}>
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="block h-[358px] w-full"
          role="group"
          aria-label="주별 조회율, 조회 수, 계약 수 꺾은선 차트"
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
                  key={p.weekStart}
                  data-week={p.weekStart}
                  tabIndex={0}
                  role="button"
                  aria-label={pointLabel(p)}
                  aria-pressed={active?.weekStart === p.weekStart}
                  className="group cursor-pointer outline-none"
                  onMouseEnter={() => setActiveWeek(p.weekStart)}
                  onMouseLeave={hide}
                  onFocus={() => setActiveWeek(p.weekStart)}
                  onBlur={hide}
                  onClick={() => setActiveWeek(p.weekStart)}
                  onKeyDown={onColKey}
                >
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
                    className={cn("stroke-wedly-bd", active?.weekStart === p.weekStart ? "opacity-100" : "opacity-0")}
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
                  <g key={p.weekStart} data-point={p.weekStart}>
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
                        {/* 조회율·조회 수는 점 위, 계약 수는 점 아래에 적어 두 선의 숫자가 겹치지 않게 한다 */}
                        {p.hasVisit && (
                          <text x={p.x} y={p.yRate - 10} textAnchor="middle" fontSize={12} fontWeight={700} className="fill-wedly-navy tabular-nums">
                            {formatPct(p.stats.lookup, p.stats.visit)}
                          </text>
                        )}
                        <text x={p.x} y={p.yLookup - 10} textAnchor="middle" fontSize={11.5} fontWeight={600} className="fill-wedly-navy tabular-nums">
                          {p.stats.lookup}
                        </text>
                        <text x={p.x} y={p.yContract + 17} textAnchor="middle" fontSize={11.5} fontWeight={600} className="fill-wedly-navy tabular-nums">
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
            <ChartTip ref={tipRef} title={tipTitle(active)} lines={tipLines(active)} stacked={layout.narrow} />
          )}
        </div>
      </div>

      <Legend />
    </PerfCard>
  );
}
