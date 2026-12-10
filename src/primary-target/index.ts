// 「1차 DB 오토콜」 화면 — `@wedly/autocall-shared/primary-target` 로 가져온다.
// 기존 `@wedly/autocall-shared`(src/index.ts)와 따로 둔다: 이 화면을 안 쓰는 앱(하이브 등)의 번들에 섞이지 않게.
export { default as PrimaryAutocallScreen, type PrimaryAutocallScreenProps } from "./PrimaryAutocallScreen";
export {
  APP_PRIMARY_TARGET_ENDPOINTS,
  DEFAULT_PRIMARY_TARGET_TEXTS,
  type PrimaryTargetEndpoints,
  type PrimaryTargetFeatures,
  type PrimaryTargetSlots,
  type PrimaryTargetTexts,
} from "./endpoints";
export { VISIT_FIELD_ORDER } from "./types";
export type {
  EngineState,
  ExternalPrimaryComment,
  ExternalPrimaryFilterSummary,
  ExternalPrimaryPageInfo,
  ExternalPrimaryRow,
  ExternalPrimaryRowDetail,
  ExternalPrimaryRowsData,
  ExternalPrimaryVisitInfo,
  PrimaryCallSource,
  PrimaryCallStatRow,
  PrimaryCallStatsData,
  ScheduleCheckResult,
  ScheduleMismatch,
  SlackScheduleNotice,
  SlackScheduleNoticeItem,
  SlackTimeConstraint,
  SlackTimeExclusion,
  VisitFieldName,
} from "./types";
