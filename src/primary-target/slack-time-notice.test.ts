import { describe, expect, it, vi } from "vitest";
import {
  createTimeNoticeStore,
  hasTimeNotice,
  timeNoticeCount,
  timeNoticeItems,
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

function item(id: string, withTime = true): SlackScheduleNoticeItem {
  return {
    id,
    regions: ["화성"],
    label: `화성 ${id}`,
    source: "slack",
    receivedAt: "2026-12-09T01:00:00.000Z",
    rawSummary: "화요일 오전만 가능",
    constraint: withTime ? CONSTRAINT : null,
  };
}

function schedule(version: number, items: SlackScheduleNoticeItem[] = [item("a")]): SlackScheduleNotice {
  return { version, updatedAt: "2026-12-09T01:00:00.000Z", items };
}

/** 확인 뒤 할 일을 바로 돌리지 않고 모아 두었다가 시험이 직접 돌린다(setTimeout 0 대신) */
function makeStore() {
  const queued: Array<() => void> = [];
  const store = createTimeNoticeStore({ defer: (fn) => queued.push(fn) });
  return { store, flush: () => queued.splice(0).forEach((fn) => fn()), queued };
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

describe("createTimeNoticeStore — 처음 들어옴·버전 오름", () => {
  it("처음 상태에 시간 안내가 있으면 안내 창이 바로 열린다", () => {
    const { store } = makeStore();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(true);
    expect(store.getView().deferred).toBe(false);
  });

  it("확인한 같은 버전이 다시 와도 창이 다시 열리지 않는다", () => {
    const { store } = makeStore();
    store.receive(schedule(1));
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(1));
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(false);
  });

  it("버전이 오르면 확인했어도 다시 열린다", () => {
    const { store } = makeStore();
    store.receive(schedule(1));
    store.confirm();
    store.receive(schedule(2, [item("a"), item("b")]));
    expect(store.getView().modalOpen).toBe(true);
  });

  it("옛 버전 응답은 무시한다 — 현재 값도 창도 그대로", () => {
    const { store } = makeStore();
    store.receive(schedule(5));
    store.confirm();
    store.receive(schedule(3, [item("old")]));
    expect(store.getView().schedule?.version).toBe(5);
    expect(store.getView().modalOpen).toBe(false);
  });

  it("버전이 같고 내용이 다른 응답은 받아들인다(같은 버전 낮추기 아님)", () => {
    const { store } = makeStore();
    store.receive(schedule(5));
    store.receive(schedule(5, [item("a"), item("z")]));
    expect(store.getView().schedule?.items.length).toBe(2);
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

  it("식별자가 비어 있으면 같은 통화인지 알 수 없어 열지 않는다(통화 중이면 계속 미룬다)", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.reportCallState(true, "");
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().modalOpen).toBe(false);
  });

  it("미룬 통화 식별자는 처음 것을 지킨다 — 통화 중에 버전이 또 올라도 바뀌지 않는다", () => {
    const { store } = makeStore();
    store.reportCallState(true, "call-1");
    store.receive(schedule(1));
    store.receive(schedule(2, [item("a"), item("b")]));
    // 처음 미룬 통화(call-1) 그대로면 계속 미룬다
    store.reportCallState(true, "call-1");
    expect(store.getView().deferred).toBe(true);
    expect(store.getView().modalOpen).toBe(false);
    // 다른 통화로 넘어가야 연다
    store.reportCallState(true, "call-2");
    expect(store.getView().deferred).toBe(false);
    expect(store.getView().modalOpen).toBe(true);
  });

  it("이미 확인한 버전이면 통화가 끝나도 창이 열리지 않는다", () => {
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
  it("확인하면 창이 닫히고 그 버전을 확인한 것으로 기록한다", () => {
    const { store } = makeStore();
    store.receive(schedule(4));
    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(4));
    expect(store.getView().modalOpen).toBe(false);
  });

  it("「시간 안내」 단추(reopen)는 안내가 있을 때만 열고, 없으면 아무 일도 하지 않는다", () => {
    const { store } = makeStore();
    store.reopen();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(1, [item("a", false)]));
    store.reopen();
    expect(store.getView().modalOpen).toBe(false);
    store.receive(schedule(2));
    store.confirm();
    store.reopen();
    expect(store.getView().modalOpen).toBe(true);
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
});

describe("createTimeNoticeStore — 조건이 사라지거나 연동이 꺼졌을 때", () => {
  it("열려 있던 창은 조건이 모두 사라지면 저절로 닫히고 미룬 표식도 지운다", () => {
    const { store } = makeStore();
    store.receive(schedule(1));
    expect(store.getView().modalOpen).toBe(true);
    store.receive(schedule(2, []));
    expect(store.getView().modalOpen).toBe(false);

    store.reportCallState(true, "call-1");
    store.receive(schedule(3));
    expect(store.getView().deferred).toBe(true);
    store.receive(schedule(4, [item("a", false)]));
    expect(store.getView().deferred).toBe(false);
    store.reportCallState(false, "");
    expect(store.getView().modalOpen).toBe(false);
  });

  it("연동이 꺼져 null 이 오면 창·표식을 정리하고 값도 비운다(옛 버전보다 낮아도 받는다)", () => {
    const { store } = makeStore();
    store.receive(schedule(9));
    expect(store.getView().modalOpen).toBe(true);
    store.receive(null);
    expect(store.getView().schedule).toBeNull();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.promptIfNeeded()).toBe(false);
  });

  it("창이 저절로 닫히면 걸어 둔 시작을 버린다 — 나중의 다른 안내 확인에서 저절로 걸리지 않는다", () => {
    for (const closing of [null, schedule(3, [item("a", false)])]) {
      const { store, flush } = makeStore();
      const start = vi.fn();
      store.receive(schedule(1));
      store.confirm();
      flush();
      expect(store.promptIfNeeded(start)).toBe(true);
      store.receive(closing);
      expect(store.getView().modalOpen).toBe(false);
      store.receive(schedule(5));
      expect(store.getView().modalOpen).toBe(true);
      store.confirm();
      flush();
      expect(start).toHaveBeenCalledTimes(0);
    }
  });

  it("칸을 아직 안 주는 옛 ERP(undefined)는 안내 없음으로 본다", () => {
    const { store } = makeStore();
    store.receive(undefined);
    expect(store.getView().schedule).toBeNull();
    expect(store.getView().modalOpen).toBe(false);
    expect(store.getView().deferred).toBe(false);
  });

  it("꺼졌다 다시 켜져 같은 버전이 오면, 이미 확인한 버전이라 창을 다시 열지 않는다", () => {
    const { store } = makeStore();
    store.receive(schedule(2));
    store.confirm();
    store.receive(null);
    store.receive(schedule(2));
    expect(store.getView().modalOpen).toBe(false);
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
    expect(store.getView()).not.toBe(before);
    off();
    store.confirm();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
