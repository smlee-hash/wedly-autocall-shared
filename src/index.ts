// 화면 부품
export { AutocallWorkspace, type AutocallBarView, type AutocallEntryFilter, type AutocallResultSlot, type AutocallWorkspaceProps } from "./screen/AutocallWorkspace";
export { AutocallBar, type AutocallDialogName } from "./screen/AutocallBar";
export { AutocallCallPanel, PANEL_OPEN_ATTR, PANEL_SPACE_VAR } from "./screen/AutocallCallPanel"; // ERP CSS 모듈이 같은 글자를 쓴다
export { AutocallDetailFrame, DETAIL_SPACE_ATTR, DETAIL_EDIT_ATTR, DETAIL_SPACE_CSS } from "./screen/AutocallDetailFrame"; // 상세창 감싸개 — 앱 CSS 없이 통화 칸 여백까지 한 곳에서
export { PairingDialog, DeviceDialog, TodayDialog } from "./screen/AutocallDialogs";
export {
  AutocallRoundDialog,
  ROUND_DIALOG_TITLE,
  ROUND_DIALOG_NOTE,
  ROUND_DIALOG_TODAY_NOTE,
  type AutocallRoundDialogProps,
} from "./screen/AutocallRoundDialog"; // 0.8.0 한 바퀴 끝 알림 창 — AutocallWorkspace 가 띄운다
export { AutocallRulesDialog } from "./screen/AutocallRulesDialog"; // renderSettings 를 안 주는 앱(하이브·일루아)의 보기 전용 설정 창
export { Modal, MODAL_FREE_FOCUS_ATTR } from "./ui/Modal"; // 0.8.5 renderSettings 로 설정 창을 그리는 앱(ERP)도 같은 창(Esc·Tab 가둠)을 쓴다
// 앱이 만든 창도 같은 규칙으로 — 열리면 초점이 창 안으로, 닫히면 열기 전 자리로(NO.1062)
export { useDialogFocus } from "./screen/use-dialog-focus";
// 「온라인 DB」 표시(0.9.48) — 통화 칸(AutocallWorkspace 의 renderEntryNote)에서 앱이 쓴다
export { OnlineSourceBadge, OnlineSourceCard } from "./primary-target/OnlineSource";
export { onlineBadgeText, onlineCardDescription, onlineCardTitle, onlineMediaName, type OnlineSource } from "./primary-target/online-source";
// 설정 창과 그 부품 — 앱은 고르기 칸(Select)만 넘긴다. 줄 모드는 AutocallWorkspace 의 entryFilter 만 주면 창이 저절로 뜬다
export { AutocallSettingsDialog, type AutocallSettingsDialogProps } from "./settings/AutocallSettingsDialog";
export {
  SettingsCard,
  MyFilterCard,
  StaffFiltersCard,
  SEARCH_HINT,
  ENTRIES_HINT,
  type TargetFilterField,
} from "./settings/SettingsCard";
export type { AutocallSelect, AutocallSelectProps, AutocallScope, AutocallSettingsInput } from "./settings/types";
// 서버 부르는 훅
export {
  useAutocall,
  ERROR_FALLBACK,
  type ActionName,
  type PairingData,
  type Reply,
  type RoundRestart,
  type SavedStaffFilter,
  type StaffFilterList,
  type UseAutocall,
  type UseAutocallArgs,
} from "./screen/use-autocall";
// 화면 순수 규칙 — autocall-view 가 다시 내보내는 AutocallPreview·AutocallScreenState 는 ./rules 와 같은 타입이다
export * from "./screen/autocall-view";
export * from "./screen/autocall-follow";
export * from "./screen/autocall-source";
export * from "./screen/dead-number"; // 0.9.2 울리는 중 결번 단추의 글·판단 — 서버 시험이 같은 글(CALL_ENDED_FIRST 등)을 쓴다
// 서버에서도 쓰는 규칙·응답 타입
export * from "./rules";
