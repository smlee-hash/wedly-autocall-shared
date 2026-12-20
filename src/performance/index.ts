// 1차 DB 「성과」 탭(NO.965, 0.9.18) — `@wedly/autocall-shared/performance` 로 가져온다.
// ERP 1차 DB 화면과 일루아 1차 DB 오토콜 화면(최고 관리자만)이 같은 화면·같은 숫자를 쓴다.
// `./primary-target` 과 따로 둔다: 이 탭을 안 쓰는 앱의 번들에 섞이지 않게.
// 서버(ERP 성과 통로)가 쓰는 줄 모양만 필요하면 화면 부품이 없는 `@wedly/autocall-shared/performance/types` 를 가져온다.
export { default as PrimaryPerformanceTab, type PrimaryPerformanceTabProps } from "./PrimaryPerformanceTab";
export {
  default as PerformanceBoard,
  CONTRACT_INDEX_MISSING_NOTE,
  DRAWER_FOOTNOTE,
  drawerMeta,
  type PerformanceBoardSlots,
  type PerformanceDrawerProps,
  type RenderPerformanceDrawer,
} from "./PerformanceBoard";
export { useVisitPerformance, type PerformanceLoad } from "./use-visit-performance";
export { ALL_REPS_LABEL } from "./PerformanceToolbar";
export {
  computePeriodStats,
  computeStats,
  dayInPeriod,
  dayRangeStart,
  flowAverage,
  flowPoints,
  grainStart,
  groupByRep,
  groupByRepPeriod,
  inContractPeriod,
  inLookupPeriod,
  inPeriod,
  isLookupRateDue,
  isUndatedContract,
  isUndatedLookup,
  kstToday,
  lookupPointDay,
  lookupRateBase,
  rateExcludedNote,
  matchesTableFilter,
  PERF_DAY_RANGES,
  PERF_GRAINS,
  PERF_PERIODS,
  PERF_TABLE_FILTERS,
  periodOptions,
  periodRangeLabel,
  repOptions,
  sortByContractDayDesc,
  weeklyPoints,
  type FlowAverage,
  type FlowPoint,
  type LookupRateBase,
  type PerfDayRange,
  type PerfGrain,
  type PerfPeriod,
  type PerfStats,
  type PerfTableFilter,
  type RepGroup,
  type WeekPoint,
} from "./performance-view";
export * from "./types";
