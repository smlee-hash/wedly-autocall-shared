import { describe, expect, it, vi } from "vitest";
import { noticeSigEntries, slackNoticeSignature } from "../rules";
import {
  createTimeNoticeStore,
  hasTimeNotice,
  timeNoticeCount,
  timeNoticeItems,
  type NoticeStorage,
  type TimeNoticeStoreOptions,
} from "./slack-time-notice";
import type { SlackScheduleNotice, SlackScheduleNoticeItem, SlackTimeConstraint } from "./types";

const CONSTRAINT: SlackTimeConstraint = {
  dates: ["2026-12-15"],
  dateLabel: "12월 15일(화)",
  minMinute: 600,
  maxMinute: 1020,
  allowLabel: "10:00 ~ 17:00",
  exclusions: [{ startMinute: 720, endMinute: 780, label: "12:00 ~ 13:00 제외" }],
  structured: true,
};

function item(
  id: string,
  withTime = true,
  region = "화성",
  constraint: SlackTimeConstraint = CONSTRAINT,
): SlackScheduleNoticeItem {
  return {
    id,
    regions: [region],
    label: `${region} ${id}`,
    source: "slack",
    receivedAt: "2026-12-09T01:00:00.000Z",
    rawSummary: "화요일 오전만 가능",
    constraint: withTime ? constraint : null,
  };
}

function schedule(
  version: number,
  items: SlackScheduleNoticeItem[] = [item("a")],
  noticeSig?: string,
): SlackScheduleNotice {
  return noticeSig !== undefined
    ? { version, updatedAt: "2026-12-09T01:00:00.000Z", items, noticeSig }
    : { version, updatedAt: "2026-12-09T01:00:00.000Z", items };
}

/** 확인 뒤 할 일을 바로 돌리지 않고 모아 두었다가 시험이 직접 돌린다(setTimeout 0 대신) */
function makeStore(options: TimeNoticeStoreOptions = {}) {
  const queued: Array<() => void> = [];
  const store = createTimeNoticeStore({ defer: (fn) => queued.push(fn), ...options });
  return { store, flush: () => queued.splice(0).forEach((fn) => fn()), queued };
}

function makeMemoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  const getItem = vi.fn((key: string): string | null => map.get(key) ?? null);
  const setItem = vi.fn((key: string, value: string): void => {
    map.set(key, value);
  });
  const storage: NoticeStorage = { getItem, setItem };
  return { storage, map, getItem, setItem };
}

describe("hasTimeNotice · timeNoticeCount — 시간 조건이 든 요청만 센다", () => {
  it("요청이 없거나 조건이 없는 요청뿐이면 안내가 없다", () => {
    expect(hasTimeNotice(null)).toBe(false);
    expect(hasTimeNotice(undefined)).toBe(false);
    expect(hasTimeNotice(schedule(1, []))).toBe(false);
    expect(hasTimeNotice(schedule(1, [item("a", false)]))).toBe(false);
  });

  it("조건이 하나라도 든 요청이 있으면 안내가 있고 그 요청만 센다", () => {
    const s = schedule(2, [item("a"), item("b", false), item("c")]);
    expect(hasTimeNotice(s)).toBe(true);
    expect(timeNoticeCount(s)).toBe(2);
    expect(timeNoticeItems(s).map((it) => it.id)).toEqual(["a", "c"]);
    expect(timeNoticeCount(null)).toBe(0);
  });
});

describe("createTimeNoticeStore — 처음 들어옴·서명 바뀜", () => {
  it("처음 상태에 시간 안내가 있으면 안내 창이 바로 열린다", () => {
    const { store } = makeStore();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().unconfirmed).toBe(true);
  });

  it("확인한 같은 서명이 다시 와도 창이 다시 열리지 않는다", () => {
    const { store } = makeStore();
    store.receive(schedule(1));
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(1));
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(false);
  });

  it("내용이 같으면 버전이 올라도 안 열리고, 지역·조건이 바뀌면 확인했어도 다시 열린다", () => {
    const { store } = makeStore();
    store.receive(schedule(1, [item("a", true, "화성")]));
    store.confirm();
    // 버전과 id 만 바뀌고 지역·조건이 같으면 서명이 같아 열리지 않는다
    store.receive(schedule(2, [item("b", true, "화성")]));
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
    // 지역이 늘면 서명이 바뀌어 다시 열린다
    store.receive(schedule(3, [item("a", true, "화성"), item("c", true, "수원")]));
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().unconfirmed).toBe(true);
  });

  it("옛 버전 응답은 무시한다 — 현재 값도 창도 그대로", () => {
    const { store } = makeStore();
    store.receive(schedule(5));
    store.confirm();
    store.receive(schedule(3, [item("old", true, "수원")]));
    expect(store.getView().schedule?.version).toBe(5);
    expect(store.getView().modalOpen).toBe(false);
  });

  it("버전이 같고 내용이 다른 응답은 받아들인다(같은 버전 낮추기 아님)", () => {
    const { store } = makeStore();
    store.receive(schedule(5));
    store.receive(schedule(5, [item("a"), item("z", true, "수원")]));
    expect(store.getView().schedule?.items.length).toBe(2);
  });

  it("시간 조건이 없는 지역만 있는 판을 확인한 뒤, 시간 조건 없는 지역이 하나 더 든 판이 오면 창이 열린다", () => {
    const { store } = makeStore();
    store.receive(schedule(1, [item("a", false, "화성")]));
    expect(store.getView().modalOpen).toBe(false);
    store.confirm();
    store.receive(schedule(2, [item("a", false, "화성"), item("b", false, "수원")]));
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().unconfirmed).toBe(true);
  });

  it("시간 조건이 없는 지역이 빠져도(마감) 창이 열리고 changes.removed 에 그 지역이 들어간다", () => {
    const mem = makeMemoryStorage();
    const first = makeStore({ storageKey: "notice-v1", storage: mem.storage });
    first.store.receive(schedule(1, [item("a", false, "화성"), item("b", false, "수원")]));
    // 저장 사본·서버 서명이 없어 저절로 확인된 첫 판도 확인 기준 사본을 저장한다
    expect(mem.setItem).toHaveBeenCalledTimes(1);
    first.store.confirm();
    expect(mem.setItem).toHaveBeenCalledTimes(2);

    // 같은 사본을 읽는 새 저장소에서도 마감을 감지한다
    const next = makeStore({ storageKey: "notice-v1", storage: mem.storage });
    next.store.receive(schedule(2, [item("a", false, "화성")]));
    expect(next.store.getView().modalOpen).toBe(true);
    expect(next.store.getView().unconfirmed).toBe(true);
    expect(next.store.getView().changes).toEqual({
      newIds: [],
      changedIds: [],
      removed: ["수원"],
    });
  });
});

describe("createTimeNoticeStore — 통화 중에는 미뤘다가 끝나면 연다", () => {
  it("통화 중에 새 요청이 오면 창을 열지 않고 「통화 종료 후 안내」 표식만 켠다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().deferred).toBe(true);
  });

  it("통화가 끝나면(active=false) 표식이 꺼지고 창이 열린다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.reportCallState(false, "");
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
  });

  it("다른 업체 통화로 넘어가도(식별자가 달라지면) 창이 열린다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.reportCallState(true, "call-1");
    expect(store.getView().modalOpen).toBe(false);
    store.reportCallState(true, "call-2");
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
  });

  it("식별자가 '' 인 채 통화 중에 변경이 오면 미루고, 새 식별자가 오면 열리며 계속 '' 이면 열지 않는다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "");
    store.receive(schedule(1));
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().modalOpen).toBe(false);

    // 식별자가 계속 '' 이면 같은 통화로 보고 통화 중엔 열지 않는다
    store.reportCallState(true, "");
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().modalOpen).toBe(false);

    // 새 통화 식별자가 보고되면 다음 통화로 넘어간 것으로 보고 창을 연다
    store.reportCallState(true, "attempt-2");
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);

    // 반대로 call-1 에서 미룬 뒤 빈 식별자가 오면 아직 넘어간 줄 알 수 없어 미룬 채 둔다
    const other = makeStore();
    other.store.reportCallState(true, "call-1");
    other.store.receive(schedule(1));
    other.store.reportCallState(true, "");
    expect(other.store.getView().deferred).toBe(true);
    expect(other.store.getView().modalOpen).toBe(false);
  });

  it("미룬 통화 식별자는 처음 것을 지킨다 — 통화 중에 내용이 또 바뀌어도 바뀌지 않는다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.receive(schedule(2, [item("a"), item("b", true, "수원")]));
    // 처음 미룬 통화(call-1) 그대로면 계속 미룬다
    store.reportCallState(true, "call-1");
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().modalOpen).toBe(false);
    // 다른 통화로 넘어가야 연다
    store.reportCallState(true, "call-2");
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
  });

  it("이미 확인한 서명이면 통화가 끝나도 창이 열리지 않는다", () => {
    const { store } = makeStore();
    store.receive(schedule(1));
    store.confirm();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.reportCallState(false, "");
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().deferred).toBe(false);
  });

  it("미루는 중에 확인 단추가 눌려도(다시 열기 뒤 확인) 표식이 꺼진다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.reopen();
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    store.reportCallState(false, "");
    expect(store.getView().modalOpen).toBe(false);
  });
});

describe("createTimeNoticeStore — 확인·다시 열기·시작 전 안내", () => {
  it("확인하면 창이 닫히고 그 서명을 확인한 것으로 기록한다", () => {
    const { store } = makeStore();
    store.receive(schedule(4));
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(4));
    expect(store.getView().modalOpen).toBe(false);
  });

  it("reopen 은 시간 조건 없는 지역만 있어도, 항목 0개여도 열고, 연동 꺼짐(null)이면 안 연다", () => {
    const { store } = makeStore();
    store.reopen();
    expect(store.getView().modalOpen).toBe(false);

    store.receive(schedule(1, [item("a", false, "화성")]));
    store.reopen();
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();

    store.receive(schedule(2, []));
    store.confirm();
    store.reopen();
    expect(store.getView().modalOpen).toBe(true);

    store.receive(null);
    store.reopen();
    expect(store.getView().modalOpen).toBe(false);
  });

  it("다시 열기는 앞서 걸어 둔 「확인 뒤 할 일」을 지운다", () => {
    const { store, flush } = makeStore();
    const cb = vi.fn();
    store.receive(schedule(1));
    store.confirm();
    store.promptIfNeeded(cb);
    store.reopen();
    store.confirm();
    flush();
    expect(cb).not.toHaveBeenCalled();
  });

  it("promptIfNeeded 는 안내가 있으면 창을 열고 true, 확인 뒤에 할 일을 돌린다", () => {
    const { store, flush, queued } = makeStore();
    const cb = vi.fn();
    store.receive(schedule(1));
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.promptIfNeeded(cb)).toBe(true);
    expect(store.getView().modalOpen).toBe(true);
    expect(cb).not.toHaveBeenCalled();
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    // 바로 돌지 않고 한 박자 뒤(setTimeout 0)에 돈다
    expect(cb).not.toHaveBeenCalled();
    expect(queued.length).toBe(1);
    flush();
    expect(cb).toHaveBeenCalledTimes(1);
    // 한 번 돈 일은 다음 확인에서 다시 돌지 않는다
    store.reopen();
    store.confirm();
    flush();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("promptIfNeeded 는 안내가 없으면 false 이고 창도 열지 않는다", () => {
    const { store } = makeStore();
    const cb = vi.fn();
    expect(store.promptIfNeeded(cb)).toBe(false);
    store.receive(schedule(1, [item("a", false)]));
    expect(store.promptIfNeeded(cb)).toBe(false);
    expect(store.getView().modalOpen).toBe(false);
    expect(cb).not.toHaveBeenCalled();
  });

  it("promptIfNeeded 는 미뤄 둔 표식을 지운다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    expect(store.getView().deferred).toBe(true);
    expect(store.promptIfNeeded()).toBe(true);
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
  });

  it("promptIfNeeded(fn, { changesOnly: true }) 는 미확인 변경이 없으면 시간 조건이 있어도 false, 있으면 true 이고 확인 뒤 fn 을 한 번 돌린다", () => {
    const { store, flush } = makeStore();
    const fn = vi.fn();
    store.receive(schedule(1, [item("a", true, "화성")]));
    store.confirm();

    // 이미 확인했으므로 시간 조건이 있어도 changesOnly 면 false
    expect(store.promptIfNeeded(fn, { changesOnly: true })).toBe(false);
    expect(store.getView().modalOpen).toBe(false);
    expect(fn).not.toHaveBeenCalled();

    // 통화 중 미확인 변경이 생겼을 때 changesOnly 면 true, 확인 뒤 한 번만 실행
    store.reportCallState(true, "call-1");
    store.receive(schedule(2, [item("a", true, "화성"), item("b", false, "수원")]));
    expect(store.getView().modalOpen).toBe(false);
    expect(store.promptIfNeeded(fn, { changesOnly: true })).toBe(true);
    expect(store.getView().modalOpen).toBe(true);
    expect(fn).not.toHaveBeenCalled();

    store.confirm();
    flush();
    expect(fn).toHaveBeenCalledTimes(1);
    store.confirm();
    flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("createTimeNoticeStore — 조건 변화·연동 꺼짐", () => {
  it("항목이 비거나 시간 조건이 빠져도 서명이 달라지면 변경 안내로 열리고 통화 중엔 미룬다", () => {
    const { store } = makeStore();
    store.receive(schedule(1, [item("a", true, "화성")]));
    store.confirm();
    store.receive(schedule(2, []));
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();

    store.reportCallState(true, "call-1");
    store.receive(schedule(3, [item("a", true, "화성")]));
    expect(store.getView().deferred).toBe(true);
    store.receive(schedule(4, [item("a", false, "화성")]));
    expect(store.getView().deferred).toBe(true);
    store.reportCallState(false, "");
    expect(store.getView().modalOpen).toBe(true);
  });

  it("연동이 꺼져 null 이 오면 창·표식을 정리하고 값도 비운다(옛 버전보다 낮아도 받는다)", () => {
    const { store } = makeStore();
    store.receive(schedule(9));
    expect(store.getView().modalOpen).toBe(true);
    store.receive(null);
    expect(store.getView().schedule).toBeNull();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
    expect(store.promptIfNeeded()).toBe(false);
  });

  it("연동 꺼짐으로 창이 저절로 닫히면 걸어 둔 시작을 버린다 — 나중의 다른 안내 확인에서 저절로 걸리지 않는다", () => {
    const { store, flush } = makeStore();
    const start = vi.fn();
    store.receive(schedule(1, [item("a", true, "화성")]));
    store.confirm();
    flush();
    expect(store.promptIfNeeded(start)).toBe(true);
    store.receive(null);
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(5, [item("b", true, "수원")]));
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();
    flush();
    expect(start).toHaveBeenCalledTimes(0);
  });

  it("칸을 아직 안 주는 옛 ERP(undefined)는 안내 없음으로 본다", () => {
    const { store } = makeStore();
    store.receive(undefined);
    expect(store.getView().schedule).toBeNull();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().deferred).toBe(false);
  });

  it("꺼졌다 다시 켜져 같은 서명이 오면, 이미 확인한 서명이라 창을 다시 열지 않는다", () => {
    const { store } = makeStore();
    store.receive(schedule(2));
    store.confirm();
    store.receive(null);
    store.receive(schedule(2));
    expect(store.getView().modalOpen).toBe(false);
  });
});

describe("createTimeNoticeStore — 서버 확인(ack)·보류(holding)·사본(storage)·changes·arm·markSeen", () => {
  it("서버 ack.holding=true 면 통화 중이어도 바로 열리고, confirm 하면 sendAck 가 지금 서명으로 한 번 불리고 holding 이 false", () => {
    const sendAck = vi.fn();
    const { store } = makeStore({ sendAck });
    const s = schedule(1, [item("a", false, "화성")]);
    const expectedSig = slackNoticeSignature(true, s.items);

    store.reportCallState(true, "call-1");
    store.receive(s, { sig: null, holding: true });
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().holding).toBe(true);
    expect(store.getView().unconfirmed).toBe(true);
    expect(store.hasUnconfirmedChange()).toBe(true);

    store.confirm();
    expect(sendAck).toHaveBeenCalledTimes(1);
    expect(sendAck).toHaveBeenCalledWith(expectedSig);
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);
  });

  it("다른 탭 확인: 변경으로 저절로 열린 창은 ack.sig 가 지금 서명과 같아지면 닫히고, promptIfNeeded 로 할 일을 걸어 둔 창은 닫히지 않는다", () => {
    const s = schedule(1, [item("a", true, "화성")]);
    const sig = slackNoticeSignature(true, s.items);

    // 변경으로 저절로 열린 창(할 일 없음) -> 닫힘
    const auto = makeStore();
    auto.store.receive(s);
    expect(auto.store.getView().modalOpen).toBe(true);
    expect(auto.store.getView().unconfirmed).toBe(true);
    auto.store.receive(s, { sig, holding: false });
    expect(auto.store.getView().modalOpen).toBe(false);
    expect(auto.store.getView().unconfirmed).toBe(false);

    // promptIfNeeded 로 할 일을 걸어 둔 창 -> 닫히지 않음
    const prompted = makeStore();
    const onStart = vi.fn();
    prompted.store.reportCallState(true, "call-1");
    prompted.store.receive(s);
    expect(prompted.store.promptIfNeeded(onStart)).toBe(true);
    prompted.store.receive(s, { sig, holding: false });
    expect(prompted.store.getView().unconfirmed).toBe(false);
    expect(prompted.store.getView().modalOpen).toBe(true);
    prompted.store.confirm();
    prompted.flush();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("처음 받을 때 서버 ack.sig 또는 사본(storage)의 sig 가 지금 서명과 같으면 시간 조건이 있어도 창이 열리지 않는다", () => {
    const s = schedule(1, [item("a", true, "화성")]);
    const sig = slackNoticeSignature(true, s.items);
    if (sig === null) throw new Error("서명 생성 실패");

    // 서버 ack.sig 일치
    const byServer = makeStore();
    byServer.store.receive(s, { sig, holding: false });
    expect(byServer.store.getView().modalOpen).toBe(false);
    expect(byServer.store.getView().unconfirmed).toBe(false);

    // 브라우저 사본 sig 일치 (생성 시점이 아니라 첫 receive 때 읽는다)
    const entries = noticeSigEntries(s.items).map((e) => [e.region, e.key]);
    const mem = makeMemoryStorage({
      "notice-copy": JSON.stringify({ sig, entries, at: "2026-12-14T00:00:00.000Z" }),
    });
    const byStorage = makeStore({ storageKey: "notice-copy", storage: mem.storage });
    expect(mem.getItem).toHaveBeenCalledTimes(0);
    byStorage.store.receive(s);
    expect(mem.getItem).toHaveBeenCalledTimes(1);
    expect(byStorage.store.getView().modalOpen).toBe(false);
    expect(byStorage.store.getView().unconfirmed).toBe(false);
  });

  it("changes: 사본과 비교해 새 지역만 든 항목은 newIds, 기존 지역의 조건이 바뀐 항목은 changedIds, 그대로인 항목은 어디에도 없고 confirm 뒤 모두 빈 배열", () => {
    const mem = makeMemoryStorage();
    const initial = schedule(1, [
      item("keep", false, "화성"),
      item("edit", true, "수원", CONSTRAINT),
      item("gone", false, "용인"),
    ]);
    const first = makeStore({ storageKey: "notice-changes", storage: mem.storage });
    first.store.receive(initial);
    first.store.confirm();

    const changedConstraint: SlackTimeConstraint = { ...CONSTRAINT, minMinute: 660 };
    const partialNewRegion: SlackScheduleNoticeItem = {
      ...item("partial", false, "화성"),
      regions: ["화성", "오산"],
    };
    const emptyRegion: SlackScheduleNoticeItem = {
      ...item("blank", false, "화성"),
      regions: ["  "],
    };
    const updated = schedule(2, [
      item("keep", false, "화성"),
      item("edit", true, "수원", changedConstraint),
      partialNewRegion,
      emptyRegion,
      item("brand-new", false, "평택"),
    ]);
    const second = makeStore({ storageKey: "notice-changes", storage: mem.storage });
    second.store.receive(updated);
    expect(second.store.getView().changes).toEqual({
      newIds: ["brand-new"],
      changedIds: ["edit", "partial"],
      removed: ["용인"],
    });

    second.store.confirm();
    expect(second.store.getView().changes).toEqual({
      newIds: [],
      changedIds: [],
      removed: [],
    });
  });

  it("arm 은 확인 서명으로 sendAck 를 부르고 창은 그대로이며, sendAck 가 던지거나 거부된 약속을 돌려줘도 저장소가 죽지 않는다", async () => {
    const sendAck = vi.fn();
    const { store } = makeStore({ sendAck });
    // 아직 판이 없으면 보내지 않는다
    store.arm();
    expect(sendAck).toHaveBeenCalledTimes(0);

    const s = schedule(1, [item("a", true, "화성")]);
    const sig = slackNoticeSignature(true, s.items);
    store.receive(s);
    // 처음 미확인 상태에서는 null 로 보낸다
    store.arm();
    expect(sendAck).toHaveBeenCalledTimes(1);
    expect(sendAck).toHaveBeenLastCalledWith(null);
    expect(store.getView().modalOpen).toBe(true);

    store.confirm();
    store.arm();
    expect(sendAck).toHaveBeenCalledTimes(3);
    expect(sendAck).toHaveBeenLastCalledWith(sig);
    expect(store.getView().modalOpen).toBe(false);

    // 동기 예외를 던지는 sendAck
    const throwing = makeStore({
      sendAck: () => {
        throw new Error("sync boom");
      },
    });
    throwing.store.receive(s);
    throwing.store.arm();
    expect(throwing.store.getView().modalOpen).toBe(true);
    throwing.store.confirm();
    expect(throwing.store.getView().modalOpen).toBe(false);

    // 거부된 약속을 돌려주는 sendAck
    const rejecting = makeStore({
      sendAck: () => Promise.reject(new Error("async boom")),
    });
    rejecting.store.receive(s);
    rejecting.store.arm();
    rejecting.store.confirm();
    await Promise.resolve();
    expect(rejecting.store.getView().modalOpen).toBe(false);
  });

  it("markSeen 뒤에는 unconfirmed 가 false 이고 sendAck 가 지금 서명으로 불린다", () => {
    const sendAck = vi.fn();
    const mem = makeMemoryStorage();
    const { store } = makeStore({ sendAck, storageKey: "notice-seen", storage: mem.storage });
    const s = schedule(1, [item("a", true, "화성")]);
    const sig = slackNoticeSignature(true, s.items);

    store.receive(s);
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().unconfirmed).toBe(true);

    store.markSeen();
    expect(store.getView().unconfirmed).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);
    expect(store.getView().modalOpen).toBe(false);
    expect(sendAck).toHaveBeenCalledTimes(1);
    expect(sendAck).toHaveBeenCalledWith(sig);
    expect(mem.setItem).toHaveBeenCalledTimes(1);

    // reopen 으로 연 창은 markSeen 으로 닫히지 않는다
    store.reopen();
    store.markSeen();
    expect(store.getView().modalOpen).toBe(true);
  });

  it("storageKey 를 안 주면 storage 를 한 번도 부르지 않는다", () => {
    const mem = makeMemoryStorage();
    const { store } = makeStore({ storage: mem.storage });
    store.receive(schedule(1));
    store.confirm();
    store.markSeen();
    expect(mem.getItem).toHaveBeenCalledTimes(0);
    expect(mem.setItem).toHaveBeenCalledTimes(0);
  });

  it("서버가 유효한 noticeSig 를 내려 주면 그 값을 지금 서명으로 쓰고, 깨진 사본 JSON 은 무시한다", () => {
    const mem = makeMemoryStorage({ "notice-broken": "{not-valid-json" });
    const sendAck = vi.fn();
    const { store } = makeStore({ storageKey: "notice-broken", storage: mem.storage, sendAck });
    const s = schedule(1, [item("a", true, "화성")], "n1-abcd1234");
    store.receive(s);
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();
    expect(sendAck).toHaveBeenCalledWith("n1-abcd1234");
  });
});

describe("createTimeNoticeStore — 구독", () => {
  it("보이는 값이 바뀔 때만 알리고, 안 바뀌면 같은 객체를 돌려준다", () => {
    const { store } = makeStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    const before = store.getView();
    store.receive(null);
    expect(store.getView()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    store.receive(schedule(1));
    expect(listener).toHaveBeenCalledTimes(1);
    const afterFirst = store.getView();
    expect(afterFirst).not.toBe(before);
    // 같은 내용을 다시 받아도 view·changes 객체가 그대로다
    store.receive(schedule(1));
    expect(store.getView()).toBe(afterFirst);
    expect(store.getView().changes).toBe(afterFirst.changes);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    store.confirm();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

function deferredPromise<T = unknown>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function sigOf(s: SlackScheduleNotice): string {
  const sig = slackNoticeSignature(true, s.items);
  if (sig === null) throw new Error("서명 생성 실패");
  return sig;
}

describe("NO.981 리뷰 지적 — 옛 보류 응답·되돌림·확인 기준", () => {
  it("sendAck 가 아직 안 풀린 Promise 일 때 confirm 직후 늦게 온 옛 holding 응답을 무시한다", () => {
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", true, "수원")]);
    const sig1 = sigOf(s1);
    const pendingAcks: Array<ReturnType<typeof deferredPromise>> = [];
    const sendAck = vi.fn(() => {
      const d = deferredPromise();
      pendingAcks.push(d);
      return d.promise;
    });
    const { store } = makeStore({ sendAck });

    store.receive(s1);
    store.confirm();
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().holding).toBe(true);

    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);

    // confirm 전달이 아직 안 풀린 동안 늦게 도착한 옛 holding 응답은 무시한다
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);
    expect(pendingAcks).toHaveLength(2);
  });

  it("sendAck 가 { ok: false } 로 풀리거나 거절되면 그 뒤 옛 holding 응답에서 창이 다시 열리고 holding 이 true 가 된다", async () => {
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", true, "수원")]);
    const sig1 = sigOf(s1);

    // 1) { ok: false } 로 풀린 경우(fetch 의 Response.ok=false 포함)
    let okFalseCount = 0;
    const okFalseAck = deferredPromise<{ ok: boolean }>();
    const byOkFalse = makeStore({
      sendAck: () => (++okFalseCount === 1 ? { ok: true } : okFalseAck.promise),
    });
    byOkFalse.store.receive(s1);
    byOkFalse.store.confirm();
    byOkFalse.store.receive(s2, { sig: sig1, holding: true });
    byOkFalse.store.confirm();
    okFalseAck.resolve({ ok: false });
    await Promise.resolve();
    byOkFalse.store.receive(s2, { sig: sig1, holding: true });
    expect(byOkFalse.store.getView().modalOpen).toBe(true);
    expect(byOkFalse.store.getView().holding).toBe(true);
    expect(byOkFalse.store.hasUnconfirmedChange()).toBe(true);

    // 2) false 로 풀린 경우
    let boolFalseCount = 0;
    const boolFalseAck = deferredPromise<boolean>();
    const byBoolFalse = makeStore({
      sendAck: () => (++boolFalseCount === 1 ? true : boolFalseAck.promise),
    });
    byBoolFalse.store.receive(s1);
    byBoolFalse.store.confirm();
    byBoolFalse.store.receive(s2, { sig: sig1, holding: true });
    byBoolFalse.store.confirm();
    boolFalseAck.resolve(false);
    await Promise.resolve();
    byBoolFalse.store.receive(s2, { sig: sig1, holding: true });
    expect(byBoolFalse.store.getView().modalOpen).toBe(true);
    expect(byBoolFalse.store.getView().holding).toBe(true);
    expect(byBoolFalse.store.hasUnconfirmedChange()).toBe(true);

    // 3) Promise 가 거절된 경우
    let rejectCount = 0;
    const rejectedAck = deferredPromise<{ ok: boolean }>();
    const byReject = makeStore({
      sendAck: () => (++rejectCount === 1 ? { ok: true } : rejectedAck.promise),
    });
    byReject.store.receive(s1);
    byReject.store.confirm();
    byReject.store.receive(s2, { sig: sig1, holding: true });
    byReject.store.confirm();
    rejectedAck.reject(new Error("network down"));
    await Promise.resolve();
    byReject.store.receive(s2, { sig: sig1, holding: true });
    expect(byReject.store.getView().modalOpen).toBe(true);
    expect(byReject.store.getView().holding).toBe(true);
    expect(byReject.store.hasUnconfirmedChange()).toBe(true);
  });

  it("sendAck 성공 뒤 ackGraceMs 안의 옛 holding 응답은 무시되고, ackGraceMs 가 지나면 창이 열린다", async () => {
    let clock = 10_000;
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", true, "수원")]);
    const sig1 = sigOf(s1);
    const ack2 = deferredPromise<{ ok: boolean }>();
    let callCount = 0;
    const { store } = makeStore({
      now: () => clock,
      ackGraceMs: 5000,
      sendAck: () => (++callCount === 1 ? { ok: true } : ack2.promise),
    });

    store.receive(s1);
    store.confirm();
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(true);
    store.confirm();

    // 확인 전달 성공 시각은 11_000 — 그로부터 5000ms 미만(15_999)까지는 옛 보류 응답을 무시한다
    clock = 11_000;
    ack2.resolve({ ok: true });
    await Promise.resolve();

    clock = 15_999;
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);

    // 유예 시간이 지나면(16_000, 경과 5000ms) 서버 보류를 그대로 받아 창을 연다
    clock = 16_000;
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().holding).toBe(true);
    expect(store.hasUnconfirmedChange()).toBe(true);
  });

  it("여러 번 sendAck 를 보내면 마지막 전달만 센다 — 앞 전달이 늦게 실패로 풀려도 뒤 전달이 성공이면 옛 응답을 계속 무시한다", async () => {
    let clock = 1_000;
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", true, "수원")]);
    const sig1 = sigOf(s1);
    const deliveries: Array<ReturnType<typeof deferredPromise<{ ok: boolean }>>> = [];
    const { store } = makeStore({
      now: () => clock,
      ackGraceMs: 5000,
      sendAck: () => {
        const d = deferredPromise<{ ok: boolean }>();
        deliveries.push(d);
        return d.promise;
      },
    });

    store.receive(s1);
    store.confirm();
    store.receive(s2, { sig: sig1, holding: true });
    // S2 로 첫 전달(confirm)과 둘째 전달(arm)을 연달아 보낸다
    store.confirm();
    store.arm();
    expect(deliveries).toHaveLength(3);

    clock = 2_000;
    deliveries[2].resolve({ ok: true });
    await Promise.resolve();

    // 앞 전달들이 늦게 실패·거절돼도 마지막 전달(성공)의 상태를 덮지 못한다
    deliveries[1].resolve({ ok: false });
    deliveries[0].reject(new Error("late failure"));
    await Promise.resolve();

    clock = 3_000;
    store.receive(s2, { sig: sig1, holding: true });
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().holding).toBe(false);
    expect(store.hasUnconfirmedChange()).toBe(false);
  });

  it("보류로 연 창은 같은 판을 holding=false 로 확인받으면 닫히고, promptIfNeeded 와 reopen 으로 연 창은 닫히지 않는다", () => {
    const plain = schedule(1, [item("a", false, "화성")]);
    const plainSig = sigOf(plain);

    // 빈 저장소에서 첫 응답 holding=true 로 저절로 열린 창 -> 같은 판 확인(holding=false) 뒤 닫힘
    const auto = makeStore();
    auto.store.receive(plain, { sig: null, holding: true });
    expect(auto.store.getView().modalOpen).toBe(true);
    auto.store.receive(plain, { sig: plainSig, holding: false });
    expect(auto.store.getView().modalOpen).toBe(false);
    expect(auto.store.getView().holding).toBe(false);
    expect(auto.store.getView().unconfirmed).toBe(false);

    // promptIfNeeded 로 할 일을 걸어 연 창 -> 같은 응답에도 닫히지 않는다
    const prompted = makeStore();
    const onNext = vi.fn();
    prompted.store.receive(plain, { sig: null, holding: true });
    expect(prompted.store.promptIfNeeded(onNext)).toBe(true);
    prompted.store.receive(plain, { sig: plainSig, holding: false });
    expect(prompted.store.getView().modalOpen).toBe(true);
    expect(prompted.store.getView().holding).toBe(false);
    prompted.store.confirm();
    prompted.flush();
    expect(onNext).toHaveBeenCalledTimes(1);

    // reopen 으로 사람이 연 창 -> 같은 응답에도 닫히지 않는다
    const reopened = makeStore();
    reopened.store.receive(plain, { sig: null, holding: true });
    reopened.store.reopen();
    reopened.store.receive(plain, { sig: plainSig, holding: false });
    expect(reopened.store.getView().modalOpen).toBe(true);
    expect(reopened.store.getView().holding).toBe(false);
  });

  it("통화 중 미룬 변경이 확인한 원래 내용으로 되돌아오면 미룸 표식이 지워지고 통화가 끝나도 창이 열리지 않는다", () => {
    const { store } = makeStore();
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", false, "수원")]);
    const s1Again = schedule(3, [item("a", true, "화성")]);

    store.receive(s1);
    store.confirm();
    store.reportCallState(true, "c1");
    store.receive(s2);
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().unconfirmed).toBe(true);

    store.receive(s1Again);
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
    expect(store.getView().modalOpen).toBe(false);

    store.reportCallState(false, "");
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().deferred).toBe(false);
  });

  it("변경 때문에 저절로 열린 창은 확인한 원래 내용으로 되돌아오면 닫힌다", () => {
    const { store } = makeStore();
    const s1 = schedule(1, [item("a", true, "화성")]);
    const s2 = schedule(2, [item("a", true, "화성"), item("b", false, "수원")]);
    const s1Again = schedule(3, [item("a", true, "화성")]);

    store.receive(s1);
    store.confirm();
    store.receive(s2);
    expect(store.getView().modalOpen).toBe(true);

    store.receive(s1Again);
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);
  });

  it("저장 사본·서버 서명이 없는 첫 판이 시간 조건 없는 지역만이면 저절로 확인 기준 사본을 남겨 다음 변경의 신규·마감을 잡는다", () => {
    const { store } = makeStore();
    store.receive(schedule(1, [item("h1", false, "화성")]));
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().unconfirmed).toBe(false);

    store.receive(schedule(2, [item("s1", false, "수원")]));
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().changes).toEqual({
      newIds: ["s1"],
      changedIds: [],
      removed: ["화성"],
    });
  });

  it("다른 곳에서 확인된 판은 확인 기준 사본도 맞춰 changes 를 비우고, 다음 판은 그 판과 견준 차이만 담는다", () => {
    const { store } = makeStore();
    const s1 = schedule(1, [item("a", false, "화성")]);
    const s2 = schedule(2, [item("b", false, "수원")]);
    const s3 = schedule(3, [item("b", false, "수원"), item("c", false, "평택")]);
    const sig2 = sigOf(s2);

    store.receive(s1);
    store.confirm();
    store.receive(s2);
    expect(store.getView().changes).toEqual({
      newIds: ["b"],
      changedIds: [],
      removed: ["화성"],
    });

    store.receive(s2, { sig: sig2, holding: false });
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().changes).toEqual({
      newIds: [],
      changedIds: [],
      removed: [],
    });

    store.receive(s3);
    expect(store.getView().changes).toEqual({
      newIds: ["c"],
      changedIds: [],
      removed: [],
    });
  });

  it("storageKey 가 있고 저장소에 옛 사본 S0 가 있어도 첫 응답이 S1 확인이면 changes 가 비고 reopen 뒤에도 비며 저장소 사본이 S1 으로 바뀐다", () => {
    const s0 = schedule(1, [item("old", false, "용인")]);
    const s1 = schedule(2, [item("cur", true, "화성")]);
    const sig0 = sigOf(s0);
    const sig1 = sigOf(s1);
    const mem = makeMemoryStorage({
      "notice-e10": JSON.stringify({
        sig: sig0,
        entries: noticeSigEntries(s0.items).map((e) => [e.region, e.key]),
        at: "2026-12-14T00:00:00.000Z",
      }),
    });
    const { store } = makeStore({ storageKey: "notice-e10", storage: mem.storage });

    store.receive(s1, { sig: sig1, holding: false });
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().changes).toEqual({
      newIds: [],
      changedIds: [],
      removed: [],
    });

    store.reopen();
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().changes).toEqual({
      newIds: [],
      changedIds: [],
      removed: [],
    });

    const savedRaw = mem.map.get("notice-e10");
    expect(typeof savedRaw).toBe("string");
    const savedParsed = JSON.parse(savedRaw ?? "{}") as { sig?: string; entries?: unknown };
    expect(savedParsed.sig).toBe(sig1);
    expect(savedParsed.entries).toEqual(noticeSigEntries(s1.items).map((e) => [e.region, e.key]));
  });
});
