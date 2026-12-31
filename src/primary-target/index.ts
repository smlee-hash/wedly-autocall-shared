// 「1차 DB 오토콜」 화면 — `@wedly/autocall-shared/primary-target` 로 가져온다.
// 기존 `@wedly/autocall-shared`(src/index.ts)와 따로 둔다: 이 화면을 안 쓰는 앱(하이브 등)의 번들에 섞이지 않게.
export { default as PrimaryAutocallScreen, type PrimaryAutocallScreenProps } from "./PrimaryAutocallScreen";
export {
  default as SlackTimeNoticeModal,
  formatKstShort,
  orderNoticeItems,
  type SlackTimeNoticeModalProps,
} from "./SlackTimeNoticeModal";
export { NOTICE_SEEN_STORAGE_KEY } from "./primary-autocall-view";
// 「온라인 DB」 표시(0.9.48) — 통화 창 카드·목록 칩과 문구. 루트 index 에서도 내보낸다(AutocallWorkspace 를 쓰는 화면용).
export { OnlineSourceBadge, OnlineSourceCard } from "./OnlineSource";
export { onlineBadgeText, onlineCardDescription, onlineCardTitle, onlineMediaName, type OnlineSource } from "./online-source";
// 「영업자별 시간당 통화」 칸 순서·방문 접수 수 정렬·칸 글자(0.9.18) — ERP 「리플로 콜 통계」 창도 같은 칸을 쓴다.
// 0.9.20: 칸 끌어서 순서 바꾸기 — 순서 정리·옮기기·저장 통로 응답 읽기 순수 함수와 문구, React 연결 장치(useHourlyColOrder).
export {
  DEFAULT_HOURLY_COL_ORDER,
  HOURLY_BY_STAFF_COLUMNS,
  HOURLY_COL_ORDER_CONFLICT_MESSAGE,
  HOURLY_COL_ORDER_HINT,
  HOURLY_COL_ORDER_MAX_ITEMS,
  HOURLY_COL_ORDER_SAVED_MESSAGE,
  HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE,
  formatHourlyClock,
  hourlyByStaffCells,
  hourlyCellsInOrder,
  hourlyColumnEmphasis,
  interpretHourlyColOrderPut,
  moveHourlyColumn,
  parseHourlyColOrderGet,
  readHourlyColOrderPutBody,
  sameHourlyColOrder,
  sanitizeHourlyColOrder,
  sortHourlyByVisits,
  type HourlyColumn,
} from "./hourly-by-staff-view";
export {
  useHourlyColOrder,
  type HourlyColHeadProps,
  type HourlyColOrderView,
  type UseHourlyColOrderOptions,
} from "./use-hourly-col-order";
// 「통화 녹음」 카드·녹음 칸(NO.943, 0.9.9) — ERP 오토콜 화면과 일루아 1차 DB 오토콜 화면이 같이 쓴다.
export {
  CallRecordingsCard,
  RECORDINGS_OPEN_KEY,
  RECORDINGS_POLL_MS,
  SEARCH_DEBOUNCE_MS,
  type CallRecordingsCardProps,
} from "./CallRecordingsCard";
export { CallRecordingCell, type CallRecordingCellProps } from "./CallRecordingCell";
export {
  APP_PRIMARY_TARGET_ENDPOINTS,
  DEFAULT_PRIMARY_TARGET_TEXTS,
  APP_CALL_RECORDING_ENDPOINTS,
  ERP_CALL_RECORDING_ENDPOINTS,
  type CallRecordingEndpoints,
  type PrimaryTargetEndpoints,
  type PrimaryTargetFeatures,
  type PrimaryTargetSlots,
  type PrimaryTargetTexts,
} from "./endpoints";
export {
  createTimeNoticeStore,
  hasTimeNotice,
  timeNoticeItems,
  timeNoticeCount,
  type NoticeStorage,
  type TimeNoticeChanges,
  type TimeNoticeStore,
  type TimeNoticeStoreOptions,
  type TimeNoticeView,
} from "./slack-time-notice";
export { useCallVisitTimes, useMatchedNoticeItemIds, useTimeNotice } from "./use-time-notice";
// 통화 창 「고객 지역」·「방문 가능 시간」(NO.998, 0.9.19) — 안내 창과 통화 창이 같은 칩 부품을 쓴다.
export {
  CALL_VISIT_TIMES_TEXT,
  buildCallVisitTimesView,
  callRegionField,
  callVisitTimesNotice,
  callVisitTimesStaleNote,
  type CallVisitTimesAnswer,
  type CallVisitTimesView,
} from "./call-visit-times";
export { default as NoticeTimeChips } from "./NoticeTimeChips";
// 통화 창 「방문 가능 시간」 선택형 시간표(NO.1059, 0.9.38) — 판정은 순수 함수, 화면은 따로 쓸 수 있는 부품이다.
export {
  VISIT_TIME_SLOT_TEXT,
  buildVisitSlotBoard,
  formatVisitAt,
  isVisitTimeWarning,
  visitConfirmKey,
  visitConfirmNeeded,
  visitTimeHint,
  visitTimeStatus,
  type VisitSlot,
  type VisitSlotBoard,
  type VisitSlotDay,
  type VisitTimeStatus,
  type VisitTimeWarningStatus,
} from "./visit-time-slots";
export { default as VisitTimeSlotGrid, VisitTimeLegend } from "./VisitTimeSlotGrid";
export { default as VisitTimeConfirmModal } from "./VisitTimeConfirmModal";
export { VISIT_FIELD_ORDER } from "./types";
// 새 「전화하기」 화면(slots.DialWorkspace)이 쓰는 값·손잡이와, 통화 창과 같이 쓰는 결과 저장 훅·부품.
export type { DialEndCallMode, DialPrimaryButton, DialStage, DialView, DialWorkspaceContext } from "./dial-context";
export { dialResultLabel } from "./dial-context";
export {
  BUSINESS_TYPES,
  CALL_AGAIN_RESULT,
  VISIT_RESULT,
  useResultForm,
  type ResultDraft,
  type ResultForm,
  type ResultSubmitPayload,
  type ResultSubmitReply,
  type UseResultFormOptions,
} from "./use-result-form";
export { PRIMARY_STAFF_RESULT_CHOICES, type CallWindowTarget, type NextWait } from "./primary-autocall-view";
export { DeadNumberAction } from "../screen/DeadNumberAction";
export type { ScheduleValidator } from "./schedule-validation";
export type { SkipFold } from "./skip-fold";
export type {
  CustomerVisitTimesAnswer,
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
  PrimaryHourlyByStaff,
  PrimaryHourlyRates,
  PrimaryMachineByStaff,
  PrimaryWorkPhoneCounts,
  ScheduleCheckResult,
  ScheduleMismatch,
  SlackNoticeAck,
  SlackScheduleNotice,
  SlackScheduleNoticeItem,
  SlackTimeConstraint,
  SlackTimeExclusion,
  VisitFieldName,
} from "./types";
