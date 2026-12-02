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
  COOLDOWN_DAYS_CHOICES,
  DEFAULT_COOLDOWN_DAYS,
  rulesKeyOf,
  PAIRING_CODE_LENGTH,
  formatPairingCode,
  EXCLUSION_ORDER,
  EXCLUSION_DISPLAY_ORDER,
  EXCLUSION_LABELS,
  isOutdatedApp,
  MIN_APP_VERSION_LABEL,
  OUTDATED_APP_MESSAGE,
  MEMO_MAX_LENGTH,
  resultBadgeVariant,
} from "./rules";
export type { AutocallStaffResult, AutocallAcceptedResult, AutocallResult, HoursPreset, AutocallSettings, ExclusionReason } from "./rules";
export type { AutocallState, AutocallPreview, AutocallScreenState, StaffFilter, StaffFilterRow } from "./types";
