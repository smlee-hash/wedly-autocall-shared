// 콜 통계의 「다음 통화 대기」「가장 긴 공백」에서 빼는 시간(NO.967).
// ERP 「업무폰 통화」 표와 1차 DB 콜 통계(ERP 「오토콜 대상」 탭·일루아)가 이 값 하나를 같이 쓴다 — 구간을 바꾸려면 여기만 고친다.
// 서버에서도 불러 쓴다("@wedly/autocall-shared/rules"). React·fetch·브라우저 전역 없음.

/** 매일 쉬는 구간(서울 시각 "HH:MM", 끝은 그 시각 직전까지). */
export interface CallGapBreak {
  label: string;
  start: string;
  end: string;
}

export const CALL_GAP_BREAKS_KST: ReadonlyArray<CallGapBreak> = [
  { label: "점심", start: "12:00", end: "13:00" },
  { label: "쉬는 시간", start: "15:00", end: "15:20" },
];

/** 밀리초 구간 [start, end). */
export interface MsInterval {
  start: number;
  end: number;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function hhmmMs(v: string): number {
  const m = HHMM.exec(v);
  if (!m) throw new Error(`쉬는 구간 시각은 "HH:MM" 이어야 합니다: ${v}`);
  return (Number(m[1]) * 60 + Number(m[2])) * 60 * 1000;
}

/** [fromMs, toMs) 가 걸친 서울 날짜마다의 쉬는 구간(밀리초). 서울 자정에서 끝나는 범위는 그다음 날을 넣지 않는다. 거꾸로 된 범위는 빈 목록. */
export function callGapBreakIntervalsMs(
  fromMs: number,
  toMs: number,
  breaks: ReadonlyArray<CallGapBreak> = CALL_GAP_BREAKS_KST,
): MsInterval[] {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return [];
  const firstDay = Math.floor((fromMs + KST_OFFSET_MS) / DAY_MS);
  // 끝은 열린 경계라 toMs 가 꼭 서울 자정이면 그 날은 0ms 도 걸치지 않는다.
  const lastDay = Math.ceil((toMs + KST_OFFSET_MS) / DAY_MS) - 1;
  const out: MsInterval[] = [];
  for (let d = firstDay; d <= lastDay; d++) {
    const midnight = d * DAY_MS - KST_OFFSET_MS;
    for (const b of breaks) out.push({ start: midnight + hhmmMs(b.start), end: midnight + hhmmMs(b.end) });
  }
  return out;
}

/** 겹치거나 맞닿은 구간을 합친다(시작 순). */
export function mergeMsIntervals(list: ReadonlyArray<MsInterval>): MsInterval[] {
  const sorted = list.filter((v) => v.end > v.start).sort((a, b) => a.start - b.start);
  const out: MsInterval[] = [];
  for (const v of sorted) {
    const last = out[out.length - 1];
    if (last && v.start <= last.end) last.end = Math.max(last.end, v.end);
    else out.push({ start: v.start, end: v.end });
  }
  return out;
}

/**
 * 앞 통화가 끝난 때(fromMs)부터 다음 통화 시작(toMs)까지의 공백(초, 소수 그대로).
 * 점심·쉬는 시간과 extra(그 사람의 휴가 시간 등)가 이 사이에 겹친 만큼 뺀다 — 같은 시간을 두 번 빼지 않는다.
 * 거꾸로 되었거나 숫자가 아니면 0.
 */
export function effectiveGapSec(fromMs: number, toMs: number, extra: ReadonlyArray<MsInterval> = []): number {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return 0;
  const cut = mergeMsIntervals(
    [...callGapBreakIntervalsMs(fromMs, toMs), ...extra].map((v) => ({
      start: Math.max(v.start, fromMs),
      end: Math.min(v.end, toMs),
    })),
  );
  const covered = cut.reduce((n, v) => n + (v.end - v.start), 0);
  return Math.max(0, toMs - fromMs - covered) / 1000;
}
