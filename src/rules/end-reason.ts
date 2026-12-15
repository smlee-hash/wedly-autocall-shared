// 오토콜 끝난 이유(NO.989, 0.9.17) — 안 받은 통화가 얼마나 울렸고 왜 끝났는지.
// 업무폰 앱이 통화마다 endReason·ringSec 를 남긴다(ERP src/lib/services/autocall/rules.ts END_REASONS 와 같은 값).
// 통화 녹음 카드·콜 통계(화면)와 ERP 녹음 목록·통계 계산(서버)이 같이 쓴다. React·브라우저 전역 없음.
import { formatRecordingTalk } from "./recordings";

/** 업무폰 앱이 남기는 끝난 이유 — 받은 통화는 hangup(정상 종료)이라 서버는 안 받은 통화에만 이유를 보낸다. */
export const AUTOCALL_END_REASONS = ["no-answer", "busy", "rejected", "hangup", "failed", "staff-stop", "incoming", "lost"] as const;
export type AutocallEndReason = (typeof AUTOCALL_END_REASONS)[number];

/** 이유 기록이 없는 안 받은 통화를 셀 때 쓰는 열쇠(통계 이유별 건수). 거르기 값으로는 받지 않는다. */
export const END_REASON_UNKNOWN = "unknown";
export const END_REASON_UNKNOWN_LABEL = "이유 기록 없음";

/** 표 칸에 짧게 — 「거절 · 14초 울림」 */
export const END_REASON_SHORT_LABEL: Record<AutocallEndReason, string> = {
  "no-answer": "부재",
  busy: "통화 중",
  rejected: "거절",
  hangup: "직접 끊음",
  failed: "연결 실패",
  "staff-stop": "멈춤",
  incoming: "다른 전화 옴",
  lost: "소식 끊김",
};

/** 거르기 선택지·통계 설명에 — 「끝난 이유 · 상대 거절」 */
export const END_REASON_LABEL: Record<AutocallEndReason, string> = {
  "no-answer": "끝까지 안 받음",
  busy: "통화 중",
  rejected: "상대 거절",
  hangup: "영업자가 끊음",
  failed: "연결 실패",
  "staff-stop": "영업자 멈춤",
  incoming: "다른 전화 옴",
  lost: "소식 끊김",
};

/** 보이는 순서 — 건수가 같을 때와 거르기 선택지 순서. 자주 나오는 이유가 앞. */
export const END_REASON_ORDER: ReadonlyArray<AutocallEndReason> = [
  "no-answer",
  "staff-stop",
  "rejected",
  "hangup",
  "failed",
  "busy",
  "incoming",
  "lost",
];

/** 이유별 건수 — 열쇠는 AutocallEndReason 또는 END_REASON_UNKNOWN. 옛 서버는 보내지 않는다. */
export type EndReasonCounts = Partial<Record<AutocallEndReason | typeof END_REASON_UNKNOWN, number>>;

const KNOWN = new Set<string>(AUTOCALL_END_REASONS);

export function isEndReason(v: unknown): v is AutocallEndReason {
  return typeof v === "string" && KNOWN.has(v);
}

function positiveSec(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * 안 받은 통화의 「통화 시간」 칸 — 「거절 · 14초 울림」. 울린 시간이 0·빈 값이면 이유만(「연결 실패」).
 * 모르는 이유·빈 이유(업무폰이 이유를 남기기 전의 옛 통화)면 울린 시간만(「14초 울림」).
 * 이유도 울린 시간도 없으면 null — 화면은 지금 글(0초 등)을 그대로 쓴다(옛 서버 응답).
 */
export function formatEndReasonCell(reason: string | null | undefined, ringSec: number | null | undefined): string | null {
  const sec = positiveSec(ringSec);
  const ring = sec > 0 ? `${formatRecordingTalk(sec)} 울림` : null;
  if (!isEndReason(reason)) return ring;
  const label = END_REASON_SHORT_LABEL[reason];
  return ring ? `${label} · ${ring}` : label;
}

/**
 * 상세 창(세일즈 진단 통화 상세 등)의 긴 이름 — 「상대 거절 · 14초 울림」.
 * 모르는 이유·빈 이유면 「이유 기록 없음 · 14초 울림」, 울린 시간도 없으면 null.
 */
export function formatEndReasonDetail(reason: string | null | undefined, ringSec: number | null | undefined): string | null {
  const sec = positiveSec(ringSec);
  const ring = sec > 0 ? `${formatRecordingTalk(sec)} 울림` : null;
  if (!isEndReason(reason)) return ring ? `${END_REASON_UNKNOWN_LABEL} · ${ring}` : null;
  const label = END_REASON_LABEL[reason];
  return ring ? `${label} · ${ring}` : label;
}

/** 받은 통화의 울린 시간 — 「12초 울린 뒤 받음」. 0·빈 값이면 null(안 보인다). */
export function formatAnsweredRing(ringSec: number | null | undefined): string | null {
  const sec = positiveSec(ringSec);
  return sec > 0 ? `${formatRecordingTalk(sec)} 울린 뒤 받음` : null;
}

function countOf(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** 이유별 건수 합(아는 이유 + 기록 없음). 모르는 열쇠·음수는 뺀다. */
export function sumReasonCounts(counts: EndReasonCounts | Record<string, number> | null | undefined): number {
  if (!counts) return 0;
  const c = counts as Record<string, unknown>;
  let sum = countOf(c[END_REASON_UNKNOWN]);
  for (const r of AUTOCALL_END_REASONS) sum += countOf(c[r]);
  return sum;
}

/**
 * 미연결 이유별 건수 한 줄 — 「부재 18 · 멈춤 12 · 거절 7 · 직접 끊음 4 · 연결 실패 1」.
 * 0건은 빼고 많은 순, 같으면 END_REASON_ORDER 순, 기록 없음은 맨 뒤. 비었으면 빈 글.
 */
export function formatReasonSplit(counts: EndReasonCounts | Record<string, number> | null | undefined): string {
  if (!counts) return "";
  const c = counts as Record<string, unknown>;
  const parts = END_REASON_ORDER.map((r, i) => ({ label: END_REASON_SHORT_LABEL[r], n: countOf(c[r]), i }))
    .filter((p) => p.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((p) => `${p.label} ${p.n.toLocaleString("ko-KR")}`);
  const unknown = countOf(c[END_REASON_UNKNOWN]);
  if (unknown > 0) parts.push(`${END_REASON_UNKNOWN_LABEL} ${unknown.toLocaleString("ko-KR")}`);
  return parts.join(" · ");
}

/**
 * 끝난 이유 거르기 값 — 기존 「결과」 거르기 칸(result)에 실어 보낸다.
 * 일루아 중계가 date·userId·result·has·q 다섯 칸만 넘기므로 새 칸을 만들지 않는다.
 */
export const END_REASON_FILTER_PREFIX = "end:";

export function endReasonFilterValue(reason: AutocallEndReason): string {
  return `${END_REASON_FILTER_PREFIX}${reason}`;
}

/** end:<아는 이유> 일 때만 그 이유, 아니면 null(결과 거르기로 본다). 앞뒤 빈칸·대문자는 받지 않는다. */
export function parseEndReasonFilter(value: string | null | undefined): AutocallEndReason | null {
  if (typeof value !== "string" || !value.startsWith(END_REASON_FILTER_PREFIX)) return null;
  const reason = value.slice(END_REASON_FILTER_PREFIX.length);
  return isEndReason(reason) ? reason : null;
}

/** 거르기 선택지 이름 — 「끝난 이유 · 상대 거절」 */
export function endReasonFilterLabel(reason: AutocallEndReason): string {
  return `끝난 이유 · ${END_REASON_LABEL[reason]}`;
}

/** 총 발신 시간에 더할 한 통의 값 = 울린 시간 + 통화 시간(초, 정수). 빈 값·음수는 0. */
export function dialSecOf(ringSec: number | null | undefined, talkSec: number | null | undefined): number {
  return positiveSec(ringSec) + positiveSec(talkSec);
}
