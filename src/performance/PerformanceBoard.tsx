"use client";

// NO.965 「성과」 탭 — 자료를 받은 뒤의 화면 본체(시안 v2 render()).
// 상태 네 가지(기간·영업자·업체 표 거르기·펼친 영업자)와 열린 진행 기록 창을 여기서 쥐고,
// 모든 숫자는 받은 줄(data.rows)을 이 안에서 집계해 만든다.
//   기간 → periodRows → (영업자 고르면) baseRows → KPI·깔때기·도넛·주별 흐름·업체 표
//   영업자별 성과는 기간만 적용한다(영업자를 골라도 다른 영업자 줄이 사라지지 않게 — 시안과 같음).
// 앱마다 다른 것은 받아 쓴다: 영업자 고르기 칸(`Select`)과 진행 기록 창(`renderDrawer` — ERP 만 준다).
// 창을 안 주면 업체 줄은 눌리지 않는 읽기 전용이다.
import { Fragment, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { AutocallSelect } from "../settings/types";
import type { VisitPerformanceData, VisitPerformanceRow } from "./types";
import ContractDonut from "./ContractDonut";
import PerformanceFunnel from "./PerformanceFunnel";
import PerformanceKpis from "./PerformanceKpis";
import PerformanceTable from "./PerformanceTable";
import PerformanceToolbar from "./PerformanceToolbar";
import RepBreakdown from "./RepBreakdown";
import WeeklyChart from "./WeeklyChart";
import {
  computeStats,
  groupByRep,
  inPeriod,
  kstToday,
  repOptions,
  weeklyPoints,
  type PerfPeriod,
  type PerfTableFilter,
} from "./performance-view";

type OpenedRow = { row: VisitPerformanceRow; trigger: HTMLElement };

/** 진행 기록 창을 그릴 때 앱에 넘기는 값 — ERP 는 PrimaryHistoryDrawer(variant="side")에 그대로 옮긴다. */
export interface PerformanceDrawerProps {
  /** 누른 업체 줄(id·업체 이름·사업장 주소·통합 협업 연결 여부) */
  row: VisitPerformanceRow;
  /** 창 맨 아래 안내(DRAWER_FOOTNOTE) */
  footnote: string;
  /** 업체 이름 아래 줄(drawerMeta — 「영업자 X · 방문접수일 Y」) */
  meta: string;
  /** 창을 닫을 때 부른다 — 누른 줄로 초점을 되돌린다 */
  onClose: () => void;
}
export type RenderPerformanceDrawer = (props: PerformanceDrawerProps) => ReactNode;

export interface PerformanceBoardSlots {
  /** 영업자 고르기 칸(ERP·일루아 CustomSelect). 안 넘기면 기본 `<select>` */
  Select?: AutocallSelect;
  /** 업체 줄을 눌렀을 때 열 진행 기록 창. 안 넘기면 줄이 눌리지 않는다 */
  renderDrawer?: RenderPerformanceDrawer;
}

/** 진행 기록 창 맨 아래 안내(시안 v2 그대로) — 연결된 기록이 없는 업체를 열어도 늘 보인다. */
export const DRAWER_FOOTNOTE = "경정청구 진행 기록은 이 창에 보이지 않습니다.";
/** 진행 기록 창 업체 이름 아래 줄 — 시안 그대로 「영업자 X · 방문접수일 Y」(날짜가 없으면 「기록 없음」). */
export function drawerMeta(row: Pick<VisitPerformanceRow, "rep" | "visitDay">): string {
  return `영업자 ${row.rep} · 방문접수일 ${row.visitDay || "기록 없음"}`;
}

/** 실제 계약 목록을 아직 못 만들었을 때(contractIndexBuiltAt 없음) 보여 주는 안내 */
export const CONTRACT_INDEX_MISSING_NOTE =
  "계약 목록을 아직 만들지 못해 계약 수는 진행 상태만 보고 센 값입니다. 실제 계약보다 적게 보일 수 있습니다.";

export default function PerformanceBoard({ data, Select, renderDrawer }: { data: VisitPerformanceData } & PerformanceBoardSlots) {
  // 오늘(한국 날짜)은 받은 자료의 만든 시각으로 정한다 — 렌더마다 바뀌어 주 막대가 흔들리지 않고,
  // 탭을 연 채 날·달이 바뀐 뒤 다시 읽으면 「이번 달」·「최근 4주」 범위도 새 자료 날짜로 따라간다.
  // 시각 글자가 날짜가 아니면 이 기기의 지금 시각을 쓴다.
  const today = useMemo(() => {
    const t = Date.parse(data.generatedAt);
    return kstToday(Number.isFinite(t) ? new Date(t) : new Date());
  }, [data.generatedAt]);
  const [period, setPeriod] = useState<PerfPeriod>("all");
  const [rep, setRep] = useState("");
  const [filter, setFilter] = useState<PerfTableFilter>("all");
  const [openReps, setOpenReps] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState<OpenedRow | null>(null);
  const tableScroll = useRef<HTMLDivElement | null>(null);

  const rows = data.rows;
  const reps = useMemo(() => repOptions(rows), [rows]);
  const periodRows = useMemo(() => rows.filter((r) => inPeriod(r, period, today)), [rows, period, today]);
  const baseRows = useMemo(() => (rep ? periodRows.filter((r) => r.rep === rep) : periodRows), [periodRows, rep]);
  const stats = useMemo(() => computeStats(baseRows), [baseRows]);
  const repGroups = useMemo(() => groupByRep(periodRows), [periodRows]);
  const weeks = useMemo(() => weeklyPoints(baseRows, today), [baseRows, today]);

  const toggleRep = useCallback((name: string) => {
    setOpenReps((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  // 숫자 카드를 누르면 표를 거른 뒤 표가 화면 가운데 오게 부드럽게 내려간다(움직임을 줄인 환경은 바로 이동)
  const pickFromKpi = useCallback((next: PerfTableFilter) => {
    setFilter(next);
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tableScroll.current?.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "center" });
  }, []);

  const openRowFn = useCallback((row: VisitPerformanceRow, trigger: HTMLElement) => setOpened({ row, trigger }), []);
  // 창이 없는 앱은 줄을 여는 함수 자체를 넘기지 않는다 — 표가 줄을 읽기 전용으로 그린다
  const openRow = renderDrawer ? openRowFn : undefined;

  // 진행 기록 창을 닫으면 그 줄(아직 화면에 있으면)로 초점을 돌려 키보드로 이어서 쓸 수 있게 한다
  const closeDrawer = useCallback(() => {
    const trigger = opened?.trigger;
    setOpened(null);
    if (trigger?.isConnected) trigger.focus();
  }, [opened]);

  return (
    <div data-perf-board className="min-w-0">
      <PerformanceToolbar period={period} onPeriod={setPeriod} rep={rep} onRep={setRep} reps={reps} today={today} Select={Select} />

      {data.contractIndexBuiltAt === null && (
        <p data-perf-note="contract-index" className="mb-3 rounded-lg bg-wedly-bg-gray px-3 py-2 text-wedly-hint text-wedly-t2">
          {CONTRACT_INDEX_MISSING_NOTE}
        </p>
      )}

      <PerformanceKpis stats={stats} filter={filter} onPick={pickFromKpi} />

      <div className="mb-3 grid grid-cols-1 gap-3 min-[901px]:grid-cols-[1.35fr_1fr]">
        <PerformanceFunnel stats={stats} filter={filter} onPick={setFilter} />
        <ContractDonut stats={stats} filter={filter} onPick={setFilter} />
      </div>

      <div className="mb-3">
        <RepBreakdown groups={repGroups} open={openReps} onToggle={toggleRep} onOpenRow={openRow} />
      </div>

      <div className="mb-3">
        <WeeklyChart points={weeks} />
      </div>

      <PerformanceTable
        rows={baseRows}
        filter={filter}
        onFilter={setFilter}
        rep={rep}
        onClearRep={() => setRep("")}
        onOpen={openRow}
        scrollRef={tableScroll}
      />

      {opened && renderDrawer && (
        // 업체마다 창을 새로 만든다 — 열린 채 다른 업체를 열 때 앞 업체의 기록·불러오기 상태가 남지 않게(1차 DB 목록과 같다)
        <Fragment key={opened.row.id}>
          {renderDrawer({ row: opened.row, footnote: DRAWER_FOOTNOTE, meta: drawerMeta(opened.row), onClose: closeDrawer })}
        </Fragment>
      )}
    </div>
  );
}
