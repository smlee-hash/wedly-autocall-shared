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

// ───── 칸 끌어서 순서 바꾸기(0.9.20, 2026-12-16 대표님 요청) ─────
// 순서는 앱이 넘긴 주소 한 곳(ERP DB)에 저장돼 모든 화면이 같이 쓴다. 「영업자」 칸은 늘 맨 앞이라 순서에 넣지 않는다(13칸만).
// 아래는 화면·서버(저장 통로)가 함께 쓰는 순수 함수라 React 를 가져오지 않는다.

/** 순서를 바꿀 수 있는 칸 이름(영업자 칸 제외) */
export type HourlyColumn = (typeof HOURLY_BY_STAFF_COLUMNS)[number];

/** 저장된 순서가 없을 때의 순서 — 지금 칸 목록 그대로라 처음 화면은 바뀌지 않는다 */
export const DEFAULT_HOURLY_COL_ORDER: readonly HourlyColumn[] = HOURLY_BY_STAFF_COLUMNS;

/** 저장 요청 몸통의 순서 배열 길이 한도 — 넘으면 거절한다 */
export const HOURLY_COL_ORDER_MAX_ITEMS = 50;

export const HOURLY_COL_ORDER_HINT = "칸 제목을 끌어 순서를 바꿀 수 있습니다. 바꾼 순서는 모든 사람에게 똑같이 보입니다.";
export const HOURLY_COL_ORDER_SAVED_MESSAGE = "칸 순서를 저장했습니다. 모든 사람에게 같은 순서로 보입니다.";
export const HOURLY_COL_ORDER_CONFLICT_MESSAGE = "다른 사람이 먼저 칸 순서를 바꿨습니다. 최신 순서를 불러왔습니다.";
export const HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE = "칸 순서를 저장하지 못했습니다.";

const COL_ORDER_BODY_INVALID = "칸 순서 형식이 올바르지 않습니다.";
const COL_ORDER_VERSION_INVALID = "칸 순서 세대 값이 올바르지 않습니다.";

function isHourlyColumn(v: unknown): v is HourlyColumn {
  return typeof v === "string" && (HOURLY_BY_STAFF_COLUMNS as readonly string[]).includes(v);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 세대 값 — 0 이상 정수만 받고 아니면 null */
function readVersion(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}

/**
 * 저장돼 있던(또는 받은) 순서를 늘 13칸으로 정리한다. 배열이 아니면 기본 순서(새 배열).
 * 모르는 값·「영업자」·글자가 아닌 값은 버리고 중복은 처음 것만 남긴다. 빠진 칸은 기본 순서에서 바로 앞 칸 뒤에 끼운다(맨 앞 칸이면 맨 앞).
 */
export function sanitizeHourlyColOrder(raw: unknown): HourlyColumn[] {
  if (!Array.isArray(raw)) return [...DEFAULT_HOURLY_COL_ORDER];
  const out: HourlyColumn[] = [];
  for (const v of raw) {
    if (isHourlyColumn(v) && !out.includes(v)) out.push(v);
  }
  // 기본 순서대로 훑으며 채우므로 바로 앞 칸은 이미 결과에 들어 있다
  DEFAULT_HOURLY_COL_ORDER.forEach((column, i) => {
    if (out.includes(column)) return;
    const prev = i > 0 ? DEFAULT_HOURLY_COL_ORDER[i - 1] : undefined;
    out.splice(prev === undefined ? 0 : out.indexOf(prev) + 1, 0, column);
  });
  return out;
}

export function sameHourlyColOrder(a: readonly HourlyColumn[], b: readonly HourlyColumn[]): boolean {
  return a.length === b.length && a.every((column, i) => column === b[i]);
}

/**
 * 끌어 놓은 칸 자리로 옮긴다(새 배열). 오른쪽으로 끌면 놓은 칸 바로 뒤, 왼쪽으로 끌면 바로 앞에 들어간다.
 * 같은 칸이거나 둘 중 하나가 순서에 없으면 같은 순서의 새 배열.
 */
export function moveHourlyColumn(order: readonly HourlyColumn[], from: HourlyColumn, to: HourlyColumn): HourlyColumn[] {
  const fromAt = order.indexOf(from);
  const toAt = order.indexOf(to);
  if (from === to || fromAt < 0 || toAt < 0) return [...order];
  const rest = order.filter((column) => column !== from);
  const at = rest.indexOf(to);
  rest.splice(fromAt < toAt ? at + 1 : at, 0, from);
  return rest;
}

/** 한 줄의 칸 글자(hourlyByStaffCells 결과, 기본 순서)를 바뀐 순서로 늘어놓는다. 글자가 모자라면 「-」. */
export function hourlyCellsInOrder(
  cells: readonly string[],
  order: readonly HourlyColumn[],
): Array<{ column: HourlyColumn; text: string }> {
  return order.map((column) => ({ column, text: cells[HOURLY_BY_STAFF_COLUMNS.indexOf(column)] ?? "-" }));
}

/** 굵은 글씨·강조색은 자리가 아니라 칸 이름을 따른다 — 방문 접수 수(정렬 기준)는 굵게+강조, 시간당 전화 수는 굵게. */
export function hourlyColumnEmphasis(column: HourlyColumn): { bold: boolean; accent: boolean } {
  if (column === "방문 접수 수") return { bold: true, accent: true };
  if (column === "시간당 전화 수") return { bold: true, accent: false };
  return { bold: false, accent: false };
}

/**
 * 순서 읽기(GET) 응답 `{ success, data: { colOrder, version, canEdit } }` 를 읽는다.
 * success 가 true 이고 data 가 있으며 colOrder 가 배열(또는 저장된 적 없음 null)일 때만 — 아니면 null.
 * 순서는 정리하고, 세대는 0 이상 정수가 아니면 0, canEdit 은 정확히 true 일 때만 true.
 */
export function parseHourlyColOrderGet(json: unknown): { colOrder: HourlyColumn[]; version: number; canEdit: boolean } | null {
  if (!isRecord(json) || json.success !== true || !isRecord(json.data)) return null;
  const { colOrder, version, canEdit } = json.data;
  if (colOrder !== null && !Array.isArray(colOrder)) return null;
  return { colOrder: sanitizeHourlyColOrder(colOrder), version: readVersion(version) ?? 0, canEdit: canEdit === true };
}

/** 순서 저장(PUT) 요청 몸통 읽기 — 서버가 쓴다. 순서는 정리해서 돌려준다. */
export function readHourlyColOrderPutBody(
  body: unknown,
): { ok: true; colOrder: HourlyColumn[]; baseVersion: number } | { ok: false; message: string } {
  if (!isRecord(body) || !Array.isArray(body.colOrder) || body.colOrder.length > HOURLY_COL_ORDER_MAX_ITEMS) {
    return { ok: false, message: COL_ORDER_BODY_INVALID };
  }
  const baseVersion = readVersion(body.baseVersion);
  if (baseVersion === null) return { ok: false, message: COL_ORDER_VERSION_INVALID };
  return { ok: true, colOrder: sanitizeHourlyColOrder(body.colOrder), baseVersion };
}

/** 서버가 준 안내 글(`error.message`) — 없거나 빈 글이면 null */
function serverMessage(json: unknown): string | null {
  if (!isRecord(json) || !isRecord(json.error)) return null;
  const m = json.error.message;
  return typeof m === "string" && m.trim() !== "" ? m : null;
}

/** 저장 응답의 `data` 에서 순서·세대를 읽는다 — 순서가 배열이 아니거나 세대가 깨졌으면 null */
function readSavedOrder(json: unknown): { colOrder: HourlyColumn[]; version: number } | null {
  if (!isRecord(json) || !isRecord(json.data) || !Array.isArray(json.data.colOrder)) return null;
  const version = readVersion(json.data.version);
  return version === null ? null : { colOrder: sanitizeHourlyColOrder(json.data.colOrder), version };
}

/**
 * 순서 저장(PUT) 응답 읽기.
 *  200 → ok(서버가 정리한 순서·새 세대) · 409 → conflict(최신 순서·세대와 안내 글) · 403 → error + forbidden · 그 밖 → error.
 * 409 인데 최신 값이 깨졌으면 그 값으로 다시 저장해 계속 충돌하지 않게 error 로 본다. 서버 글이 없으면 저장 실패 글.
 */
export function interpretHourlyColOrderPut(
  status: number,
  json: unknown,
):
  | { action: "ok"; colOrder: HourlyColumn[]; version: number }
  | { action: "conflict"; colOrder: HourlyColumn[]; version: number; message: string }
  | { action: "error"; message: string; forbidden: boolean } {
  const message = serverMessage(json);
  if (status === 409) {
    const latest = readSavedOrder(json);
    if (latest) return { action: "conflict", ...latest, message: message ?? HOURLY_COL_ORDER_CONFLICT_MESSAGE };
    return { action: "error", message: message ?? HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE, forbidden: false };
  }
  if (status === 403) return { action: "error", message: message ?? HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE, forbidden: true };
  if (status >= 200 && status < 300 && isRecord(json) && json.success === true) {
    const saved = readSavedOrder(json);
    if (saved) return { action: "ok", ...saved };
  }
  return { action: "error", message: message ?? HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE, forbidden: false };
}
