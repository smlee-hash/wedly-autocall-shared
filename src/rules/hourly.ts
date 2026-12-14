// 콜 통계 「시간당」 값(NO.975 추가 요청, 0.9.14) — 실근무 시간으로 전화 건 수·실제 연결·미연결·기계 응답을 나눈다.
// 실근무 시간 = 그날 첫 통화를 건 시각 ~ 마지막 통화가 끝난 시각에서 점심·쉬는 시간·휴가를 뺀 값(다음 통화 대기와 같은 규칙 — call-gaps.ts).
// ERP 통계 계산(서버)과 두 앱 화면이 이 값 하나를 같이 쓴다. 서버에서도 불러 쓴다("@wedly/autocall-shared/rules") — React·브라우저 전역 없음.
import { effectiveGapSec, type MsInterval } from "./call-gaps";

/**
 * 시간당 값을 내는 가장 짧은 실근무 시간(초). 이보다 짧으면 시간당 값은 null(화면 「-」) —
 * 통화 한두 통만 건 날이 시간당 수백 건처럼 보이지 않게 한다.
 */
export const HOURLY_MIN_ACTIVE_SEC = 30 * 60;

/**
 * 실근무 시간(초, 정수) — [firstMs, lastMs) 에서 점심·쉬는 시간과 extra(그 사람의 휴가 시간 등)를 뺀 값.
 * 거꾸로 되었거나 숫자가 아니면 0.
 */
export function activeWorkSec(firstMs: number, lastMs: number, extra: ReadonlyArray<MsInterval> = []): number {
  return Math.round(effectiveGapSec(firstMs, lastMs, extra));
}

/** 시간당 값을 낼 건수 — 전화 건 수 = 실제 연결 + 미연결(부재·거절) + 기계 응답 */
export interface HourlyCounts {
  calls: number;
  connectedCalls: number;
  notConnected: number;
  machineCalls: number;
}

/**
 * 시간당 값(소수 1자리). 실근무 시간이 HOURLY_MIN_ACTIVE_SEC 보다 짧으면 네 값 모두 null.
 * activeSec 는 나눈 기준 실근무 시간(초) 그대로 — 화면이 「실근무 ○시간 ○분」으로 함께 보여 준다.
 */
export interface HourlyRates {
  activeSec: number;
  callsPerHour: number | null;
  connectedPerHour: number | null;
  notConnectedPerHour: number | null;
  machinePerHour: number | null;
}

function perHour(count: number, activeSec: number): number {
  return Math.round(((Math.max(0, count) * 3600) / activeSec) * 10) / 10;
}

/** 건수 ÷ 실근무 시간(시). 실근무 시간이 숫자가 아니거나 음수면 0 으로 본다. */
export function computeHourlyRates(counts: HourlyCounts, activeSec: number): HourlyRates {
  const sec = Number.isFinite(activeSec) && activeSec > 0 ? Math.round(activeSec) : 0;
  if (sec < HOURLY_MIN_ACTIVE_SEC) {
    return { activeSec: sec, callsPerHour: null, connectedPerHour: null, notConnectedPerHour: null, machinePerHour: null };
  }
  return {
    activeSec: sec,
    callsPerHour: perHour(counts.calls, sec),
    connectedPerHour: perHour(counts.connectedCalls, sec),
    notConnectedPerHour: perHour(counts.notConnected, sec),
    machinePerHour: perHour(counts.machineCalls, sec),
  };
}

/** 시간당 값 글자 — 소수 1자리, null·숫자 아님은 「-」 */
export function formatPerHour(v: number | null | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : "-";
}
