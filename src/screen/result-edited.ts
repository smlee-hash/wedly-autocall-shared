// 저장된 통화 결과를 고쳤다는 알림(NO.975, 0.9.14).
// 녹음 카드(CallRecordingsCard)는 오토콜 화면 밖 형제로 그려져 앱이 콜백을 이어 주지 않아도 되게,
// 같은 창(window)에 이벤트 하나를 보내고 콜 통계판·1차 DB 오토콜 화면·오토콜 바(use-autocall)가 받아 다시 읽는다.
// 서버(규칙 진입점)에서는 부르지 않는다 — window 가 없으면 아무 일도 하지 않는다.

export const AUTOCALL_RESULT_EDITED_EVENT = "wedly:autocall-result-edited";

export interface AutocallResultEditedDetail {
  /** 고친 통화 번호 */
  attemptId: string;
  /** 새 결과 */
  result: string;
}

/** 결과를 고쳐 저장했다고 알린다(저장 성공 뒤에만 부른다). */
export function notifyAutocallResultEdited(detail: AutocallResultEditedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<AutocallResultEditedDetail>(AUTOCALL_RESULT_EDITED_EVENT, { detail }));
}

/** 결과 고침 알림을 받는다 — 돌려준 함수로 그만 받는다. */
export function onAutocallResultEdited(handler: (detail: AutocallResultEditedDetail) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => {
    const detail = (e as CustomEvent<AutocallResultEditedDetail>).detail;
    handler(detail);
  };
  window.addEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener);
  return () => window.removeEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener);
}
