// 규칙 진입점 — 서버에서도 불러 쓴다("@wedly/autocall-shared/rules"). React·fetch·브라우저 전역 없음.
export {
  AUTOCALL_STAFF_RESULTS,
  AUTOCALL_NO_ANSWER_RESULT,
  AUTOCALL_VISIT_PLANNED_RESULT,
  AUTOCALL_ACCEPTED_RESULTS,
  isStaffResult,
  isAcceptedResult,
  HOUR_PRESETS,
  RING_TIMEOUT_CHOICES,
  RETRY_MAX_CHOICES,
  RETRY_GAP_CHOICES,
  rulesKeyOf,
  PAIRING_CODE_LENGTH,
  formatPairingCode,
  EXCLUSION_ORDER,
  EXCLUSION_DISPLAY_ORDER,
  EXCLUSION_LABELS,
  ROUND_DONE_STOP_REASON,
  isOutdatedApp,
  MIN_APP_VERSION_LABEL,
  OUTDATED_APP_MESSAGE,
  MEMO_MAX_LENGTH,
  resultBadgeVariant,
} from "./rules";
export type { AutocallStaffResult, AutocallAcceptedResult, AutocallResult, HoursPreset, AutocallSettings, ExclusionReason } from "./rules";
export type { AutocallState, AutocallPreview, AutocallRound, AutocallScreenState, StaffFilter, StaffFilterRow } from "./types";
// 통화 녹음(NO.943, 0.9.9) — 「통화 녹음」 카드와 ERP 녹음 목록 주소가 같이 쓴다.
export {
  CALL_RECORDING_STATE_LABEL,
  RECORDING_SEARCH_DAYS,
  RECORDING_SEARCH_MIN,
  RECORDING_SEARCH_MAX,
  cleanRecordingSearch,
  recordingKstDay,
  formatRecordingTalk,
  formatRecordingAt,
} from "./recordings";
export type { CallRecordingState, CallRecordingRow, CallRecordingList } from "./recordings";
// 콜 통계 공백에서 빼는 점심·쉬는 시간(NO.967, 0.9.12) — ERP 업무폰 표와 1차 DB 콜 통계(ERP·일루아)가 같이 쓴다.
export { CALL_GAP_BREAKS_KST, callGapBreakIntervalsMs, mergeMsIntervals, effectiveGapSec } from "./call-gaps";
export type { CallGapBreak, MsInterval } from "./call-gaps";
// 슬랙 섭외 안내 변경 서명(NO.981, 0.9.13) — ERP 서버와 화면 저장소가 같은 기준으로 바뀜을 판정한다.
export { noticeSigEntries, slackNoticeSignature, isNoticeSig } from "./notice-signature";
export type { NoticeSigItem, NoticeSigConstraint, NoticeSigExclusion, NoticeSigEntry } from "./notice-signature";
