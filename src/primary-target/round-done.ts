// 한 바퀴 끝 알림 창을 「멈춤 한 번에 한 번만」 저절로 여는 규칙 — 공용 AutocallWorkspace 의 규칙을 앱 상태(엔진 상태·목록 읽기)에 맞춘 순수 판정.
import { ROUND_DONE_STOP_REASON } from "../rules";

/** 엔진 상태의 마지막 멈춤 — 필요한 두 칸만 본다 */
export interface RoundDoneStop {
  stopReason: string;
  endedAt: string | null;
}

/** 목록이 준 한 바퀴 요약 — 창이 열린 때의 값을 붙들어 둔다 */
export interface RoundSummary {
  done: boolean;
  called: number;
  allToday: boolean;
}

/** 한 바퀴 끝으로 멈춘 것만 열쇠(endedAt)가 있다. 끝 시각이 비어도 빈 글자 열쇠로 구분한다(멈춤 없음은 null). */
export function roundDoneStopKey(lastStop: RoundDoneStop | null | undefined): string | null {
  if (!lastStop || lastStop.stopReason !== ROUND_DONE_STOP_REASON) return null;
  return lastStop.endedAt ?? "";
}

export interface RoundDoneWatch {
  /** 첫 읽기를 마쳤다 — 처음부터 있던 멈춤은 본 것으로 친다 */
  ready: boolean;
  /** 이미 본(열었거나 열 필요가 없다고 판단한) 멈춤 열쇠 */
  seenKey: string | null;
  /** 목록을 다시 읽으라고 한 멈춤 열쇠 */
  arrivedKey: string | null;
  /** 그때 들고 있던 목록 — 이것과 다른 목록이 와야 믿는다 */
  staleStamp: object | null;
}

export function createRoundDoneWatch(): RoundDoneWatch {
  return { ready: false, seenKey: null, arrivedKey: null, staleStamp: null };
}

export interface RoundDoneInput {
  lastStop: RoundDoneStop | null | undefined;
  /** 지금 목록이 말하는 「한 바퀴 끝」 */
  roundDone: boolean;
  /** 지금 목록 읽기 결과의 정체(바뀌면 새로 읽은 것). 아직 못 읽었으면 null */
  rowsStamp: object | null;
  /** 다른 창이 떠 있거나 실행·통화·결과 대기 중 */
  busy: boolean;
  /** 시작이 막혀 있다(업무폰 끊김·연동 꺼짐·거는 시간 밖) */
  startBlocked: boolean;
}

/**
 * none 아무 일 없음 · refresh 목록을 다시 읽어라(멈추기 전에 읽은 목록은 믿지 않는다) ·
 * wait 다시 읽은 목록·한가한 때를 기다린다 · open 창을 연다.
 */
export type RoundDoneVerdict = "none" | "refresh" | "wait" | "open";

export function judgeRoundDoneStop(watch: RoundDoneWatch, input: RoundDoneInput): RoundDoneVerdict {
  const key = roundDoneStopKey(input.lastStop);
  if (!watch.ready) {
    watch.ready = true;
    watch.seenKey = key;
    return "none";
  }
  if (key === null || key === watch.seenKey) return "none";
  if (watch.arrivedKey !== key) {
    watch.arrivedKey = key;
    watch.staleStamp = input.rowsStamp;
    return "refresh";
  }
  if (input.busy) return "wait";
  if (input.rowsStamp === null || input.rowsStamp === watch.staleStamp) return "wait";
  watch.seenKey = key;
  if (!input.roundDone || input.startBlocked) return "none";
  return "open";
}

/** 창을 열 때의 한 바퀴 요약을 복사해 붙든다 — 뒤에 목록이 바뀌어도 창의 숫자가 흔들리지 않게. 요약을 아직 안 주는 옛 ERP 면 null. */
export function holdRound(round: RoundSummary | null | undefined): RoundSummary | null {
  if (!round) return null;
  return { done: round.done, called: round.called, allToday: round.allToday };
}
