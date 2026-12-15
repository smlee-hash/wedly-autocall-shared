// 「영업자별 시간당 통화」 표의 칸 순서·줄 순서·칸 글자(0.9.18, 대표님 지시 2026-12-16).
// 칸 순서: 영업자 > 방문 접수 수 > 첫 통화 > 마지막 통화 > 실 근무 시간 > 전화 건 수 > 실제 연결 수 > 시간당 전화 수 >
//          시간당 실제 연결 수 > 연결률 > 전화 건 시간 > 실제 통화 시간 > 1콜당 평균 통화 시간 > 다음 통화 대기 시간
// 줄 순서: 방문 접수 수 많은 순(같으면 받은 순서 그대로 — 서버는 시간당 전화 많은 순으로 보낸다).
// ERP 「리플로 콜 통계」 창·슬랙 보고·두 앱의 콜 통계판이 같은 칸·같은 순서를 쓰도록 순수 함수로 둔다(React·브라우저 전역 없음).
import { formatPerHour } from "../rules/hourly";
import { formatCallSpan } from "./primary-autocall-view";
import type { PrimaryHourlyByStaff } from "./types";

/** 칸 머리 글자 — 화면 표·슬랙 보고가 같은 이름을 쓴다(영업자 칸은 따로 그린다). */
export const HOURLY_BY_STAFF_COLUMNS = [
  "방문 접수 수",
  "첫 통화",
  "마지막 통화",
  "실 근무 시간",
  "전화 건 수",
  "실제 연결 수",
  "시간당 전화 수",
  "시간당 실제 연결 수",
  "연결률",
  "전화 건 시간",
  "실제 통화 시간",
  "1콜당 평균 통화 시간",
  "다음 통화 대기 시간",
] as const;

/**
 * 방문 접수 수 많은 순으로 다시 세운다. 같은 수끼리는 받은 순서를 지킨다(안정 정렬).
 * 방문 접수 칸이 없는 옛 서버 응답은 모두 0 으로 보고 받은 순서 그대로 둔다.
 */
export function sortHourlyByVisits<T extends Pick<PrimaryHourlyByStaff, "visitCount">>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (b.row.visitCount ?? 0) - (a.row.visitCount ?? 0) || a.index - b.index)
    .map((x) => x.row);
}

const clockFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });

/**
 * 첫 통화·마지막 통화 글자. 하루만 고른 기간이면 「09:12」, 여러 날이면 그 시각의 날짜를 앞에 붙인다(「12/15 09:12」).
 * 값이 없거나 읽을 수 없으면 「-」.
 */
export function formatHourlyClock(iso: string | null | undefined, multiDay: boolean): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const clock = clockFmt.format(d);
  if (!multiDay) return clock;
  const parts = dayFmt.formatToParts(d);
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${m}/${day} ${clock}`;
}

function countText(n: number | undefined): string {
  return typeof n === "number" ? n.toLocaleString("ko-KR") : "-";
}

/** 시간 칸 — 칸이 없는 옛 응답(undefined)은 「-」, 값이 null 이어도 「-」 */
function spanText(sec: number | null | undefined): string {
  return sec === undefined ? "-" : formatCallSpan(sec);
}

/**
 * 한 줄의 칸 글자(HOURLY_BY_STAFF_COLUMNS 와 같은 순서·같은 개수). 통화가 없는 줄(방문접수만 있는 줄)은 시간 칸이 「-」.
 * @param multiDay 고른 기간이 여러 날인가 — 첫 통화·마지막 통화에 날짜를 붙인다
 */
export function hourlyByStaffCells(h: PrimaryHourlyByStaff, multiDay: boolean): string[] {
  const noCalls = h.calls <= 0;
  return [
    countText(h.visitCount),
    formatHourlyClock(h.firstCallAt, multiDay),
    formatHourlyClock(h.lastCallAt, multiDay),
    noCalls ? "-" : formatCallSpan(h.activeSec),
    countText(h.calls),
    countText(h.connectedCalls),
    formatPerHour(h.callsPerHour),
    formatPerHour(h.connectedPerHour),
    h.connectRate !== null ? `${h.connectRate}%` : "-",
    noCalls ? "-" : spanText(h.totalSec),
    noCalls ? "-" : spanText(h.talkSec),
    spanText(h.avgTalkSec),
    spanText(h.avgGapSec),
  ];
}
