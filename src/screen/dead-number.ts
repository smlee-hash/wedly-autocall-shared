// 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추의 순수 규칙 — 통화 칸(AutocallCallPanel)과 1차 DB 오토콜 화면(primary-target)이 같은 판단·같은 글을 쓴다.
// 서버가 상태의 current 에 실어 주는 두 칸(canMarkDeadNumber·deadNumberMarked)만 본다. 옛 서버는 두 칸을 안 보내므로 둘 다 없으면 단추를 그리지 않는다.
// 0.9.3 — 번호가 바뀐 직후 늦은 누름 막기(DEAD_NUMBER_ARM_MS)·안내 글에 업체 이름(deadNumberSavedText·deadNumberErrorText)·실패 줄을 지우는 때(DEAD_NUMBER_ERROR_MS).
// 0.9.4 — 막힌 동안 단추에 붙는 이유(DEAD_NUMBER_WAIT_REASON).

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
/** 결번 실패 줄(「업체 이름」 서버 메시지)을 띄워 두는 시간 — 다른 행동의 오류 줄과 달리 다음 번호로 넘어가면 낡은 글이 되므로 저절로 지운다 */
export const DEAD_NUMBER_ERROR_MS = 10000;
/** 단추가 그려지거나 시도가 바뀐 직후 눌러도 무시하는 시간 — 2초 폴링으로 번호가 바뀐 순간 앞 업체를 누르려던 손(반응 1초 안팎)이 새 단추에 닿는 틈을 넘기되, 새 업체를 보고 누를 만큼은 짧다 */
export const DEAD_NUMBER_ARM_MS = 1500;
/** 0.9.4 막힌 DEAD_NUMBER_ARM_MS 동안만 단추에 붙는 이유(title 과 화면에 안 보이는 안내 글) — 눌리지 않는 까닭을 모르는 채 기다리지 않게 */
export const DEAD_NUMBER_WAIT_REASON = "번호가 막 바뀌어 잠시 뒤 누를 수 있습니다";

/** 단추 자리가 알아야 할 것 — attemptId 는 결과를 저장할 시도(current.id), marked 는 이미 저장했는지, companyName 은 안내 글에 붙일 업체 이름(없으면 칸 자체가 없다) */
export interface DeadNumberView {
  attemptId: string;
  marked: boolean;
  companyName?: string;
}

/** 서버 상태의 current 중 이 규칙이 읽는 칸 — 공용 형식(AutocallState)과 1차 DB 화면 형식(EngineState)이 모두 맞는다 */
export interface DeadNumberCurrent {
  id: string;
  /** 0.9.3 안내 글에 붙일 업체 이름 — 공용 형식·1차 DB 화면 형식 모두 current 에 이미 있다. 없거나 비었으면 이름 없이 안내한다 */
  companyName?: string;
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
  const companyName = nameOf(current.companyName);
  return { attemptId: current.id, marked, ...(companyName === "" ? {} : { companyName }) };
}

/** 업체 이름 — 글자가 아니거나 앞뒤 빈칸뿐이면 이름 없음("") */
function nameOf(companyName: unknown): string {
  return typeof companyName === "string" ? companyName.trim() : "";
}

/** 저장 성공 안내 — 이름이 있으면 「이름」 결번으로 저장했습니다 …, 없으면 DEAD_NUMBER_SAVED_TEXT 그대로. 번호가 바로 넘어가므로 어느 업체를 저장했는지 알린다 */
export function deadNumberSavedText(companyName?: string): string {
  const name = nameOf(companyName);
  return name === "" ? DEAD_NUMBER_SAVED_TEXT : `「${name}」 ${DEAD_NUMBER_SAVED_TEXT}`;
}

/** 저장 실패 안내 — 이름이 있으면 「이름」 서버 메시지, 없으면 메시지만. 메시지가 비었으면 보일 것이 없어 빈 글 */
export function deadNumberErrorText(message: string, companyName?: string): string {
  if (message === "") return "";
  const name = nameOf(companyName);
  return name === "" ? message : `「${name}」 ${message}`;
}
