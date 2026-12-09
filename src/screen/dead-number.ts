// 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추의 순수 규칙 — 통화 칸(AutocallCallPanel)과 1차 DB 오토콜 화면(primary-target)이 같은 판단·같은 글을 쓴다.
// 서버가 상태의 current 에 실어 주는 두 칸(canMarkDeadNumber·deadNumberMarked)만 본다. 옛 서버는 두 칸을 안 보내므로 둘 다 없으면 단추를 그리지 않는다.

/** 단추가 보내는 결과 — 연결된 통화의 결과 저장과 같은 길(같은 주소)로 이 글을 저장한다 */
export const DEAD_NUMBER_RESULT = "결번";
export const DEAD_NUMBER_LABEL = "결번 — 저장하고 다음 번호";
/** 이미 결번으로 저장했고 폰이 곧 끊는다 — 단추 대신 보인다 */
export const DEAD_NUMBER_MARKED_LABEL = "결번 저장함 · 끊는 중";
export const DEAD_NUMBER_SAVED_TEXT = "결번으로 저장했습니다 · 다음 번호로 넘어갑니다";
/** 서버가 통화가 먼저 끝났다고 돌려주는 409 의 code — 그 시도는 서버가 「부재」로 저장했다. 글은 서버 메시지를 그대로 보인다 */
export const DEAD_NUMBER_CALL_ENDED_CODE = "CALL_ENDED_FIRST";
/** 저장 성공 안내를 띄워 두는 시간 — 다음 번호가 울리기 시작하면 낡은 안내가 되므로 길게 두지 않는다 */
export const DEAD_NUMBER_NOTICE_MS = 6000;

/** 단추 자리가 알아야 할 것 — attemptId 는 결과를 저장할 시도(current.id), marked 는 이미 저장했는지 */
export interface DeadNumberView {
  attemptId: string;
  marked: boolean;
}

/** 서버 상태의 current 중 이 규칙이 읽는 칸 — 공용 형식(AutocallState)과 1차 DB 화면 형식(EngineState)이 모두 맞는다 */
export interface DeadNumberCurrent {
  id: string;
  status: string;
  canMarkDeadNumber?: boolean;
  deadNumberMarked?: boolean;
}

/**
 * 울리는 중 결번 단추 자리 — 받은 통화(status active)이거나 둘 다 참이 아니면 null.
 * 참(true)만 참으로 읽는다(없거나 false 면 단추 없음). 이미 저장했으면(deadNumberMarked) 단추 대신 「결번 저장함 · 끊는 중」을 보이므로 marked 가 참이다.
 */
export function deadNumberViewOf(current: DeadNumberCurrent | null | undefined): DeadNumberView | null {
  if (current === null || current === undefined) return null;
  if (current.status === "active") return null;
  const marked = current.deadNumberMarked === true;
  if (!marked && current.canMarkDeadNumber !== true) return null;
  return { attemptId: current.id, marked };
}
