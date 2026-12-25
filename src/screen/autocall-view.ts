// NO.775 오토콜 화면의 순수 규칙 — React·fetch·Date.now 없이 서버 상태에서 모드·글·표를 끌어낸다(시험: autocall-view.test.ts).
// 화면 글은 승인 시안(docs/previews/2026-11-18-no775-autocall.html)의 renderStart·renderNow·finishSaved 와 한 글자도 다르지 않게 한다.
// 재작업(11-19): 목록 화면 안의 막대·통화 칸으로 옮기며 목록 이름·탭 막기·통화 칸·한가할 때 물음 간격을 더하고 결과 창 규칙은 통화 칸으로 바꿨다.
import { filterCategory, operatorsFor, type FilterCondition, type OperatorOption } from "@wedly/ui-shared";
import {
  EXCLUSION_DISPLAY_ORDER,
  EXCLUSION_LABELS,
  isOutdatedApp,
  OUTDATED_APP_MESSAGE,
  resultBadgeVariant,
  ROUND_DONE_STOP_REASON,
  type AutocallPreview,
  type AutocallRound,
  type AutocallScreenState,
  type AutocallSettings,
  type AutocallState,
  type ExclusionReason,
  type HoursPreset,
} from "../rules";
import type { AutocallSource } from "./autocall-source";
import { deadNumberViewOf, type DeadNumberView } from "./dead-number";

// 응답 타입은 rules/types.ts 가 갖는다 — 예전 import 자리를 지키려고 같은 이름으로 다시 내보낸다.
export type { AutocallPreview, AutocallScreenState };
export type AutocallDevice = NonNullable<AutocallState["device"]>;
export type NowMode = "idle" | "dialing" | "connected" | "result" | "paused";
export type PillTone = "stop" | "live" | "ok";
export type BadgeVariant = ReturnType<typeof resultBadgeVariant>;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE_PHONE = "오토콜 시작을 누르면 여기에 거는 번호가 뜹니다";
const SAVED_DURING_CALL = "결과를 저장했습니다 — 통화가 끝나면 다시 시작할 수 있습니다";
const NO_CALLABLE_TEXT = "이 목록에는 지금 걸 수 있는 번호가 없습니다";

const pad2 = (n: number): string => String(n).padStart(2, "0");

// 같은 KST 날인지만 보면 되어 날짜 글자 대신 KST 기준 날 번호로 비교한다. 읽을 수 없는 시각이면 null.
function kstDayIndex(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor((ms + KST_OFFSET_MS) / DAY_MS);
}

// ── 시간 글 ──

/** 시안 fmt — 0 이하 「0초」, 60 미만 「N초」, 이상 「M분 SS초」. 소수는 버린다. */
export function fmtDuration(sec: number): string {
  const total = Number.isFinite(sec) ? Math.floor(sec) : 0;
  if (total <= 0) return "0초";
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes > 0 ? `${minutes}분 ${pad2(rest)}초` : `${rest}초`;
}

/** 통화 시계 「m:ss」 — 음수는 0 */
export function talkClock(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

/** KST 「HH:MM」 */
export function kstHm(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const minuteOfDay = Math.floor(((ms + KST_OFFSET_MS) % DAY_MS) / 60_000);
  return `${pad2(Math.floor(minuteOfDay / 60))}:${pad2(minuteOfDay % 60)}`;
}

/** 서버가 알려 준 시각에 읽은 뒤 흐른 시간을 더한 「지금」 — 직원 PC 시계를 믿지 않으려고 화면 시계는 모두 이 값으로 센다. */
export function serverClock(serverNowIso: string, fetchedAtMs: number, nowMs: number): number {
  return Date.parse(serverNowIso) + (nowMs - fetchedAtMs);
}

function elapsedSec(fromIso: string, serverNowMs: number): number {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from)) return 0;
  return Math.max(0, Math.floor((serverNowMs - from) / 1000));
}

// ── 설정 선택지 글 ──

export const ringOptionLabel = (n: number): string => `${n}초`;
export const retryOptionLabel = (n: number): string => (n === 0 ? "안 함" : `${n}번`);
export const gapOptionLabel = (n: number): string => (n === 1 ? "다음 날" : `${n}일 뒤`);
/** NO.1090 오늘 건 번호 다시 걸기 — 하루에 몇 번까지 */
export const redialOptionLabel = (n: number): string => (n === 0 ? "안 함" : `하루 ${n}번`);
export const hoursLabel = (p: HoursPreset): string => `평일 ${p.start} ~ ${p.end}`;
/** 거는 시간 선택칸의 값 */
export const hoursKey = (p: HoursPreset): string => `${p.start}-${p.end}`;

/** 보기 전용 설정 창의 규칙 줄 — ERP 설정 창과 같은 칸 이름·차례. 다시 걸기를 안 하면 간격은 뜻이 없어 줄을 뺀다. */
export function ruleRows(settings: Pick<AutocallSettings, "ringTimeoutSec" | "retryMax" | "retryGapDays" | "hours" | "redialPerDay">): { label: string; value: string }[] {
  const rows = [
    { label: "안 받으면 끊는 시간", value: ringOptionLabel(settings.ringTimeoutSec) },
    { label: "부재 번호 먼저 다시 걸기", value: retryOptionLabel(settings.retryMax) },
  ];
  if (settings.retryMax !== 0) rows.push({ label: "다시 걸기 간격", value: gapOptionLabel(settings.retryGapDays) });
  rows.push({ label: "거는 시간", value: hoursLabel(settings.hours) });
  if (settings.redialPerDay !== undefined) rows.push({ label: "오늘 건 번호 다시 걸기", value: redialOptionLabel(settings.redialPerDay) });
  return rows;
}

/** 보기 전용 설정 창의 「어느 번호에 거나」 안내 — 줄 모드는 화면에 보이는 줄, 목록 모드는 고른 목록의 줄 */
export function targetNote(kind: AutocallSource["kind"], listNoun: string): string {
  if (kind === "entries") return "걸 번호는 지금 표에 보이는 줄입니다. 표 위 필터·검색으로 줄을 좁히면 그 줄에만 겁니다.";
  return `걸 번호는 지금 고른 ${listNoun}의 줄입니다.`;
}

// ── 멈춘 까닭 ──

/** 0.8.0 필터 안 번호를 한 번씩 다 걸었다 — 멈춘 까닭 글이자 막대 글(시안 그대로) */
export const ROUND_DONE_TEXT = "필터 안 번호를 한 번씩 다 걸었습니다";
/** 0.8.0 처음부터 다시 걸도록 했지만 필터 안 번호가 모두 오늘 건 번호라 내일부터 거는 경우의 막대 글(시안 그대로) */
export const ROUND_RESTARTED_TODAY_TEXT = "처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다";

/** 업무폰 앱 AppText.stopWhy 와 같은 표 — 모르는 까닭·빈 글은 한 줄로 덮는다. */
export function stopText(reason: string): string {
  switch (reason) {
    case ROUND_DONE_STOP_REASON:
      return ROUND_DONE_TEXT;
    case "staff-stop":
      return "직원이 멈춤";
    case "incoming":
      return "걸려 온 전화가 있어 멈췄습니다";
    case "hours":
      return "거는 시간이 끝나 멈췄습니다";
    case "unpaired":
    case "device-changed":
      return "업무폰 연결을 끊었습니다";
    case "empty":
      return "목록의 번호를 모두 걸었습니다";
    case "dial-failed":
      return "전화를 걸지 못해 멈췄습니다";
    case "dialer-role":
      return "업무폰의 통화 읽기가 꺼져 멈췄습니다";
    case "device-lost":
      return "업무폰 소식이 끊겨 멈췄습니다";
    case "auth-revoked":
      return "오토콜 사용 권한이 없어 멈췄습니다";
    case "list-changed":
      return "쓰는 DB가 바뀌어 멈췄습니다";
    case "connected":
      return "받은 통화가 있어 멈췄습니다";
    default:
      return "오토콜이 멈췄습니다";
  }
}

/** 지난 멈춤 글 — 열린 실행이 없고, 서버 시각 기준 같은 KST 날에 멈춘 것만 보인다. */
export function pauseText(s: AutocallScreenState): string | null {
  if (s.run !== null) return null;
  const stop = s.lastStop;
  if (stop === null || stop.endedAt === null) return null;
  const stoppedDay = kstDayIndex(stop.endedAt);
  if (stoppedDay === null || stoppedDay !== kstDayIndex(s.serverNow)) return null;
  // 받은 통화로 멈췄는데 결과가 이미 저장됐으면 시안 finishSaved 글, 아직 안 썼으면 통화 칸이 말한다.
  if (stop.stopReason === "connected") return s.pendingResult === null ? "결과를 저장했습니다" : null;
  return stopText(stop.stopReason);
}

// ── 지금 칸 ──

/** 시안의 다섯 모드 — 받은 통화가 가장 앞, 그다음 거는 중, 결과 기다림, 열린 실행, 오늘 멈춤 순이다. */
export function nowMode(s: AutocallScreenState): NowMode {
  if (s.current !== null) return s.current.status === "active" ? "connected" : "dialing";
  if (s.pendingResult !== null) return "result";
  if (s.run !== null && s.run.status === "running") return "dialing";
  if (pauseText(s) !== null) return "paused";
  return "idle";
}

export function statePill(mode: NowMode): { label: string; tone: PillTone } {
  switch (mode) {
    case "dialing":
      return { label: "거는 중", tone: "live" };
    case "connected":
      return { label: "연결됨", tone: "ok" };
    case "result":
      return { label: "결과 입력 기다림", tone: "ok" };
    default:
      return { label: "멈춤", tone: "stop" };
  }
}

const PILL_BASE = "inline-flex h-7 items-center rounded-full border px-3 text-[12.5px] font-semibold";
const PILL_TONE: Record<PillTone, string> = {
  stop: "border-wedly-bd bg-white text-wedly-t2",
  live: "border-wedly-bd-blue bg-white text-wedly-accent-ink",
  ok: "border-wedly-bd-green bg-wedly-bg-green text-wedly-green-ink",
};

/** 상태 알약 모양 — 통화 칸의 알약 모양 */
export function pillClass(tone: PillTone): string {
  return `${PILL_BASE} ${PILL_TONE[tone]}`;
}

/** 받은 통화가 아직 이어지는데 결과는 이미 저장한 때 */
export function isSavedDuringCall(s: AutocallScreenState): boolean {
  return s.current?.status === "active" && s.pendingResult === null;
}

export interface NowProgress {
  company: string;
  phone: string;
  barPct: number;
  text: string;
}

export function nowProgress(s: AutocallScreenState, serverNowMs: number): NowProgress {
  const mode = nowMode(s);
  const { current, pendingResult } = s;
  if (mode === "connected" && current !== null) {
    const talkSec = elapsedSec(current.answeredAt ?? current.startedAt, serverNowMs);
    return { company: current.companyName, phone: current.phoneMasked, barPct: 100, text: `통화 ${talkClock(talkSec)}` };
  }
  if (mode === "dialing") {
    if (current === null) return { company: "—", phone: "업무폰이 다음 번호를 거는 중입니다", barPct: 0, text: "" };
    const limit = s.settings.ringTimeoutSec;
    const ringSec = Math.min(elapsedSec(current.startedAt, serverNowMs), limit);
    const barPct = limit > 0 ? Math.min(100, (ringSec * 100) / limit) : 0;
    return { company: current.companyName, phone: current.phoneMasked, barPct, text: `${ringSec}초 / ${limit}초` };
  }
  if (mode === "result" && pendingResult !== null) {
    return { company: pendingResult.companyName, phone: pendingResult.phoneMasked, barPct: 100, text: `통화 ${fmtDuration(pendingResult.talkSec)}` };
  }
  return { company: mode === "paused" ? (pauseText(s) ?? "—") : "—", phone: IDLE_PHONE, barPct: 0, text: "" };
}

// ── 시작 단추 ──

/**
 * 한 바퀴 상태(0.8.0) — done: 미리 세기가 「필터 안 번호를 한 번씩 다 걸었다」고 했다. restartedToday: 방금 처음부터 다시 걸도록 했는데 오늘 걸 번호가 0개다.
 * 옛 서버는 round 를 안 보내므로 둘 다 거짓(지금과 같다).
 */
export interface RoundStartState {
  done: boolean;
  restartedToday: boolean;
}
export const NO_ROUND: RoundStartState = { done: false, restartedToday: false };

/** 미리 세기의 round(없을 수 있다)와 「오늘 건 번호라 내일부터」 표시를 시작 단추 규칙의 입력으로 */
export function roundStartOf(round: AutocallRound | null | undefined, restartedToday = false): RoundStartState {
  return { done: round !== null && round !== undefined && round.done, restartedToday };
}

/**
 * 서버가 막는 차례 그대로 첫 까닭 하나 — 화면이 하나씩 더 막는 것은 이 다섯이다.
 * 지금 탭이 서버 목록에 없으면(지워진 탭 등) 막고, 내 오토콜 필터를 읽지 못했으면 막고(NO.803), 관리자 대상 조건에 맞는 DB 가 없으면 막고(NO.797),
 * 표에 보이는 줄 가운데 조건에 맞는 줄이 없어도 막고(줄 모드 narrow), 걸 수 있는 번호가 0개여도 막는다(아직 못 셌으면 null 이라 막지 않는다 — 이 마지막 까닭은 startBlock 이 가린다).
 * 0.8.0 한 바퀴를 다 걸어 0개인 것(round.done)은 막지 않는다 — 시작을 누르면 알림 창이 「처음부터 다시 걸까요?」를 묻는다. 앞선 까닭은 그대로 먼저 막는다.
 */
function startWhy(s: AutocallScreenState, mode: NowMode, tabOk: boolean, targetEmpty: boolean, filterEmpty: boolean): string {
  const device = s.device;
  if (device === null) return "업무폰을 먼저 연결해 주세요";
  if (isOutdatedApp(device.appVersion)) return OUTDATED_APP_MESSAGE;
  if (!device.dialerRole) return "업무폰 오토콜 앱에서 「통화 읽기 켜기」를 마쳐 주세요";
  if (!device.online) return "업무폰 앱이 꺼져 있거나 인터넷이 끊겼습니다";
  if (!s.withinHours) return `지금은 거는 시간이 아닙니다 (${hoursLabel(s.settings.hours)})`;
  if (mode === "result") return "통화 결과를 저장해야 다음 번호를 겁니다";
  if (!tabOk) return "이 탭은 오토콜 목록으로 쓸 수 없습니다";
  // NO.803 저장값을 읽지 못한 내 필터는 넓혀 걸지 않는다(서버도 409 로 막는다)
  if (s.myFilter.filters === null) return "내 오토콜 필터를 읽지 못했습니다. 설정에서 다시 저장해 주세요";
  if (targetEmpty) return "오토콜 대상 조건에 맞는 DB가 없습니다";
  if (filterEmpty) return "조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요";
  return "";
}

/** 걸 수 있는 번호가 0개일 때만 바꾸는 선택값(0.7.0 barView) — 안 주면 지금 동작 그대로. */
export interface StartBlockOptions {
  /** 0개일 때 보일 글 — 없으면 지금 쓰는 글 */
  noCallableText?: string;
  /** 참이면 0개여도 시작 단추를 막지 않는다(앱이 누를 때 알림을 띄운다). 이때 서 있는 글은 noCallableText 가 있을 때만 남는다 */
  allowEmptyStart?: boolean;
  /**
   * 0.8.0 한 바퀴 상태 — done 이면 걸 번호가 0개여도 막지 않고 막대 글 ROUND_DONE_TEXT 를 낸다(누르면 알림 창).
   * restartedToday 면 0개일 때 「오늘 건 번호라 내일부터」 글을 낸다. 안 주면 NO_ROUND(지금과 같다).
   */
  round?: RoundStartState;
}

export function startBlock(
  s: AutocallScreenState,
  callable: number | null,
  tabOk = true,
  targetEmpty = false,
  filterEmpty = false,
  options?: StartBlockOptions,
): { running: boolean; disabled: boolean; why: string } {
  const mode = nowMode(s);
  if (mode === "dialing" || mode === "connected") {
    return { running: true, disabled: true, why: isSavedDuringCall(s) ? SAVED_DURING_CALL : "" };
  }
  const why = startWhy(s, mode, tabOk, targetEmpty, filterEmpty);
  if (why !== "") return { running: false, disabled: true, why };
  const round = options?.round ?? NO_ROUND;
  // 한 바퀴를 다 걸었으면 막지 않고 막대 글만 낸다 — 앞선 까닭이 없을 때만(위에서 막혔으면 그 까닭이 우선)
  if (round.done) return { running: false, disabled: false, why: ROUND_DONE_TEXT };
  // 마지막 까닭 — 걸 수 있는 번호가 0개(아직 못 셌으면 null 이라 막지 않는다). 위 까닭이 하나도 없을 때만 여기까지 온다
  if (callable === 0) {
    // 방금 처음부터 다시 걸도록 했는데 0개면 그 사정을 먼저 알린다
    const text = round.restartedToday ? ROUND_RESTARTED_TODAY_TEXT : options?.noCallableText;
    if (options?.allowEmptyStart === true) return { running: false, disabled: false, why: text ?? "" };
    return { running: false, disabled: true, why: text ?? NO_CALLABLE_TEXT };
  }
  return { running: false, disabled: false, why: "" };
}

/** 막대의 목록 이름 — 「탭 이름 탭」(낱말 noun 은 앱이 바꾼다, 기본 「탭」), 내 오토콜 필터(NO.803) 수를 「내 필터 N개」로(0.8.3 비웠으면 「내 필터 0개」, 모르거나 읽지 못했으면 null 이라 뺀다), 관리자 대상 조건이 있으면 그 개수를 붙인다. */
export function listCaption(label: string, myFilterCount: number | null, targetCount = 0, noun = "탭"): string {
  const parts = [`${label} ${noun}`];
  if (myFilterCount !== null) parts.push(`내 필터 ${myFilterCount}개`);
  if (targetCount > 0) parts.push(`대상 조건 ${targetCount}개`);
  return parts.join(" · ");
}

// ── NO.803 직원별 오토콜 필터 ──

/** 필터 칸 — 목록 화면 필터와 같은 칸 목록 */
export interface FilterFieldView {
  key: string;
  label: string;
  type: string;
}

// 칸 종류가 바뀌어 그 종류에 없는 조건이어도 이름을 찾도록 모든 종류의 이름표를 뒤에 둔다
const ALL_OPERATORS: OperatorOption[] = [...operatorsFor("text"), ...operatorsFor("select"), ...operatorsFor("date")];

function conditionText(c: FilterCondition, fields: readonly FilterFieldView[]): string {
  const field = fields.find((f) => f.key === c.field);
  const option = [...operatorsFor(filterCategory(field?.type ?? "text")), ...ALL_OPERATORS].find((o) => o.op === c.operator);
  // 「값과 동일(다중 선택)」의 고르는 방법 안내는 요약에 필요 없다
  const operator = (option?.label ?? c.operator).replace("(다중 선택)", "");
  const value = Array.isArray(c.value) ? c.value.join(c.operator === "date_between" ? " ~ " : ", ") : (c.value ?? "");
  return [field?.label ?? c.field, operator, value].filter((part) => part !== "").join(" ");
}

/** 관리자 「직원별 오토콜 필터」 표의 필터 한 줄 — 「사업장 주소 포함 수원시」. 저장값을 읽지 못했으면(null) 그렇다고 쓴다. */
export function filterSummary(filters: readonly FilterCondition[] | null, fields: readonly FilterFieldView[]): string {
  if (filters === null) return "필터를 읽지 못함";
  if (filters.length === 0) return "필터 없음";
  return filters.map((c) => conditionText(c, fields)).join(" · ");
}

/** 0.8.0 알림 창의 필터 칩 — 조건마다 한 칸(필터 요약과 같은 글). 필터가 없거나 읽지 못했으면 빈 목록이라 칸을 그리지 않는다. */
export function filterChips(filters: readonly FilterCondition[] | null, fields: readonly FilterFieldView[]): string[] {
  return filters === null ? [] : filters.map((c) => conditionText(c, fields));
}

/** 마지막 수정 — 「홍길동 · 11/23 14:05」(한국 날짜·시각). 고친 적이 없으면 「—」. */
export function editedText(updatedAt: string | null, byName: string): string {
  const ms = updatedAt === null ? Number.NaN : Date.parse(updatedAt);
  if (updatedAt === null || Number.isNaN(ms)) return "—";
  const kst = new Date(ms + KST_OFFSET_MS);
  const when = `${kst.getUTCMonth() + 1}/${kst.getUTCDate()} ${kstHm(updatedAt)}`;
  return byName === "" ? when : `${byName} · ${when}`;
}

// ── 통화 칸 ──

export type CallPanelKind = "dialing" | "connected" | "result" | "saved";

export interface CallPanelView {
  kind: CallPanelKind;
  pill: { label: string; tone: PillTone };
  company: string;
  phone: string;
  text: string;
  /** 「상세 열기」가 찾는 목록 화면 줄 — 없으면 단추를 두지 않는다 */
  entryId: string | null;
  /** 결과를 저장할 시도 — kind 가 result 일 때만 있다 */
  attemptId: string | null;
  /**
   * 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추 자리 — kind 가 dialing 이고 서버가 canMarkDeadNumber·deadNumberMarked 중 하나를 참으로 줄 때만 있다.
   * 다른 kind·옛 서버에서는 칸 자체가 없다(없으면 단추를 그리지 않는다). attemptId 와 따로 둔다 — 그 칸은 「결과 칸이 보일 때(result)만」이라는 뜻을 지킨다.
   */
  deadNumber?: DeadNumberView;
}

/** 받은 통화가 아직 이어지는데 결과를 고르는 칸의 알약 글 — 칸이 이 글로 「멈춤(통화 끊기)」을 둘지 가른다. */
export const LIVE_PILL_LABEL = "연결됨 · 통화 중";

/**
 * 왼쪽 아래 통화 칸이 보일 내용 — 칸을 안 띄울 때는 null.
 * 결과 기다림(통화 중 포함)이 가장 앞, 그다음 결과를 이미 저장한 통화 중, 거는 중, 방금 저장함 순이다.
 */
export function callPanel(s: AutocallScreenState, serverNowMs: number, justSaved: boolean): CallPanelView | null {
  const mode = nowMode(s);
  const { current, pendingResult } = s;
  const p = nowProgress(s, serverNowMs);
  if (pendingResult !== null && (mode === "connected" || mode === "result")) {
    const live = current?.status === "active";
    return {
      kind: "result",
      pill: live ? { label: LIVE_PILL_LABEL, tone: "ok" } : { label: `통화 끝 · ${fmtDuration(pendingResult.talkSec)}`, tone: "ok" },
      company: pendingResult.companyName,
      phone: pendingResult.phoneMasked,
      text: live ? p.text : "",
      entryId: pendingResult.entryId || null,
      attemptId: pendingResult.id,
    };
  }
  if (mode === "connected") {
    return { kind: "connected", pill: statePill("connected"), company: p.company, phone: p.phone, text: p.text, entryId: current?.entryId || null, attemptId: null };
  }
  if (mode === "dialing") {
    const deadNumber = deadNumberViewOf(current);
    return {
      kind: "dialing",
      pill: statePill("dialing"),
      company: p.company,
      phone: p.phone,
      text: p.text,
      entryId: current?.entryId || null,
      attemptId: null,
      ...(deadNumber === null ? {} : { deadNumber }),
    };
  }
  if (justSaved) {
    return {
      kind: "saved",
      pill: { label: "결과 저장함", tone: "ok" },
      company: "결과를 저장했습니다",
      phone: "이어서 걸면 지금 화면 목록으로 다시 겁니다",
      text: "",
      entryId: null,
      attemptId: null,
    };
  }
  return null;
}

// ── 오늘 표 ──

export interface TodayRowView {
  id: string;
  time: string;
  companyName: string;
  phoneMasked: string;
  result: string;
  variant: BadgeVariant;
  ring: string;
  talk: string;
}

/** 통화 칸에 이미 있는 줄(진행 중·결과 대기)은 뺀다. 결과 없이 끝난 줄은 받았으면 「결과 입력 기다림」, 아니면 「멈춤」. */
export function todayRows(s: AutocallScreenState): TodayRowView[] {
  const shown = new Set<string>();
  if (s.current !== null) shown.add(s.current.id);
  if (s.pendingResult !== null) shown.add(s.pendingResult.id);
  return s.today.rows
    .filter((r) => !shown.has(r.id))
    .map((r) => {
      const saved = r.result !== null && r.result !== "" ? r.result : null;
      return {
        id: r.id,
        time: kstHm(r.at),
        companyName: r.companyName,
        phoneMasked: r.phoneMasked,
        result: saved ?? (r.connected ? "결과 입력 기다림" : "멈춤"),
        variant: saved === null ? "default" : resultBadgeVariant(saved),
        ring: `${Math.max(0, Math.floor(r.ringSec))}초`,
        talk: fmtDuration(r.talkSec),
      };
    });
}

// ── 업무폰 줄 ──

function signalText(lastSeenAt: string | null, serverNowMs: number): string {
  if (lastSeenAt === null) return "신호 없음";
  const seen = Date.parse(lastSeenAt);
  if (Number.isNaN(seen)) return "신호 없음";
  // PC 시계가 앞서 음수가 나와도 0 으로 묶는다
  const sec = Math.max(0, Math.floor((serverNowMs - seen) / 1000));
  if (sec < 60) return `${sec}초 전 신호`;
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전 신호`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전 신호`;
  return `${Math.floor(sec / 86400)}일 전 신호`;
}

/** 「모델 · 앱 판 · N초 전 신호」 — 빈 칸은 건너뛴다. */
export function deviceLine(device: AutocallDevice, serverNowMs: number): string {
  return [device.model, device.appVersion === "" ? "" : `앱 ${device.appVersion}`, signalText(device.lastSeenAt, serverNowMs)]
    .filter((part) => part !== "")
    .join(" · ");
}

// ── 빠지는 번호 ──

export interface SkipRow {
  reason: ExclusionReason;
  label: string;
  count: number;
}

// NO.775 시안은 0개 줄도 보였지만 나중에 승인된 2026-12-03 시안이 0개 줄을 숨긴다 — 나중 승인을 따른다.
// 옛 서버는 새 칸(round-called 등)을 안 보내 0 으로 보므로 그 줄도 숨는다.

/** 걸린 번호가 있는 줄만 화면 차례대로 늘어놓는다. */
export function skipRows(skipped: Partial<Record<ExclusionReason, number>>): SkipRow[] {
  return EXCLUSION_DISPLAY_ORDER.flatMap((reason) => {
    const raw = skipped[reason];
    const count = typeof raw === "number" ? raw : 0;
    if (count === 0) return [];
    return [{ reason, label: EXCLUSION_LABELS[reason], count }];
  });
}

export function skipTotal(rows: SkipRow[]): number {
  return rows.reduce((sum, row) => sum + row.count, 0);
}

/** 진행상태 칩을 누르면 넣고, 이미 있으면 뺀다. */
export function toggleStatus(list: readonly string[], status: string): string[] {
  return list.includes(status) ? list.filter((item) => item !== status) : [...list, status];
}

// ── 다시 읽기 ──

/**
 * 한가함 — 실행도 거는 통화도 결과 기다림도 없다. 목록 화면을 여는 모든 직원이 읽으므로 이때는 드물게 읽는다.
 * 업무폰이 연결돼 있어도 한가하다 — 시작·멈춤은 누른 뒤 바로 다시 읽고, 창이 다시 보일 때도 바로 읽는다.
 */
export function isQuiet(s: AutocallScreenState): boolean {
  return s.run === null && s.current === null && s.pendingResult === null;
}

const MAX_POLL_MS = 60_000;

/** 읽기가 잇달아 실패한 수만큼 간격을 두 배씩 늘린다(60초까지) — 서버가 아플 때 열린 화면마다 계속 두드리지 않게. */
export function backoffDelayMs(baseMs: number, failures: number): number {
  if (failures <= 0) return baseMs;
  return Math.min(baseMs * 2 ** Math.min(failures, 10), Math.max(baseMs, MAX_POLL_MS));
}

/** 거는 중·통화 중은 촘촘히, 창이 가려졌으면 드물게, 한가하면 아주 드물게 */
export function pollDelayMs(mode: NowMode, hidden: boolean, quiet: boolean): number {
  if (quiet) return hidden ? 60_000 : 30_000;
  if (hidden) return 15_000;
  return mode === "dialing" || mode === "connected" ? 2000 : 5000;
}
