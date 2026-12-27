// 규칙 진입점 — 서버에서도 불러 쓴다("@wedly/autocall-shared/rules"). React·fetch·브라우저 전역 없음.
export {
  AUTOCALL_STAFF_RESULTS,
  AUTOCALL_NO_ANSWER_RESULT,
  AUTOCALL_MACHINE_RESULT,
  AUTOCALL_VISIT_PLANNED_RESULT,
  AUTOCALL_ACCEPTED_RESULTS,
  AUTOCALL_EDITABLE_RESULTS,
  isStaffResult,
  isAcceptedResult,
  isEditableResult,
  HOUR_PRESETS,
  RING_TIMEOUT_CHOICES,
  RETRY_MAX_CHOICES,
  RETRY_GAP_CHOICES,
  REDIAL_CHOICES,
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
export type {
  AutocallStaffResult,
  AutocallAcceptedResult,
  AutocallEditableResult,
  AutocallResult,
  HoursPreset,
  AutocallSettings,
  ExclusionReason,
} from "./rules";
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
// 콜 통계 시간당 값(NO.975 추가 요청, 0.9.14) — 실근무 시간 = 첫 통화 ~ 마지막 통화 끝 − 점심·쉬는 시간·휴가.
export { HOURLY_MIN_ACTIVE_SEC, activeWorkSec, computeHourlyRates, formatPerHour } from "./hourly";
export type { HourlyCounts, HourlyRates } from "./hourly";
// 끝난 이유(NO.989, 0.9.17) — 안 받은 통화의 울린 시간·끝난 이유 칸, 이유 거르기, 총 발신 시간.
export {
  AUTOCALL_END_REASONS,
  END_REASON_UNKNOWN,
  END_REASON_UNKNOWN_LABEL,
  END_REASON_SHORT_LABEL,
  END_REASON_LABEL,
  END_REASON_ORDER,
  END_REASON_FILTER_PREFIX,
  isEndReason,
  formatEndReasonCell,
  formatEndReasonDetail,
  formatAnsweredRing,
  sumReasonCounts,
  formatReasonSplit,
  endReasonFilterValue,
  parseEndReasonFilter,
  endReasonFilterLabel,
  dialSecOf,
} from "./end-reason";
export type { AutocallEndReason, EndReasonCounts } from "./end-reason";
// 통화 종료 주체(NO.976, 0.9.44) — 「통화 녹음」 카드·콜 통계(화면)와 ERP 녹음 목록·통계 계산(서버)이 같이 쓴다.
export {
  AUTOCALL_ENDED_BY,
  ENDED_BY_LABEL,
  ENDED_BY_NONE,
  ENDED_BY_COLUMN_LABEL,
  STAFF_HANGUP_FILTER_LABEL,
  STAFF_HANGUP_COLUMN_LABEL,
  ENDED_BY_QUERY_KEY,
  SHORT_CALL_MAX_SEC,
  SHORT_CALL_LABEL,
  STAFF_HANGUP_NOTE,
  isEndedBy,
  formatEndedBy,
  isShortCall,
  isStaffHangup,
} from "./ended-by";
export type { AutocallEndedBy } from "./ended-by";
