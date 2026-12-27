// 통화 종료 주체(NO.976, 0.9.44) — 연결된 오토콜 통화를 누가 먼저 끊었는지.
// 「통화 녹음」 카드·콜 통계(화면)와 ERP 녹음 목록 거르기·통계 계산(서버)이 같이 쓴다. React·fetch·브라우저 전역 없음.

/** 서버가 통화 줄 `endedBy` 에 싣는 값 */
export const AUTOCALL_ENDED_BY = ["staff", "customer", "erp-stop", "unknown"] as const;
export type AutocallEndedBy = (typeof AUTOCALL_ENDED_BY)[number];

export const ENDED_BY_LABEL: Record<AutocallEndedBy, string> = {
  staff: "영업자 선끊기",
  customer: "고객 종료",
  "erp-stop": "ERP 멈춤",
  unknown: "—",
};
export const ENDED_BY_NONE = "—";
export const ENDED_BY_COLUMN_LABEL = "종료 주체";
export const STAFF_HANGUP_FILTER_LABEL = "영업자 선끊기만 보기";
export const STAFF_HANGUP_COLUMN_LABEL = "영업자 선끊기";
/** 녹음 목록 주소의 거르기 칸 — endedBy=staff */
export const ENDED_BY_QUERY_KEY = "endedBy";
/** 짧은 통화 기준(초, 이하) */
export const SHORT_CALL_MAX_SEC = 10;
export const SHORT_CALL_LABEL = "짧은 통화";
export const STAFF_HANGUP_NOTE =
  "영업자 선끊기 = 연결된 통화 중 영업자가 먼저 끊은 통화 수(기계 응답 결과와 ERP 멈춤은 빼고, 종료 주체 기록이 없는 지난 통화·옛 앱 통화는 세지 않음)";

const KNOWN = new Set<string>(AUTOCALL_ENDED_BY);

export function isEndedBy(v: unknown): v is AutocallEndedBy {
  return typeof v === "string" && KNOWN.has(v);
}

/** 아는 값이면 이름, 빈 값·모르는 값은 「—」 */
export function formatEndedBy(v: string | null | undefined): string {
  return isEndedBy(v) ? ENDED_BY_LABEL[v] : ENDED_BY_NONE;
}

/**
 * 짧은 통화인가 — `endedBy` 칸이 있는 줄(빈 글 포함)만 본다. 서버가 「연결된 오토콜 통화」에만 칸을 싣기 때문이다.
 * 칸이 없으면(미연결·업무폰 통화·기계 응답 결과·옛 서버) 거짓.
 */
export function isShortCall(endedBy: string | null | undefined, talkSec: number | null | undefined): boolean {
  return (
    typeof endedBy === "string" &&
    typeof talkSec === "number" &&
    Number.isFinite(talkSec) &&
    talkSec >= 0 &&
    talkSec <= SHORT_CALL_MAX_SEC
  );
}

/** 영업자 선끊기로 셀 통화인가 — 기계 응답 결과는 뺀다. ERP 통계·목록 거르기가 같이 쓴다. */
export function isStaffHangup(endedBy: string | null | undefined, isMachine: boolean): boolean {
  return endedBy === "staff" && !isMachine;
}
