// NO.1090 「오늘 건 번호도 처음부터 다시 걸기」 — 단추를 낼지, 「오토콜 시작」이 막힌 까닭이 무엇인지만 정한다.
// 누가 다시 걸리는지(수신거부·결번·계약 등은 계속 제외)는 서버가 정하고, 여기는 서버가 준 수를 그대로 읽는다.

/** 서버가 「오늘 건 번호를 다시 걸 수 있다」고 알려 주는 값 */
export interface RedialOffer {
  /** 다시 걸기를 켜면 걸 수 있게 되는 번호 수 */
  available: number;
  /** 오늘 이미 연 다시 걸기 바퀴 수 */
  used: number;
  /** 관리자 설정의 하루 횟수(0 = 안 함) */
  limit: number;
}

export interface StartBlockState {
  /** 목록·오토콜 상태를 한 번은 다 읽었는지 — 읽기 전에는 까닭을 지어내지 않는다 */
  loaded: boolean;
  disabledByAdmin: boolean;
  /** 업무폰을 연결한 적이 있는지 — 없으면 「끊김」이 아니라 「먼저 연결」이다 */
  deviceLinked: boolean;
  deviceOnline: boolean;
  hasCurrentCall: boolean;
  callable: number;
  /** 「오늘 이미 건 번호」로 빠진 수 */
  calledToday: number;
  redial: RedialOffer | undefined;
}

/**
 * 「오토콜 시작」(또는 「처음부터 다시 걸기」) 자리에 다시 걸기 단추를 낼지.
 * 한 바퀴가 끝났는데 오늘 건 번호가 아닌 것도 섞여 있으면 지금의 「처음부터 다시 걸기」가 먼저다.
 */
export function canOfferRedial(input: {
  callable: number;
  redial: RedialOffer | undefined;
  round: { done: boolean; called: number; allToday: boolean } | undefined;
}): boolean {
  const { callable, redial, round } = input;
  if (callable !== 0 || !redial) return false;
  if (redial.available < 1 || redial.used >= redial.limit) return false;
  return !(round?.done && !round.allToday);
}

/** 「오토콜 시작」이 막힌 까닭 한 줄. 막히지 않았으면 빈 글. 여럿이 겹치면 사람이 먼저 풀 것부터 알린다. */
export function startBlockedReason(state: StartBlockState): string {
  if (!state.loaded) return "";
  if (state.disabledByAdmin) return "관리자 설정에서 연동이 꺼져 있습니다.";
  if (!state.deviceLinked) return "업무폰을 먼저 연결해 주세요.";
  if (!state.deviceOnline) return "업무폰 연결이 끊겨 있습니다.";
  if (state.hasCurrentCall) return "끝나지 않은 통화가 있습니다.";
  if (state.callable > 0) return "";
  // 부재 뒤 기다리는 번호만 남아도(calledToday 0) 다시 걸 번호가 있으면, 막는 것은 다 쓴 횟수다
  const spent = state.redial !== undefined && state.redial.used > 0 && state.redial.used >= state.redial.limit;
  if (spent && (state.calledToday > 0 || (state.redial?.available ?? 0) > 0)) return "오늘 다시 걸기 횟수를 모두 썼습니다.";
  return state.calledToday > 0 ? "오늘 걸 번호를 모두 걸었습니다." : "지금 걸 수 있는 번호가 없습니다.";
}
