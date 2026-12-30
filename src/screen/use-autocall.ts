"use client";

// NO.775 오토콜 화면의 서버 읽기·다시 읽기·동작 — 상태는 겹치지 않는 setTimeout 사슬로 다시 읽고, 시각은 서버 시계로만 센다.
// 걸 목록은 목록 화면의 지금 목록(source — 목록 id 또는 화면에 보이는 줄 id)과 관리자 대상 조건(NO.797)과 그 직원이 서버에 저장한 내 오토콜 필터(NO.803)이고, 번호는 서버가 가린 꼴만 들어온다.
// 줄 모드(하이브·일루아)는 앱이 narrow 를 주면 설정·내 필터·직원 필터도 이 훅이 서버에 저장하고, 걸 줄은 조건에 맞는 줄(narrow 결과)로 좁힌다.
// 표 위 필터·검색창은 목록 보기 전용이라 서버로 보내지 않는다. 메모·연결 번호는 요청 본문·응답에만 있다(console·저장소·주소에 넣지 않는다 — 주소에 실리는 것은 목록 모드의 목록 id 뿐).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FilterCondition } from "@wedly/ui-shared";
import { rulesKeyOf, type AutocallRound, type AutocallSettings, type StaffFilterRow } from "../rules";
import type { AutocallSettingsInput } from "../settings/types";
import { onAutocallResultEdited } from "./result-edited";
import { previewKeyOf, previewRequestOf, roundBodyOf, roundViewKeyOf, sourceListOk, startBodyOf, type AutocallSource } from "./autocall-source";
import {
  backoffDelayMs,
  isQuiet,
  nowMode,
  pollDelayMs,
  serverClock,
  type AutocallPreview,
  type AutocallScreenState,
} from "./autocall-view";

export const ERROR_FALLBACK = "잠시 뒤에 다시 해 주세요.";

/**
 * 동작 결과 — 실패 글은 서버 error.message 그대로. 글이 빈 실패는 같은 동작이 이미 돌고 있어 무시했다는 뜻이다.
 * code·missing 은 서버가 error 에 실어 준 것만 담는다 — 방문접수 저장이 막히면 code=VISIT_REQUIRED_FIELDS, missing=빠진 칸 이름.
 */
export type Reply<T> = { ok: true; data: T } | { ok: false; message: string; code?: string; missing?: string[] };
export type ActionName = "start" | "stop" | "result" | "unlink" | "settings" | "filter" | "round";
export interface PairingData {
  code: string;
  expiresAt: string;
}
/** NO.803 오토콜 필터 저장 응답 — 서버가 덜 채운 조건을 빼고 저장한 값 */
export interface SavedStaffFilter {
  userId: string;
  filters: FilterCondition[];
  updatedAt: string;
  updatedByName: string;
}
export interface StaffFilterList {
  staff: StaffFilterRow[];
}
/** 0.8.0 처음부터 다시 걸기 결과 — started: 걸 번호가 있어 바로 시작했다. 거짓이면 오늘 걸 번호가 0개라 내일부터 건다. */
export interface RoundRestart {
  started: boolean;
}

// ── 응답 검사 — 서버가 준 값을 형으로 믿기 전에 꼭 필요한 칸만 본다 ──

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const isNullableRecord = (v: unknown): boolean => v === null || isRecord(v);
const isAnything = (v: unknown): v is unknown => true;

function isSettings(v: unknown): v is AutocallSettings {
  if (!isRecord(v) || !isRecord(v.hours)) return false;
  return (
    typeof v.ringTimeoutSec === "number" &&
    typeof v.retryMax === "number" &&
    typeof v.retryGapDays === "number" &&
    typeof v.hours.start === "string" &&
    typeof v.hours.end === "string" &&
    Array.isArray(v.excludeStatuses) &&
    v.excludeStatuses.every((s) => typeof s === "string") &&
    Array.isArray(v.targetFilters)
  );
}

const isNullableString = (v: unknown): boolean => v === null || typeof v === "string";
const isNullableList = (v: unknown): boolean => v === null || Array.isArray(v);

// 내 필터·직원 필터 한 줄의 공통 칸 — filters 가 null 이면 서버가 저장값을 읽지 못한 것
function isStaffFilterValue(v: unknown): v is Record<string, unknown> {
  return isRecord(v) && isNullableList(v.filters) && isNullableString(v.updatedAt) && typeof v.updatedByName === "string";
}

function isSavedStaffFilter(v: unknown): v is SavedStaffFilter {
  return isStaffFilterValue(v) && typeof v.userId === "string" && Array.isArray(v.filters) && typeof v.updatedAt === "string";
}

function isStaffFilterRow(v: unknown): v is StaffFilterRow {
  return (
    isStaffFilterValue(v) &&
    typeof v.userId === "string" &&
    typeof v.userName === "string" &&
    typeof v.hasDevice === "boolean" &&
    (v.callable === null || typeof v.callable === "number")
  );
}

function isStaffFilterList(v: unknown): v is StaffFilterList {
  return isRecord(v) && Array.isArray(v.staff) && v.staff.every(isStaffFilterRow);
}

function isScreenState(v: unknown): v is AutocallScreenState {
  if (!isRecord(v)) return false;
  return (
    typeof v.serverNow === "string" &&
    !Number.isNaN(Date.parse(v.serverNow)) &&
    typeof v.withinHours === "boolean" &&
    typeof v.canEditSettings === "boolean" &&
    Array.isArray(v.lists) &&
    Array.isArray(v.statusOptions) &&
    isNullableRecord(v.device) &&
    isNullableRecord(v.run) &&
    isNullableRecord(v.current) &&
    isNullableRecord(v.pendingResult) &&
    isNullableRecord(v.lastStop) &&
    isSettings(v.settings) &&
    isRecord(v.today) &&
    isRecord(v.today.totals) &&
    Array.isArray(v.today.rows) &&
    isStaffFilterValue(v.myFilter)
  );
}

// 0.8.0 한 바퀴 요약 — 옛 서버는 보내지 않는다. 있으면 꼴이 맞아야 한다
function isRound(v: unknown): v is AutocallRound {
  return isRecord(v) && typeof v.done === "boolean" && typeof v.called === "number" && typeof v.allToday === "boolean";
}

function isPreview(v: unknown): v is AutocallPreview {
  return (
    isRecord(v) &&
    typeof v.total === "number" &&
    typeof v.callable === "number" &&
    isRecord(v.skipped) &&
    typeof v.targetTotal === "number" &&
    (v.round === undefined || isRound(v.round))
  );
}

function isRoundStart(v: unknown): v is { roundStart: string } {
  return isRecord(v) && typeof v.roundStart === "string";
}

function isPairing(v: unknown): v is PairingData {
  return isRecord(v) && typeof v.code === "string" && typeof v.expiresAt === "string";
}

// ── 요청 ──

function errorMessageOf(body: unknown): string {
  if (isRecord(body) && isRecord(body.error) && typeof body.error.message === "string" && body.error.message !== "") {
    return body.error.message;
  }
  return ERROR_FALLBACK;
}

// 실패 답 — 글에 더해 서버가 준 code(글자일 때)와 missing(배열일 때 글자만)을 함께 돌려준다. 없으면 message 만 있는 지금 모양이다.
function failureOf(body: unknown): Extract<Reply<never>, { ok: false }> {
  const message = errorMessageOf(body);
  if (!isRecord(body) || !isRecord(body.error)) return { ok: false, message };
  const { code, missing } = body.error;
  return {
    ok: false,
    message,
    ...(typeof code === "string" ? { code } : {}),
    ...(Array.isArray(missing) ? { missing: missing.filter((name): name is string => typeof name === "string") } : {}),
  };
}

// 같은 출처 상대 주소·JSON·no-store. 던지지 않고 Reply 로 돌려준다 — JSON 이 아니거나 형이 틀리면 기본 글.
async function request<T>(url: string, init: RequestInit, guard: (v: unknown) => v is T): Promise<Reply<T>> {
  try {
    const res = await fetch(url, { ...init, cache: "no-store" });
    const body: unknown = await res.json();
    if (isRecord(body) && body.success === true && guard(body.data)) return { ok: true, data: body.data };
    return failureOf(body);
  } catch {
    return { ok: false, message: ERROR_FALLBACK };
  }
}

function jsonInit(method: "POST" | "PUT" | "PATCH", payload: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

// PUT 본문의 설정 꼴 — 창을 열 때 본 값(expected)도 같은 꼴로 보낸다. 줄 모드는 진행상태 제외가 없어 excludeStatuses 칸 자체를 보내지 않는다.
function settingsBodyOf(s: AutocallSettingsInput) {
  return {
    ringTimeoutSec: s.ringTimeoutSec,
    retryMax: s.retryMax,
    retryGapDays: s.retryGapDays,
    // NO.1090 — 이 값을 아는 ERP 만 보낸다(하이브·일루아 줄 모드 설정에는 없다)
    ...(s.redialPerDay === undefined ? {} : { redialPerDay: s.redialPerDay }),
    ...(s.autoRedial === undefined ? {} : { autoRedial: s.autoRedial }),
    hours: { start: s.hours.start, end: s.hours.end },
    ...(s.excludeStatuses === undefined ? {} : { excludeStatuses: s.excludeStatuses }),
    targetFilters: s.targetFilters,
  };
}

// ── 훅 ──

interface Snapshot {
  state: AutocallScreenState;
  /** 상태를 읽은 때(직원 PC 시계) — 서버 시계로 옮겨 세는 기준 */
  fetchedAtMs: number;
}

interface PreviewAnswer {
  /** 어느 목록·어느 조건으로 센 것인지 — 지금 열쇠와 맞는 답만 쓴다 */
  key: string;
  data: AutocallPreview;
  /** 0.8.1 몇 번째로 받은 답인지 — 같은 숫자가 다시 와도 새로 받은 답이면 다른 번호 */
  seq: number;
}

const IDLE_BUSY: Record<ActionName, boolean> = { start: false, stop: false, result: false, unlink: false, settings: false, filter: false, round: false };
/** 탭·조건이 잇달아 바뀔 때마다 부르지 않게 잠깐 모았다가 센다 */
const PREVIEW_WAIT_MS = 800;
/** 서버 시각의 KST 날 번호 — 오늘 건 번호는 날이 바뀌면 다시 걸 수 있어, 날이 바뀌면 다시 센다. 읽을 수 없으면 null */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
function kstDayOf(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor((ms + KST_OFFSET_MS) / DAY_MS);
}

/** 줄 모드에서 앱이 narrow 를 안 주면 설정을 이 화면에서 바꾸지 않는다 — 서버를 부르지 않고 이 글로 돌려준다 */
const SETTINGS_BLOCKED_MESSAGE = "이 화면에서는 오토콜 설정을 바꿀 수 없습니다.";
const settingsBlocked = (): Promise<Reply<never>> => Promise.resolve<Reply<never>>({ ok: false, message: SETTINGS_BLOCKED_MESSAGE });
/** 줄 모드 + narrow: 내 필터를 읽지 못했으면 걸 줄을 정할 수 없어 시작을 막는다 */
const FILTER_UNREAD_MESSAGE = "내 오토콜 필터를 읽지 못했습니다. 설정에서 다시 저장해 주세요.";
/** 줄 모드 + narrow: 조건에 맞는 줄이 하나도 없으면 시작을 막는다 */
const NO_MATCH_MESSAGE = "조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요.";
/** 줄 모드 + narrow: 직원 필터를 저장한 직후 상태를 아직 다시 못 읽었으면 시작을 막는다(누구 줄을 고쳤는지 훅이 몰라 옛 필터로 걸 수 있다) */
const REREAD_MESSAGE = "바뀐 필터를 다시 읽는 중입니다. 잠시 뒤 다시 눌러 주세요";
const NO_ENTRY_IDS: readonly string[] = [];
const NO_FILTERS: FilterCondition[] = [];

/** 열쇠 글자가 같으면 처음 받은 값을 그대로 돌려준다 — 상태를 다시 읽을 때마다 배열이 새로 만들어져도 같은 조건이면 같은 배열 */
export function useKeyedStable<T>(value: T, key: string): T {
  const held = useRef({ key, value });
  if (held.current.key !== key) held.current = { key, value };
  return held.current.value;
}

export interface UseAutocallArgs {
  /** 걸 목록의 출처 — 목록 모드는 서버 목록 id(ERP 지금 탭 id), 줄 모드는 화면에 보이는 줄 id */
  source: AutocallSource;
  /**
   * 줄 모드 전용 — 조건(관리자 대상 조건 + 내 오토콜 필터)에 맞는 줄 id 를 고른다. 앱이 자기 화면 필터와 같은 함수로 지금 표에 보이는 줄에서 고른다.
   * 주면 설정·내 필터·직원 필터 저장을 허용하고, 조건이 있으면 미리 세기·시작이 이 결과의 줄만 보낸다. 안 주면 0.3.0 처럼 설정을 막는다.
   * 렌더마다 새 함수를 만들지 말고 useCallback 으로 둔다(바뀔 때마다 다시 고른다).
   */
  narrow?: (conditions: FilterCondition[]) => string[];
  /**
   * 0.7.0 — 참이면 미리 세기를 요청하지 않는다(앱이 걸 수 있는 번호를 직접 센다 — AutocallWorkspace 의 barView). 이때 callable·skipped 는 null, targetEmpty 는 false 다.
   * 안 주면(거짓) 지금처럼 센다.
   */
  skipPreview?: boolean;
  /**
   * 0.9.47 — 상태를 읽을 때 어느 화면인지 서버에 알리는 이름(`/api/autocall/state?screen=…`). 한 직원이 화면마다 다른 규칙으로 거는 앱만 준다.
   * 안 주면 주소가 지금과 같다. 화면이 떠 있는 동안에는 바꾸지 않는다 — 새 답이 올 때까지 앞 화면의 규칙이 남는다. 화면을 바꿀 때는 key 를 달리해 새로 띄운다.
   */
  stateScreen?: string;
}

export interface UseAutocall {
  /** 아직 못 읽었으면 null */
  state: AutocallScreenState | null;
  /** 첫 읽기가 실패했을 때만 — 서버 글 */
  loadError: string;
  /** 서버 시계로 센 지금(ms) — 1초마다 바뀐다 */
  serverNowMs: number;
  /** 내 오토콜 필터 수(NO.803) — 상태를 못 읽었거나 저장값을 읽지 못했으면 0 */
  filterCount: number;
  /** 관리자 대상 조건 수(NO.797) — 상태를 못 읽었으면 0 */
  targetCount: number;
  /** 대상 조건이 있는데 맞는 DB 가 0개 — 세는 중이거나 실패면 false(서버가 다시 막는다) */
  targetEmpty: boolean;
  /** 줄 모드(narrow): 조건을 걸었더니 표에 보이는 줄 가운데 맞는 줄이 하나도 없다 — 시작을 막는다. 그 밖에는 false */
  filterEmpty: boolean;
  /** 지금 탭이 서버 목록에 있는지 — 지워진 탭이면 시작을 막는다 */
  tabOk: boolean;
  /** 세는 중이거나 실패면 null — 줄 모드에서 줄이 비었으면 세지 않고 0 */
  callable: number | null;
  skipped: AutocallPreview["skipped"] | null;
  /** 0.8.0 같은 필터의 한 바퀴 요약 — 세는 중이거나 실패했거나 옛 서버(round 없음)면 null */
  round: AutocallRound | null;
  /** 0.8.0 방금 처음부터 다시 걸도록 했는데 오늘 걸 번호가 0개라 내일부터 건다 — 같은 필터인 동안만 참 */
  restartedToday: boolean;
  /** 0.8.1 round 가 몇 번째로 받은 미리 세기 답에서 왔는지(round 가 null 이면 null) — 한 바퀴 끝 멈춤 뒤에 새로 센 답인지 가를 때 쓴다 */
  roundSeq: number | null;
  /** 0.8.0 지금 보고 있는 목록·필터의 바퀴 열쇠 — 한 바퀴 끝 멈춤을 어느 목록·필터에서 보았는지 붙들 때 쓴다.
   *  0.8.1 줄 모드는 줄 id 가 들지 않는다(roundViewKeyOf) — 도는 중 줄이 들어오거나 빠져도 같은 바퀴다. */
  viewKey: string;
  /** 이 화면에서 결과를 저장한 뒤 「이어서 걸기」 칸을 띄우는 동안 */
  justSaved: boolean;
  busy: Record<ActionName, boolean>;
  /** 업무폰 연결 창이 열린 동안은 한가해도 짧은 간격으로 읽는다 */
  setPairingOpen: (open: boolean) => void;
  start: () => Promise<Reply<unknown>>;
  stop: () => Promise<Reply<unknown>>;
  /**
   * 0.8.0 같은 필터로 처음부터 다시 걸기 — 서버에 이번 바퀴 시작을 지금으로 바꾸게 하고(POST /api/autocall/round), 다시 센 뒤
   * 걸 수 있는 번호가 있으면 바로 시작한다(started: true). 0개면(오늘 건 번호뿐) 시작하지 않고 started: false 로 돌려준다.
   * 앱이 직접 세는 길(skipPreview)이면 다시 세지 않고 바로 시작한다.
   */
  restartRound: () => Promise<Reply<RoundRestart>>;
  /**
   * visitFields — 서버가 통합협업 등록에 필요한 칸이 비었다고 한 뒤 직원이 채운 값(칸 이름 → 값). 비었으면 본문에 싣지 않는다.
   * extra(0.7.0) — 본문에 더 싣는 칸들 `{ result, memo, ...extra }`. result·memo 는 extra 가 덮지 못한다. 성공하면 답의 data 는 서버 답 data 그대로다.
   */
  saveResult: (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>, extra?: Record<string, unknown>) => Promise<Reply<unknown>>;
  dismissSaved: () => void;
  requestPairing: () => Promise<Reply<PairingData>>;
  unlink: () => Promise<Reply<unknown>>;
  /**
   * 줄 모드는 진행상태 제외가 없어 excludeStatuses 가 없으면 그 칸을 서버로 보내지 않는다.
   * expected = 창을 열 때 본 저장값 — 주면 PUT 본문에 expected 칸으로 실어, 그사이 다른 곳에서 바뀌었으면 서버가 409(SETTINGS_CONFLICT)를 돌려준다.
   * 성공하면 응답 값을 바로 화면 상태에 넣는다(바로 뒤 다시 읽기가 실패해도 옛 값으로 남지 않는다).
   */
  saveSettings: (settings: AutocallSettingsInput, expected?: AutocallSettingsInput) => Promise<Reply<AutocallSettings>>;
  /**
   * NO.803 내 오토콜 필터 저장 — 저장되면 걸 수 있는 수를 다시 센다.
   * expected = 창을 열 때 본 내 필터(저장값을 못 읽은 채 열었으면 null) — undefined 가 아니면 PATCH 본문에 그대로 실어 충돌을 확인한다.
   */
  saveMyFilter: (filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  /** NO.803 관리자 「직원별 오토콜 필터」 목록 — 목록 모드는 그 탭 기준(listId 를 안 주면 지금 목록), 줄 모드는 listId 없이 읽는다 */
  loadStaffFilters: (listId?: string) => Promise<Reply<StaffFilterList>>;
  /** NO.803 관리자가 고친 직원 필터 저장 — expected 는 saveMyFilter 와 같다(그 직원 줄을 열 때 본 값) */
  saveStaffFilter: (userId: string, filters: FilterCondition[], expected?: FilterCondition[] | null) => Promise<Reply<SavedStaffFilter>>;
  /** 상태를 바로 다시 읽는다 */
  refresh: () => Promise<void>;
}

export function useAutocall({ source, narrow, skipPreview = false, stateScreen }: UseAutocallArgs): UseAutocall {
  // 앱이 그릴 때마다 새 source 객체를 만들어도 값이 같으면 같은 객체로 본다 — 줄 목록은 배열이 바뀔 때만 새로 만든다
  const kind = source.kind;
  const listId = source.kind === "list" ? source.listId : "";
  const entryIds = source.kind === "entries" ? source.entryIds : NO_ENTRY_IDS;
  const label = source.kind === "entries" ? source.label : "";
  // 줄 모드의 list(0.7.0) — 없으면 칸 자체를 만들지 않아 본문·열쇠가 옛 화면과 같다
  const entriesList = source.kind === "entries" ? source.list : undefined;
  const stable = useMemo<AutocallSource>(
    () => (kind === "list" ? { kind, listId } : entriesList === undefined ? { kind, entryIds, label } : { kind, entryIds, label, list: entriesList }),
    [kind, listId, entryIds, label, entriesList],
  );
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [clockMs, setClockMs] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [preview, setPreview] = useState<PreviewAnswer | null>(null);
  /** 받은 미리 세기 답에 붙이는 번호 — 답마다 1 씩 오른다 */
  const previewSeqRef = useRef(0);
  const [justSaved, setJustSaved] = useState(false);
  const [busy, setBusy] = useState<Record<ActionName, boolean>>(IDLE_BUSY);
  /** 0.8.0 처음부터 다시 걸도록 했는데 오늘 걸 번호가 0개였던 때의 열쇠 — 같은 열쇠(같은 필터)인 동안만 막대가 「내일부터 겁니다」를 말한다 */
  const [restartedKey, setRestartedKey] = useState<string | null>(null);
  /** 이 화면에서 결과를 저장한 횟수 — 저장하면 걸 수 있는 수가 바뀌어 다시 센다 */
  const [savedCount, setSavedCount] = useState(0);
  /** 목록을 한 번 더 세게 하는 수 — 다시 걸기 뒤 바로 다시 세기가 실패했을 때(서버는 이미 처음부터로 돌렸다)와 저장된 결과를 고쳤을 때 1 올린다 */
  const [recountTick, setRecountTick] = useState(0);
  // 줄 모드 + narrow: 직원 필터를 저장한 뒤 상태를 아직 한 번도 다시 못 읽었다 — 읽기가 성공하면 꺼진다
  const [rereadPending, setRereadPending] = useState(false);
  const snapRef = useRef<Snapshot | null>(null);
  // 저장(설정·내 필터·직원 필터)이 성공할 때마다 1 올린다 — 저장 전에 출발한 읽기의 답은 저장 뒤 값을 옛 값으로 덮으므로 버린다
  const writeSeqRef = useRef(0);
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const pairingOpenRef = useRef(false);
  // 같은 동작을 한 번에 하나만 — 상태 갱신은 비동기라 두 번 누름은 이 집합이 막는다
  const activeRef = useRef<Set<ActionName>>(new Set());

  const stateUrl = stateScreen ? `/api/autocall/state?screen=${encodeURIComponent(stateScreen)}` : "/api/autocall/state";

  // 상태 다시 읽기: 앞 요청이 끝난 뒤에 다음 차례를 잡는 setTimeout 사슬(요청이 겹치지 않는다).
  useEffect(() => {
    let alive = true;
    let timer: number | null = null;
    let tail: Promise<void> = Promise.resolve();
    // 잇달아 실패한 읽기 수 — 실패가 이어지면 간격을 늘리고, 성공하면 0
    let failures = 0;
    const controller = new AbortController();

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const commit = (next: Snapshot) => {
      snapRef.current = next;
      setSnap(next);
      setClockMs(serverClock(next.state.serverNow, next.fetchedAtMs, Date.now()));
      setLoadError("");
      // 다른 곳에서 다시 돌기 시작했으면 「방금 저장함」 칸은 필요 없다
      if (nowMode(next.state) === "dialing") setJustSaved(false);
    };

    // 읽기는 꼬리에 줄 세워 한 번에 하나만 한다 — 동작 뒤 바로 읽기와 때맞춘 읽기가 겹치지 않는다.
    function step(): Promise<void> {
      clearTimer();
      tail = tail
        .then(async () => {
          if (!alive) return;
          try {
            // 요청을 보내기 직전의 저장 횟수 — 답이 올 때 달라졌으면 저장 전에 출발한 읽기다
            const seq = writeSeqRef.current;
            const reply = await request(stateUrl, { signal: controller.signal }, isScreenState);
            if (!alive) return;
            failures = reply.ok ? 0 : failures + 1;
            if (reply.ok) {
              // 저장 전에 출발한 읽기는 버린다 — 저장 뒤 값을 옛 값으로 덮지 못하게. 다음 읽기가 저장 뒤 값을 가져온다
              if (writeSeqRef.current === seq) {
                commit({ state: reply.data, fetchedAtMs: Date.now() });
                setRereadPending(false);
              }
            }
            // 이미 상태가 있으면 마지막 상태를 그대로 두고 다음 차례에 다시 읽는다
            else if (snapRef.current === null) setLoadError(reply.message);
          } finally {
            if (alive) {
              clearTimer();
              const last = snapRef.current;
              const pollMode = last === null ? "idle" : nowMode(last.state);
              const quiet = last !== null && isQuiet(last.state) && !pairingOpenRef.current;
              timer = window.setTimeout(() => {
                timer = null;
                void step();
              }, backoffDelayMs(pollDelayMs(pollMode, document.hidden, quiet), failures));
            }
          }
        })
        .catch(() => undefined);
      return tail;
    }

    const onVisibility = () => {
      if (!document.hidden) void step();
    };
    document.addEventListener("visibilitychange", onVisibility);
    // 녹음 목록에서 결과를 고쳐 저장하면(NO.975) 오늘 합계가 다음 차례를 기다리지 않고 바로 바뀌게 다시 읽는다.
    // 「관심 없음」으로 고치거나 풀면 걸 수 있는 번호 수도 바뀌므로 목록도 다시 센다(NO.1068).
    const offResultEdited = onAutocallResultEdited(() => {
      setRecountTick((n) => n + 1);
      void step();
    });
    refreshRef.current = step;
    void step();

    return () => {
      alive = false;
      controller.abort();
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibility);
      offResultEdited();
      refreshRef.current = () => Promise.resolve();
    };
  }, [stateUrl]);

  const mode = snap === null ? "idle" : nowMode(snap.state);
  const hasDevice = snap !== null && snap.state.device !== null;
  const needsClock = snap !== null && (mode === "dialing" || mode === "connected" || hasDevice);

  // 1초 시계: 울린 초·통화 시계·「N초 전 신호」를 서버 시계로 다시 그린다.
  useEffect(() => {
    if (!needsClock) return;
    const id = window.setInterval(() => {
      const last = snapRef.current;
      if (last !== null) setClockMs(serverClock(last.state.serverNow, last.fetchedAtMs, Date.now()));
    }, 1000);
    return () => window.clearInterval(id);
  }, [needsClock]);

  const tabOk = snap !== null && sourceListOk(stable, snap.state.lists);
  // NO.803 내 오토콜 필터 — 직원이 저장하거나 관리자가 고치면 상태 다시 읽기로 알게 되어 다시 센다.
  // 다시 세기는 이 글자로만 판단한다 — 상태를 다시 읽어 배열이 새로 만들어져도 같은 조건이면 같은 글자다.
  const myFilters = snap === null ? NO_FILTERS : snap.state.myFilter.filters;
  const filtersKey = JSON.stringify(myFilters);
  // 업무폰이 없으면 걸 일이 없고, 서버 목록에 없는 탭과 읽지 못한 내 필터는 셀 수 없다 — 1차 DB 전체를 읽는 요청을 아낀다.
  // skipPreview(앱이 직접 센다)면 어느 경우에도 세지 않는다.
  const canPreview = !skipPreview && hasDevice && tabOk && myFilters !== null;
  const runId = snap === null || snap.state.run === null ? null : snap.state.run.id;
  // 0.8.1 새로 멈추면 다시 센다 — 이 화면이 도는 모습을 보지 못한 실행(다른 창·업무폰에서 시작해 금방 끝남)이 멈춰도 멈춘 뒤의 숫자를 받는다
  const lastStopAt = snap === null || snap.state.lastStop === null ? null : `${snap.state.lastStop.stopReason}\n${snap.state.lastStop.endedAt ?? ""}`;
  // 관리자가 대상 조건을 바꾸면(상태 다시 읽기로 알게 된다) 다시 센다
  const targetFilters = snap === null ? null : snap.state.settings.targetFilters;
  const targetKey = JSON.stringify(targetFilters ?? []);
  const targetCount = targetFilters === null ? 0 : targetFilters.length;
  // 규칙(다시 걸기 횟수·간격·제외 진행상태)이 바뀌면 걸 수 있는 번호 수도 바뀐다 — 다른 관리자가 바꿔도 상태 다시 읽기로 알게 되어 다시 센다.
  // 값만 담은 글자라 설정 객체가 새로 와도 같은 규칙이면 다시 세지 않는다
  const rulesKey = snap === null ? "" : rulesKeyOf(snap.state.settings);
  // 상태 다시 읽기(30초마다)가 가져오는 서버 시각의 KST 날 — 자정을 넘기면 오늘 건 번호가 다시 걸 수 있게 되어 다시 센다
  const serverDay = snap === null ? null : kstDayOf(snap.state.serverNow);

  // 줄 모드 + narrow — 조건(관리자 대상 조건 + 내 필터)이 있으면 조건에 맞는 줄만 건다. 조건이 없으면 화면의 줄 그대로.
  // 내 필터를 읽지 못했으면(null) 조건을 알 수 없어 줄을 좁히지 않는다 — 시작은 아래 startRefusal 이 막는다.
  const narrowOn = stable.kind === "entries" && narrow !== undefined;
  // 상태를 읽을 때마다 배열이 새로 만들어지므로 같은 조건이면 같은 배열로 붙들어 둔다 — 줄 거르기를 읽을 때마다 되풀이하지 않는다
  const heldTarget = useKeyedStable(targetFilters, targetKey);
  const heldMine = useKeyedStable(myFilters, filtersKey);
  const effective = useMemo<AutocallSource>(() => {
    if (stable.kind !== "entries" || narrow === undefined || heldMine === null) return stable;
    const conditions = [...(heldTarget ?? NO_FILTERS), ...heldMine];
    return conditions.length === 0 ? stable : { ...stable, entryIds: narrow(conditions) };
  }, [stable, narrow, heldTarget, heldMine]);
  // 화면에는 줄이 있는데 조건에 맞는 줄이 하나도 없다 — 줄이 원래 없는 것과 구분한다
  const filterEmpty = stable.kind === "entries" && effective.kind === "entries" && stable.entryIds.length > 0 && effective.entryIds.length === 0;
  // 직원 필터를 저장한 직후 아직 못 다시 읽었으면 옛 필터로 걸 수 있어 막는다 — 읽기가 한 번 성공하면 풀린다
  const startRefusal = !narrowOn ? "" : rereadPending ? REREAD_MESSAGE : myFilters === null ? FILTER_UNREAD_MESSAGE : filterEmpty ? NO_MATCH_MESSAGE : "";

  // 미리 세기 요청과 열쇠 글자 — 줄 모드는 줄이 수천 개일 수 있어 줄 배열이 바뀔 때(또는 조건이 바뀔 때)만 다시 만든다.
  // 줄 모드에서 줄이 비었으면(조건에 맞는 줄이 0개일 때도) 요청이 null 이라 서버를 부르지 않는다.
  const previewRequest = useMemo(() => previewRequestOf(effective), [effective]);
  const previewKey = useMemo(() => previewKeyOf(effective, filtersKey, targetKey), [effective, filtersKey, targetKey]);
  const roundViewKey = useMemo(() => roundViewKeyOf(effective, filtersKey, targetKey), [effective, filtersKey, targetKey]);

  // 목록 미리 세기: 열쇠(목록·조건)가 바뀔 때, 규칙 값이 바뀌었을 때, 실행이 끝났을 때, 새로 멈췄을 때, 결과를 저장했을 때, 설정을 저장했을 때,
  // KST 날이 바뀌었을 때, 다시 걸기 뒤 바로 세기가 실패했을 때, 저장된 결과를 고쳤을 때 다시 센다(도는 동안은 막대가 개수를 보이지 않아 세지 않는다).
  // 늦게 온 옛 열쇠 답은 버린다(취소 + 지금 열쇠와 맞는 답만 쓴다).
  useEffect(() => {
    if (!canPreview || runId !== null || previewRequest === null) return;
    const controller = new AbortController();
    const key = previewKey;
    const timer = window.setTimeout(() => {
      void request(previewRequest.url, { ...previewRequest.init, signal: controller.signal }, isPreview).then((reply) => {
        if (controller.signal.aborted) return;
        setPreview(reply.ok ? { key, data: reply.data, seq: (previewSeqRef.current += 1) } : null);
      });
    }, PREVIEW_WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // 열쇠 글자가 목록·줄·조건을 모두 담고 규칙 값은 rulesKey 가 담으므로 이 글자들로만 다시 센다(요청은 열쇠가 바뀐 그릴 때의 값을 쓴다)
  }, [canPreview, previewKey, rulesKey, runId, lastStopAt, savedCount, serverDay, recountTick]);

  // 열쇠가 바뀌면 지난 숫자는 쓰지 않는다 — 새 답이 올 때까지 null
  const fresh = canPreview && previewRequest !== null && preview !== null && preview.key === previewKey ? preview.data : null;
  // 줄이 하나도 없으면 세지 않고 0 으로 둔다 — 막대가 「이 목록에는 지금 걸 수 있는 번호가 없습니다」로 막는다
  const callable = canPreview && previewRequest === null ? 0 : fresh === null ? null : fresh.callable;
  const skipped = fresh === null ? null : fresh.skipped;
  const round = fresh === null || fresh.round === undefined ? null : fresh.round;
  const roundSeq = round === null || preview === null ? null : preview.seq;
  // 다시 걸도록 한 같은 필터이고, 아직 걸 번호가 0개이며 한 바퀴 끝도 아니다(오늘 건 번호·부재 기다림만 남음).
  // 0.8.2 「오늘 건 번호라 내일부터」는 오늘 건 번호가 실제로 있을 때만 — 부재 다시 걸기 기다림만 남았으면 「걸 수 있는 번호가 없습니다」가 맞다.
  const restartedToday =
    fresh !== null &&
    restartedKey === previewKey &&
    fresh.callable === 0 &&
    !(fresh.round !== undefined && fresh.round.done) &&
    (fresh.skipped["called-today"] ?? 0) > 0;
  const targetEmpty = targetCount > 0 && fresh !== null && fresh.targetTotal === 0;

  const run = useCallback(
    async <T>(name: ActionName, job: () => Promise<Reply<T>>): Promise<Reply<T>> => {
      if (activeRef.current.has(name)) return { ok: false, message: "" };
      activeRef.current.add(name);
      setBusy((prev) => ({ ...prev, [name]: true }));
      try {
        const reply = await job();
        // 성공이든 실패든 끝나면 상태를 바로 다시 읽는다
        await refreshRef.current();
        return reply;
      } finally {
        activeRef.current.delete(name);
        setBusy((prev) => ({ ...prev, [name]: false }));
      }
    },
    [],
  );

  const refresh = useCallback(() => refreshRef.current(), []);
  // 시작을 거절하는 그 클릭이 상태도 바로 다시 읽는다 — 저장 직후 읽기가 실패해 「다시 읽는 중」으로 막혔을 때 다음 읽기(최대 60초 뒤)까지 기다리지 않게.
  // 이 클릭은 옛 조건으로 만든 것이라 그대로 거절이고, 읽기가 성공해 막힘이 풀리면 다음 클릭부터 시작된다.
  const refuseStart = useCallback((): Promise<Reply<never>> => {
    if (rereadPending) void refreshRef.current();
    return Promise.resolve({ ok: false, message: startRefusal });
  }, [rereadPending, startRefusal]);
  const setPairingOpen = useCallback((open: boolean) => {
    pairingOpenRef.current = open;
  }, []);
  const dismissSaved = useCallback(() => setJustSaved(false), []);

  // 걸 조건(내 필터)은 서버가 저장값으로 정한다 — 목록 모드는 목록 id 만, 줄 모드는 줄 id 와 목록 이름만 보낸다(narrow 가 있으면 조건에 맞는 줄 id)
  const start = useCallback(
    (): Promise<Reply<unknown>> =>
      startRefusal !== ""
        ? refuseStart()
        : run("start", async () => {
            const reply = await request("/api/autocall/runs", jsonInit("POST", startBodyOf(effective)), isAnything);
            if (reply.ok) setJustSaved(false);
            return reply;
          }),
    [run, effective, startRefusal, refuseStart],
  );
  const stop = useCallback(() => run("stop", () => request("/api/autocall/runs/current/stop", { method: "POST" }, isAnything)), [run]);
  // 0.8.0 다시 걸기 → 다시 세기 → (걸 번호가 있으면) 시작. 줄 모드에서 걸 줄을 정할 수 없으면 서버를 부르지 않는다.
  const restartRound = useCallback(
    (): Promise<Reply<RoundRestart>> =>
      startRefusal !== ""
        ? refuseStart()
        : run<RoundRestart>("round", async () => {
            const posted = await request("/api/autocall/round", jsonInit("POST", roundBodyOf(stable)), isRoundStart);
            if (!posted.ok) return posted;
            // 앱이 직접 세는 길은 미리 세기 주소를 부르지 않는다 — 바로 시작하고, 걸 번호가 없으면 서버가 멈춤으로 알린다
            if (skipPreview) {
              setRestartedKey(null);
              const direct = await start();
              return direct.ok ? { ok: true, data: { started: true } } : direct;
            }
            // 바퀴가 새로 시작됐으니 걸 수 있는 번호가 달라졌다 — 바로 다시 센다(늦게 온 옛 열쇠 답은 아래 열쇠 비교가 버린다)
            if (previewRequest === null) return { ok: false, message: ERROR_FALLBACK };
            const counted = await request(previewRequest.url, previewRequest.init, isPreview);
            if (!counted.ok) {
              // 서버는 이미 처음부터로 돌렸다 — 「한 바퀴 끝」 옛 숫자를 버리고(시작 단추가 다시 알림 창을 열지 않게) 미리 세기를 다시 부른다
              setPreview(null);
              setRecountTick((n) => n + 1);
              return counted;
            }
            setPreview({ key: previewKey, data: counted.data, seq: (previewSeqRef.current += 1) });
            if (counted.data.callable === 0) {
              setRestartedKey(previewKey);
              return { ok: true, data: { started: false } };
            }
            setRestartedKey(null);
            const started = await start();
            return started.ok ? { ok: true, data: { started: true } } : started;
          }),
    [run, stable, skipPreview, previewRequest, previewKey, start, startRefusal, refuseStart],
  );
  const saveResult = useCallback(
    (attemptId: string, result: string, memo: string, visitFields?: Record<string, string>, extra?: Record<string, unknown>) =>
      run("result", async () => {
        const base = visitFields !== undefined && Object.keys(visitFields).length > 0 ? { result, memo, visitFields } : { result, memo };
        // extra(0.7.0) — 본문 { result, memo, ...extra }. 앱이 실수로 result·memo 를 extra 에 넣어도 고른 값이 이긴다
        const payload = extra === undefined ? base : { ...base, ...extra, result, memo };
        const reply = await request(`/api/autocall/attempts/${encodeURIComponent(attemptId)}/result`, jsonInit("POST", payload), isAnything);
        if (reply.ok) {
          setJustSaved(true);
          setSavedCount((n) => n + 1);
        }
        return reply;
      }),
    [run],
  );
  const unlink = useCallback(() => run("unlink", () => request("/api/autocall/pairing", { method: "DELETE" }, isAnything)), [run]);
  // 설정·필터 네 동작은 목록 모드(ERP)와 narrow 를 준 줄 모드만 서버를 부른다 — narrow 없는 줄 모드는 막고 글만 돌려준다
  const settingsReadOnly = kind === "entries" && narrow === undefined;
  // 저장이 성공하면 응답 값을 바로 화면 상태에 넣는다 — 바로 뒤 다시 읽기가 실패해도(또는 저장 전에 출발한 읽기가 늦게 와도) 옛 값으로 남지 않는다. 읽은 때(fetchedAtMs)는 그대로.
  const patchState = useCallback((change: (prev: AutocallScreenState) => AutocallScreenState) => {
    const cur = snapRef.current;
    if (cur === null) return;
    const next: Snapshot = { ...cur, state: change(cur.state) };
    snapRef.current = next;
    setSnap(next);
  }, []);
  const saveSettings = useCallback(
    (settings: AutocallSettingsInput, expected?: AutocallSettingsInput) =>
      settingsReadOnly
        ? settingsBlocked()
        : run("settings", async () => {
            const reply = await request(
              "/api/autocall/settings",
              jsonInit("PUT", {
                ...settingsBodyOf(settings),
                // 창을 열 때 본 값 — 서버가 지금 저장값과 비교해 다르면 409
                ...(expected === undefined ? {} : { expected: settingsBodyOf(expected) }),
              }),
              isSettings,
            );
            if (reply.ok) {
              // 규칙이 바뀌면 걸 수 있는 번호 수도 바뀌므로 저장 즉시 다시 센다
              setSavedCount((n) => n + 1);
              writeSeqRef.current += 1;
              patchState((prev) => ({ ...prev, settings: reply.data }));
            }
            return reply;
          }),
    [run, settingsReadOnly, patchState],
  );
  const saveMyFilter = useCallback(
    (filters: FilterCondition[], expected?: FilterCondition[] | null) =>
      settingsReadOnly
        ? settingsBlocked()
        : run("filter", async () => {
            const reply = await request(
              "/api/autocall/settings",
              jsonInit("PATCH", { filters, ...(expected === undefined ? {} : { expected }) }),
              isSavedStaffFilter,
            );
            if (reply.ok) {
              // 같은 조건을 다시 저장해도 저장 즉시 다시 센다
              setSavedCount((n) => n + 1);
              writeSeqRef.current += 1;
              const saved = reply.data;
              patchState((prev) => ({ ...prev, myFilter: { ...prev.myFilter, filters: saved.filters, updatedAt: saved.updatedAt, updatedByName: saved.updatedByName } }));
            }
            return reply;
          }),
    [run, settingsReadOnly, patchState],
  );
  // 본인 줄을 고쳤으면 상태 다시 읽기로 내 필터가 바뀌어 다시 센다. 누구 줄인지 훅이 몰라 화면 상태는 바로 못 바꾼다 —
  // 줄 모드 + narrow 는 다시 읽기가 성공할 때까지 시작을 막는다(옛 필터로 거는 것을 막는다).
  const saveStaffFilter = useCallback(
    (userId: string, filters: FilterCondition[], expected?: FilterCondition[] | null) =>
      settingsReadOnly
        ? settingsBlocked()
        : run("filter", async () => {
            const reply = await request(
              "/api/autocall/settings",
              jsonInit("PATCH", { userId, filters, ...(expected === undefined ? {} : { expected }) }),
              isSavedStaffFilter,
            );
            if (reply.ok) {
              writeSeqRef.current += 1;
              if (narrowOn) setRereadPending(true);
            }
            return reply;
          }),
    [run, settingsReadOnly, narrowOn],
  );
  // 목록 모드는 그 탭 기준(listId 를 안 주면 지금 목록), 줄 모드는 listId 없이 읽는다
  const loadStaffFilters = useCallback(
    (forList?: string): Promise<Reply<StaffFilterList>> => {
      if (settingsReadOnly) return settingsBlocked();
      if (kind === "entries") return request("/api/autocall/settings", {}, isStaffFilterList);
      return request(`/api/autocall/settings?${new URLSearchParams({ listId: forList ?? listId }).toString()}`, {}, isStaffFilterList);
    },
    [settingsReadOnly, kind, listId],
  );

  // 연결 창이 열릴 때마다 새 번호 — 창 안 상태에만 두므로 busy 로 막지 않는다(개발 모드 effect 두 번에도 번호가 나온다).
  const requestPairing = useCallback(async (): Promise<Reply<PairingData>> => {
    const reply = await request("/api/autocall/pairing", { method: "POST" }, isPairing);
    void refreshRef.current();
    return reply;
  }, []);

  return {
    state: snap === null ? null : snap.state,
    loadError,
    serverNowMs: clockMs,
    filterCount: myFilters === null ? 0 : myFilters.length,
    targetCount,
    targetEmpty,
    filterEmpty,
    tabOk,
    callable,
    skipped,
    round,
    roundSeq,
    restartedToday,
    viewKey: roundViewKey,
    justSaved,
    busy,
    setPairingOpen,
    start,
    stop,
    restartRound,
    saveResult,
    dismissSaved,
    requestPairing,
    unlink,
    saveSettings,
    saveMyFilter,
    loadStaffFilters,
    saveStaffFilter,
    refresh,
  };
}
