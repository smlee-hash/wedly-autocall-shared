// 슬랙 섭외 요청의 날짜·시간 안내 — 「언제 안내 창을 띄우고 언제 미룰까」 규칙.
// NO.981: 버전 숫자가 아니라 지역·날짜·허용/제외 시간 변경 서명(slackNoticeSignature)으로 바뀜을 판정하고,
// 시간 조건 없는 지역 변경·마감, 확인 사본(storage), 서버 확인(ack)·보류(holding)까지 한 순수 저장소에서 다룬다.
// 화면은 getView()/subscribe() 로 읽고, 통신·타이머·저장소는 밖에서 넣는다.
import { isNoticeSig, noticeSigEntries, slackNoticeSignature, type NoticeSigEntry } from "../rules";
import type { SlackNoticeAck, SlackScheduleNotice, SlackScheduleNoticeItem } from "./types";

/** 시간 조건이 든 요청이 하나라도 있으면 안내할 것이 있다. */
export function hasTimeNotice(schedule: SlackScheduleNotice | null | undefined): boolean {
  return Boolean(schedule) && (schedule?.items ?? []).some((item) => item.constraint !== null);
}

/** 안내 창에 나올 요청 — 시간 조건이 든 것만. */
export function timeNoticeItems(schedule: SlackScheduleNotice | null | undefined): SlackScheduleNoticeItem[] {
  return (schedule?.items ?? []).filter((item) => item.constraint !== null);
}

/** 「시간 안내」 단추의 숫자 — 시간 조건이 든 요청 수. */
export function timeNoticeCount(schedule: SlackScheduleNotice | null | undefined): number {
  return timeNoticeItems(schedule).length;
}

/** 확인 사본을 읽고 쓰는 브라우저 저장소 계약 — 시험에서 메모리 사본을 끼워 넣을 수 있다. */
export interface NoticeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 확인해 둔 사본과 비교한 이번 판의 변화 — 새 지역 항목·바뀐 항목·빠진(마감) 지역. */
export interface TimeNoticeChanges {
  newIds: string[];
  changedIds: string[];
  removed: string[];
}

/** 화면이 읽는 값 — 바뀔 때만 새 객체가 된다(useSyncExternalStore 가 같은 값을 다시 그리지 않게). */
export interface TimeNoticeView {
  schedule: SlackScheduleNotice | null;
  /** 안내 창이 열려 있다 */
  modalOpen: boolean;
  /** 통화 중에 새 변경이 와서 「통화 종료 후 안내」 표식이 켜져 있다 */
  deferred: boolean;
  /** 아직 확인하지 않은 변경이 있거나 서버가 업무폰 다음 번호를 붙잡고 있다(hasUnconfirmedChange() 와 같은 값) */
  unconfirmed: boolean;
  /** 서버가 업무폰 다음 번호를 붙잡고 있다(받은 ack.holding) */
  holding: boolean;
  /** 확인해 둔 사본과 비교한 새 요청·바뀐 요청·빠진 지역 */
  changes: TimeNoticeChanges;
}

export interface TimeNoticeStoreOptions {
  /** 확인 뒤 할 일을 돌리는 방법 — 기본은 setTimeout 0(시험은 직접 돌린다) */
  defer?: (fn: () => void) => void;
  /** 주면 확인 사본을 브라우저에 남긴다. 안 주면 남기지도 읽지도 않는다 */
  storageKey?: string;
  /** 시험용 주입. 안 주고 storageKey 만 있으면 globalThis.localStorage(있을 때만) */
  storage?: NoticeStorage | null;
  /** 확인·무장을 서버에 알림. 안 주면 보내지 않는다 */
  sendAck?: (sig: string | null) => unknown;
  /** 지금 시각(밀리초) — 기본 Date.now(시험에서 시계를 바꾼다) */
  now?: () => number;
  /** 확인 전달이 성공한 뒤 옛 보류 응답을 무시하는 시간(밀리초) — 기본 5000 */
  ackGraceMs?: number;
}

export interface TimeNoticeStore {
  /** 새 상태를 받는다 — 연동이 꺼졌거나 옛 ERP 면 null·undefined. ack 는 서버가 기록한 확인 서명·보류 여부 */
  receive(schedule: SlackScheduleNotice | null | undefined, ack?: SlackNoticeAck | null): void;
  /** 「확인」 — 지금 서명을 확인·사본 저장·서버 전달하고 창을 닫은 뒤, 걸어 둔 할 일을 한 박자 뒤에 돌린다 */
  confirm(): void;
  /** 「안내」 단추 — 연동이 켜져 있으면(schedule !== null) 창을 다시 연다 */
  reopen(): void;
  /** 시작 전 안내 — 미확인 변경이나(changesOnly 가 아니면) 시간 조건이 있으면 창을 열고 true, 없으면 false */
  promptIfNeeded(onConfirmed?: () => void, options?: { changesOnly?: boolean }): boolean;
  /** 지금 통화 중인지와 그 통화 식별자 — 미뤄 둔 안내를 통화가 끝나거나 다른 통화로 넘어갈 때 연다 */
  reportCallState(active: boolean, signature: string): void;
  /** 확인하지 않은 변경이 있거나 서버가 보류 중인지 */
  hasUnconfirmedChange(): boolean;
  /** 서버에 지금 확인 서명을 보내 보류 감시를 무장한다(창·값은 그대로) */
  arm(): void;
  /** 창을 열지 않거나 닫으며 지금 서명을 확인한 것으로 기록·저장·전달한다 */
  markSeen(): void;
  getView(): TimeNoticeView;
  subscribe(listener: () => void): () => void;
}

interface SavedNoticeSnapshot {
  sig: string;
  entries: NoticeSigEntry[];
}

type AckSendStatus = "none" | "pending" | "ok" | "failed";

const DEFAULT_ACK_GRACE_MS = 5000;
const EMPTY_CHANGES: TimeNoticeChanges = { newIds: [], changedIds: [], removed: [] };

const sameSchedule = (a: SlackScheduleNotice | null, b: SlackScheduleNotice | null): boolean =>
  a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));

const sameChanges = (a: TimeNoticeChanges, b: TimeNoticeChanges): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNoticeStorage(value: unknown): value is NoticeStorage {
  if (typeof value !== "object" || value === null) return false;
  return (
    "getItem" in value &&
    typeof value.getItem === "function" &&
    "setItem" in value &&
    typeof value.setItem === "function"
  );
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  if (typeof value === "object" && value !== null) {
    return "then" in value && typeof value.then === "function";
  }
  if (typeof value === "function") {
    return "then" in value && typeof value.then === "function";
  }
  return false;
}

function isAckFailure(value: unknown): boolean {
  if (value === false) return true;
  return typeof value === "object" && value !== null && "ok" in value && value.ok === false;
}

function computeScheduleSig(schedule: SlackScheduleNotice): string {
  if (isNoticeSig(schedule.noticeSig)) return schedule.noticeSig;
  return slackNoticeSignature(true, schedule.items) ?? "n0-empty";
}

function parseSavedSnapshot(raw: string): SavedNoticeSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (!isNoticeSig(parsed.sig)) return null;
    if (!Array.isArray(parsed.entries)) return null;
    if (parsed.at !== undefined && typeof parsed.at !== "string") return null;
    const entries: NoticeSigEntry[] = [];
    for (const pair of parsed.entries) {
      if (!Array.isArray(pair) || pair.length !== 2) return null;
      const region: unknown = pair[0];
      const key: unknown = pair[1];
      if (typeof region !== "string" || typeof key !== "string") return null;
      entries.push({ region, key });
    }
    return { sig: parsed.sig, entries };
  } catch {
    /* 저장된 사본 JSON 이 깨졌으면 사본 없음으로 본다 */
    return null;
  }
}

function computeChanges(
  schedule: SlackScheduleNotice | null,
  snapshot: readonly NoticeSigEntry[] | null,
): TimeNoticeChanges {
  if (snapshot === null || schedule === null) return EMPTY_CHANGES;
  const prevByRegion = new Map<string, Set<string>>();
  for (const entry of snapshot) {
    let keys = prevByRegion.get(entry.region);
    if (!keys) {
      keys = new Set<string>();
      prevByRegion.set(entry.region, keys);
    }
    keys.add(entry.key);
  }

  const newIds: string[] = [];
  const changedIds: string[] = [];
  const currentRegions = new Set<string>();

  for (const item of schedule.items) {
    const entries = noticeSigEntries([item]);
    if (entries.length === 0) continue;
    for (const entry of entries) {
      currentRegions.add(entry.region);
    }
    const allRegionsNew = entries.every((entry) => !prevByRegion.has(entry.region));
    if (allRegionsNew) {
      newIds.push(item.id);
    } else {
      const anyChanged = entries.some((entry) => {
        const keys = prevByRegion.get(entry.region);
        return !keys || !keys.has(entry.key);
      });
      if (anyChanged) {
        changedIds.push(item.id);
      }
    }
  }

  const removed: string[] = [];
  for (const region of prevByRegion.keys()) {
    if (!currentRegions.has(region)) removed.push(region);
  }
  removed.sort((a, b) => a.localeCompare(b, "ko"));

  return { newIds, changedIds, removed };
}

export function createTimeNoticeStore(options: TimeNoticeStoreOptions = {}): TimeNoticeStore {
  const defer = options.defer ?? ((fn: () => void) => void setTimeout(fn, 0));
  const storageKey = options.storageKey ? options.storageKey : undefined;
  const sendAck = options.sendAck;
  const now = options.now ?? (() => Date.now());
  const ackGraceMs = options.ackGraceMs ?? DEFAULT_ACK_GRACE_MS;

  let schedule: SlackScheduleNotice | null = null;
  let currentSig: string | null = null;
  let confirmedSig: string | null = null;
  let initialized = false;
  let snapshot: NoticeSigEntry[] | null = null;
  let modalOpen = false;
  let openedForChange = false;
  let afterConfirm: (() => void) | null = null;
  let callActive = false;
  let callSignature = "";
  let pending = false;
  let deferredSig = "";
  let deferred = false;
  let holding = false;
  let changes: TimeNoticeChanges = EMPTY_CHANGES;
  // 마지막 확인 전달 상태 — 보내는 중·성공 직후 유예 안의 옛 holding 응답을 거르는 데 쓴다
  let ackSeq = 0;
  let ackSentSig: string | null = null;
  let ackSendStatus: AckSendStatus = "none";
  let ackOkAt = 0;

  let view: TimeNoticeView = {
    schedule,
    modalOpen,
    deferred,
    unconfirmed: false,
    holding,
    changes,
  };
  const listeners = new Set<() => void>();

  const isUnconfirmed = (): boolean => schedule !== null && (holding || confirmedSig !== currentSig);

  const resolveStorage = (): NoticeStorage | null => {
    if (!storageKey) return null;
    if (options.storage !== undefined) return options.storage;
    try {
      const candidate = "localStorage" in globalThis ? globalThis.localStorage : null;
      return isNoticeStorage(candidate) ? candidate : null;
    } catch {
      /* 브라우저 저장소에 접근할 수 없으면 사본 없이 동작한다 */
      return null;
    }
  };

  const readSavedSnapshot = (): SavedNoticeSnapshot | null => {
    const store = resolveStorage();
    if (!store || !storageKey) return null;
    try {
      const raw = store.getItem(storageKey);
      if (typeof raw !== "string" || raw === "") return null;
      return parseSavedSnapshot(raw);
    } catch {
      /* 저장소 읽기가 실패하면 사본 없음으로 본다 */
      return null;
    }
  };

  const saveSnapshot = (sig: string, entries: readonly NoticeSigEntry[]): void => {
    const store = resolveStorage();
    if (!store || !storageKey) return;
    try {
      store.setItem(
        storageKey,
        JSON.stringify({
          sig,
          entries: entries.map((entry) => [entry.region, entry.key]),
          at: new Date().toISOString(),
        }),
      );
    } catch {
      /* 저장소 쓰기가 실패해도 메모리 확인 상태는 유지한다 */
    }
  };

  const syncConfirmedSnapshot = (sig: string, items: readonly SlackScheduleNoticeItem[]): void => {
    const entries = noticeSigEntries(items);
    snapshot = entries;
    saveSnapshot(sig, entries);
  };

  const notifyAck = (sig: string | null): void => {
    if (!sendAck) return;
    const seq = ++ackSeq;
    ackSentSig = sig;
    ackSendStatus = "pending";
    try {
      const result = sendAck(sig);
      if (isPromiseLike(result)) {
        result.then(
          (value) => {
            if (seq !== ackSeq) return;
            if (isAckFailure(value)) {
              ackSendStatus = "failed";
            } else {
              ackSendStatus = "ok";
              ackOkAt = now();
            }
          },
          () => {
            /* 서버 확인 전달이 실패해도 저장소 동작은 멈추지 않는다 */
            if (seq !== ackSeq) return;
            ackSendStatus = "failed";
          },
        );
      } else if (seq === ackSeq) {
        ackSendStatus = "ok";
        ackOkAt = now();
      }
    } catch {
      /* sendAck 가 동기로 던져도 저장소 동작은 멈추지 않는다 */
      if (seq === ackSeq) {
        ackSendStatus = "failed";
      }
    }
  };

  const recomputeChanges = (): void => {
    const next = computeChanges(schedule, snapshot);
    if (!sameChanges(changes, next)) {
      changes = next;
    }
  };

  const clearPending = (): void => {
    pending = false;
    deferredSig = "";
    deferred = false;
  };

  const publish = (): void => {
    const unconfirmed = isUnconfirmed();
    if (
      view.schedule === schedule &&
      view.modalOpen === modalOpen &&
      view.deferred === deferred &&
      view.unconfirmed === unconfirmed &&
      view.holding === holding &&
      view.changes === changes
    ) {
      return;
    }
    view = { schedule, modalOpen, deferred, unconfirmed, holding, changes };
    listeners.forEach((listener) => listener());
  };

  return {
    receive(next, ack) {
      const incoming = next ?? null;
      if (incoming === null) {
        // 연동이 꺼졌다 — 값·창·미룸·보류를 모두 정리한다(확인 서명·사본·초기화 여부는 기억한다).
        // 창이 저절로 닫히면 걸어 둔 「확인 뒤 할 일」(시작·다시 걸기)도 버린다.
        schedule = null;
        currentSig = null;
        clearPending();
        modalOpen = false;
        afterConfirm = null;
        openedForChange = false;
        holding = false;
        recomputeChanges();
        publish();
        return;
      }
      // 이미 더 높은 버전을 들고 있으면 늦게 온 옛 응답은 버린다
      if (schedule !== null && incoming.version < schedule.version) return;
      if (!sameSchedule(schedule, incoming)) schedule = incoming;
      const nextSig = computeScheduleSig(incoming);
      currentSig = nextSig;
      const serverSig = isNoticeSig(ack?.sig) ? ack.sig : null;

      if (!initialized) {
        initialized = true;
        const saved = readSavedSnapshot();
        snapshot = saved ? saved.entries : null;
        if (serverSig !== null) {
          confirmedSig = serverSig;
          if (serverSig === nextSig) {
            syncConfirmedSnapshot(nextSig, incoming.items);
          }
        } else if (saved !== null) {
          confirmedSig = saved.sig;
        } else if (!hasTimeNotice(incoming)) {
          // 저장 사본·서버 서명이 없고 시간 조건도 없으면 저절로 확인하며 기준 사본도 맞춘다
          confirmedSig = nextSig;
          syncConfirmedSnapshot(nextSig, incoming.items);
        } else {
          confirmedSig = null;
        }
      } else if (serverSig !== null && serverSig === nextSig && confirmedSig !== nextSig) {
        // 다른 탭·다른 화면에서 이미 확인했다 — 확인 기준 사본도 지금 판으로 맞춘다
        confirmedSig = nextSig;
        syncConfirmedSnapshot(nextSig, incoming.items);
      }

      // 확인 전달이 보내는 중이거나 성공 뒤 유예 시간 안이면 그보다 옛 보류 응답은 무시한다
      const rawHolding = ack?.holding === true;
      const staleHolding =
        rawHolding &&
        ack?.sig !== nextSig &&
        confirmedSig === nextSig &&
        ackSentSig === nextSig &&
        (ackSendStatus === "pending" || (ackSendStatus === "ok" && now() - ackOkAt < ackGraceMs));
      holding = rawHolding && !staleHolding;

      recomputeChanges();

      if (holding) {
        // 서버가 업무폰 다음 번호를 붙잡고 있으면 통화 중이어도 바로 창을 연다
        clearPending();
        if (!modalOpen) {
          modalOpen = true;
          openedForChange = true;
        }
      } else if (confirmedSig !== nextSig) {
        if (callActive) {
          // 통화·결과 입력을 끊지 않고 미뤘다가 통화가 끝나거나 다음 통화로 넘어가면 연다
          if (!pending) deferredSig = callSignature;
          pending = true;
          deferred = true;
        } else {
          clearPending();
          if (!modalOpen) {
            modalOpen = true;
            openedForChange = true;
          }
        }
      } else {
        // 확인한 판과 같아졌고 보류도 아니면 미룸 표식과 변경 때문에 저절로 연 창을 거둔다
        clearPending();
        if (modalOpen && openedForChange && afterConfirm === null) {
          modalOpen = false;
          openedForChange = false;
        }
      }

      publish();
    },

    confirm() {
      if (schedule !== null && currentSig !== null) {
        confirmedSig = currentSig;
        syncConfirmedSnapshot(currentSig, schedule.items);
        notifyAck(currentSig);
      }
      holding = false;
      clearPending();
      modalOpen = false;
      openedForChange = false;
      recomputeChanges();
      const next = afterConfirm;
      afterConfirm = null;
      publish();
      if (next) defer(next);
    },

    reopen() {
      if (schedule === null) return;
      afterConfirm = null;
      clearPending();
      modalOpen = true;
      openedForChange = false;
      publish();
    },

    promptIfNeeded(onConfirmed, promptOptions) {
      if (schedule === null) return false;
      const need = isUnconfirmed() || (!promptOptions?.changesOnly && hasTimeNotice(schedule));
      if (!need) return false;
      afterConfirm = onConfirmed ?? null;
      clearPending();
      modalOpen = true;
      openedForChange = false;
      publish();
      return true;
    },

    reportCallState(active, signature) {
      callActive = active;
      callSignature = signature;
      if (!pending) return;
      // 미룰 때 식별자가 '' 여도 새 식별자가 생기면 다음 통화로 넘어간 것으로 본다
      const switched = signature !== "" && signature !== deferredSig;
      if (!active || switched) {
        clearPending();
        if (isUnconfirmed() && !modalOpen) {
          modalOpen = true;
          openedForChange = true;
        }
        publish();
      }
    },

    hasUnconfirmedChange() {
      return isUnconfirmed();
    },

    arm() {
      if (schedule === null) return;
      notifyAck(confirmedSig);
    },

    markSeen() {
      if (schedule === null || currentSig === null) return;
      confirmedSig = currentSig;
      syncConfirmedSnapshot(currentSig, schedule.items);
      notifyAck(currentSig);
      holding = false;
      clearPending();
      if (modalOpen && openedForChange && afterConfirm === null) {
        modalOpen = false;
        openedForChange = false;
      }
      recomputeChanges();
      publish();
    },

    getView() {
      return view;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
