"use client";

// NO.965 「성과」 탭 — 자료를 받은 뒤의 화면 본체(시안 v2 render()).
// 상태 여섯 가지(기간·영업자·업체 표 거르기·펼친 영업자·흐름 차트 묶는 단위와 일별 범위)와 열린 진행 기록 창을 여기서 쥐고,
// 모든 숫자는 받은 줄(data.rows)을 이 안에서 집계해 만든다. 기간은 두 갈래로 거른다(NO.1001):
//   방문접수·조회는 방문접수일 → visitPeriod, 계약(계약 수·자금조달·기업인증)은 계약일 → contractPeriod
//   (계약일이 기간 안이면 방문접수일이 기간 밖이어도 계약으로 센다. 「전체」는 두 갈래 모두 지금과 같다.)
//   기간 → visitPeriod·contractPeriod → (영업자 고르면) visitRows·contractRows → KPI·깔때기·도넛·조회·계약 흐름(일별·주별·월별)·업체 표
//   영업자별 성과는 기간만 적용한다(영업자를 골라도 다른 영업자 줄이 사라지지 않게 — 시안과 같음).
//   기간을 고르면 계약일을 모르는 계약은 집계에서 빠지므로 그 건수를 안내 줄(contract-basis)에 알린다.
//   조회율(카드·깔때기·영업자별·흐름 차트)은 방문접수한 다음 영업일이 오지 않은 접수를 뺀 바탕(lookupRateBase)으로 낸다(NO.1033) — 건수·표는 그대로다.
//   조회·계약 흐름 차트만 조회를 조회한 날로 한 번 더 거른다(NO.1012) → lookupPeriod·lookupRows. 카드·깔때기·표의 조회는 그대로
//   「이 기간에 방문접수한 업체 중 조회된 곳」이다. 계약일을 모르는 계약은 차트에 넣지 않고 그 건수를 차트 설명글에 알린다.
// 서버가 시작일(data.since)을 함께 보내면(컨설턴트 앱, NO.1007) 「전체」도 그날부터의 방문접수·조회·계약만 센다.
// 일별 범위(최근 7일·14일·30일·전체)는 흐름 차트와 그 평균에만 듣는다 — 카드·표 숫자는 바뀌지 않는다.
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
  computePeriodStats,
  averageStart,
  dayRangeStart,
  flowAverage,
  flowPoints,
  groupByRepPeriod,
  inContractPeriod,
  inLookupPeriod,
  inPeriod,
  isCalendarDay,
  isUndatedContract,
  kstToday,
  lookupRateBase,
  periodOptions,
  repOptions,
  type PerfDayRange,
  type PerfGrain,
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
/** 진행 기록 창 업체 이름 아래 줄 — 시안 그대로 「영업자 X · 방문접수일 Y」(날짜가 없거나 달력에 없는 날이면 「기록 없음」). */
export function drawerMeta(row: Pick<VisitPerformanceRow, "rep" | "visitDay">): string {
  return `영업자 ${row.rep} · 방문접수일 ${isCalendarDay(row.visitDay) ? row.visitDay : "기록 없음"}`;
}

/** 실제 계약 목록을 아직 못 만들었을 때(contractIndexBuiltAt 없음) 보여 주는 안내 */
export const CONTRACT_INDEX_MISSING_NOTE =
  "계약 목록을 아직 만들지 못해 계약 수는 진행 상태만 보고 센 값입니다. 실제 계약보다 적게 보일 수 있습니다.";

/** 기간을 골랐을 때 계약을 계약일 기준으로 센다는 안내 */
const CONTRACT_BASIS_NOTE = "기간을 고르면 계약은 계약일 기준으로 셉니다(방문접수일이 기간 밖인 업체도 포함). 계약율 = 이 기간 계약 수 ÷ 이 기간 방문접수 수.";
/** 계약일을 몰라 기간 집계에서 뺀 계약이 있을 때 안내에 덧붙이는 글 */
function undatedNote(count: number): string {
  return `계약일 없는 계약 ${count}건은 기간 집계에서 뺐습니다(「전체」에서는 셉니다).`;
}

export default function PerformanceBoard({ data, Select, renderDrawer }: { data: VisitPerformanceData } & PerformanceBoardSlots) {
  // 오늘(한국 날짜)은 받은 자료의 만든 시각으로 정한다 — 렌더마다 바뀌어 주 막대가 흔들리지 않고,
  // 탭을 연 채 날·달이 바뀐 뒤 다시 읽으면 「이번 달」·「최근 4주」 범위도 새 자료 날짜로 따라간다.
  // 시각 글자가 날짜가 아니면 이 기기의 지금 시각을 쓴다.
  const today = useMemo(() => {
    const t = Date.parse(data.generatedAt);
    return kstToday(Number.isFinite(t) ? new Date(t) : new Date());
  }, [data.generatedAt]);
  // 이 날부터의 수치만 보여 주는 시작일(컨설턴트 앱). 없거나 달력에 없는 날이면 빈 글자 — 처음부터 전부
  const since = data.since && isCalendarDay(data.since) ? data.since : "";
  const [pickedPeriod, setPeriod] = useState<PerfPeriod>("all");
  // 고른 기간 단추가 사라지면(달이 바뀌어 자료를 다시 읽은 때) 「전체」로 본다
  const period = periodOptions(today, since).some((p) => p.key === pickedPeriod) ? pickedPeriod : "all";
  const [rep, setRep] = useState("");
  const [filter, setFilter] = useState<PerfTableFilter>("all");
  const [grain, setGrain] = useState<PerfGrain>("week");
  const [dayRange, setDayRange] = useState<PerfDayRange>("30");
  const [openReps, setOpenReps] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState<OpenedRow | null>(null);
  const tableScroll = useRef<HTMLDivElement | null>(null);

  const rows = data.rows;
  const reps = useMemo(() => repOptions(rows), [rows]);
  // 방문접수·조회는 방문접수일로, 계약은 계약일로 따로 거른다. 영업자를 고르면 둘 다 그 영업자 줄만 남긴다.
  const visitPeriod = useMemo(() => rows.filter((r) => inPeriod(r, period, today, since)), [rows, period, today, since]);
  const contractPeriod = useMemo(() => rows.filter((r) => inContractPeriod(r, period, today, since)), [rows, period, today, since]);
  const visitRows = useMemo(() => (rep ? visitPeriod.filter((r) => r.rep === rep) : visitPeriod), [visitPeriod, rep]);
  const contractRows = useMemo(() => (rep ? contractPeriod.filter((r) => r.rep === rep) : contractPeriod), [contractPeriod, rep]);
  // 흐름 차트의 조회는 조회한 날로 거른다(NO.1012) — 지난달 방문접수한 업체를 이번 달에 조회했으면 이번 달 칸에 든다
  const lookupPeriod = useMemo(() => rows.filter((r) => inLookupPeriod(r, period, today, since)), [rows, period, today, since]);
  const lookupRows = useMemo(() => (rep ? lookupPeriod.filter((r) => r.rep === rep) : lookupPeriod), [lookupPeriod, rep]);
  const stats = useMemo(() => computePeriodStats(visitRows, contractRows), [visitRows, contractRows]);
  const rateBase = useMemo(() => lookupRateBase(visitRows, today), [visitRows, today]);
  const repGroups = useMemo(() => groupByRepPeriod(visitPeriod, contractPeriod, today), [visitPeriod, contractPeriod, today]);
  const flow = useMemo(() => {
    const points = flowPoints(visitRows, today, contractRows, grain, since, lookupRows);
    const from = grain === "day" ? dayRangeStart(dayRange, period, today) : "";
    return from ? points.filter((p) => p.start >= from) : points;
  }, [visitRows, today, contractRows, grain, since, lookupRows, dayRange, period]);
  // 차트에 넣지 않은 계약일 모르는 계약 — 기간을 고르면 contractRows 에 처음부터 없으므로 사실상 「전체」에서만 생긴다
  const chartUndatedContracts = useMemo(() => contractRows.filter(isUndatedContract).length, [contractRows]);
  const average = useMemo(
    () => flowAverage(flow, grain, period, today, averageStart(rows, grain, dayRange, period, today, since)),
    [flow, rows, grain, dayRange, period, today, since],
  );
  // 기간을 고르면 계약일을 모르는 계약은 집계에서 빠진다 — 그 건수(고른 영업자가 있으면 그 영업자 것만). 「전체」는 모두 세므로 0
  const undated = useMemo(
    () => (period === "all" ? 0 : (rep ? rows.filter((r) => r.rep === rep) : rows).filter(isUndatedContract).length),
    [rows, period, rep],
  );
  // 계약을 계약일로 거른 집계인지 — 이때 깔때기는 계약을 방문접수의 부분으로 그리지 않는다(계약이 더 많을 수 있다)
  const contractByDate = period !== "all" || since !== "";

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
    <div data-perf-board className="min-w-0 leading-[1.45]">
      <PerformanceToolbar period={period} onPeriod={setPeriod} rep={rep} onRep={setRep} reps={reps} today={today} since={since} Select={Select} />

      {data.contractIndexBuiltAt === null && (
        <p data-perf-note="contract-index" className="mb-3 rounded-lg bg-wedly-bg-gray px-3 py-2 text-wedly-hint text-wedly-t2">
          {CONTRACT_INDEX_MISSING_NOTE}
        </p>
      )}

      {period !== "all" && (
        <p data-perf-note="contract-basis" className="mb-3 rounded-lg bg-wedly-bg-gray px-3 py-2 text-wedly-hint text-wedly-t2">
          {undated > 0 ? `${CONTRACT_BASIS_NOTE} ${undatedNote(undated)}` : CONTRACT_BASIS_NOTE}
        </p>
      )}

      <PerformanceKpis stats={stats} rateBase={rateBase} filter={filter} onPick={pickFromKpi} />

      <div className="mb-3 grid grid-cols-1 gap-3 min-[901px]:grid-cols-[1.35fr_1fr]">
        <PerformanceFunnel stats={stats} rateBase={rateBase} filter={filter} onPick={setFilter} contractByDate={contractByDate} />
        <ContractDonut stats={stats} filter={filter} onPick={setFilter} />
      </div>

      <div className="mb-3">
        <RepBreakdown groups={repGroups} open={openReps} onToggle={toggleRep} onOpenRow={openRow} contractByDate={contractByDate} />
      </div>

      <div className="mb-3">
        <WeeklyChart
          points={flow}
          grain={grain}
          onGrain={setGrain}
          average={average}
          range={dayRange}
          onRange={setDayRange}
          undatedContracts={chartUndatedContracts}
        />
      </div>

      <PerformanceTable
        rows={visitRows}
        contractRows={contractRows}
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
