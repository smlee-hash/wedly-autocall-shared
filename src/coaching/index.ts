// NO.1014 오토콜 응대 코칭(0.9.28) — `@wedly/autocall-shared/coaching` 으로 가져온다.
// 서버는 화면 부품 없는 `@wedly/autocall-shared/coaching/types`·`/coaching/view` 를 쓴다.
export * from "./types";
export {
  filterLibrary,
  formatRate,
  formatScore,
  normalizeCoachConfig,
  parseCoachConfig,
  pickExamples,
  rankStaff,
  scoreBarPct,
} from "./coaching-view";
export { useCoachingSettings, useMyCoachCalls, useObjectionLibrary, type CoachLoad } from "./use-coaching-data";
export { default as ObjectionLibraryTab, type ObjectionLibraryTabProps } from "./ObjectionLibraryTab";
// 앱이 갈아 끼우는 유형별 응대(TypeView)가 받는 값과, 같이 쓰는 듣기 단추.
export type { ObjectionLibraryByKindProps } from "./ObjectionLibraryByKind";
export { default as ClipPlayButton, type ClipPlayButtonProps } from "./ClipPlayButton";
export { default as CoachingSettingsTab, type CoachingSettingsTabProps } from "./CoachingSettingsTab";
