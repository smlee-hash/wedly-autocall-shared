// 0.9.2 울리는 중 「결번 — 저장하고 다음 번호」 단추의 순수 규칙 — 서버 상태의 두 칸(canMarkDeadNumber·deadNumberMarked)을 어떻게 읽는지.
// 옛 서버는 두 칸을 안 보내므로 두 칸이 없으면 단추 자리도 없어야 한다(기존 동작 그대로).
import { describe, expect, it } from "vitest";
import { callPanel, type AutocallScreenState } from "./autocall-view";
import {
  DEAD_NUMBER_ARM_MS,
  DEAD_NUMBER_CALL_ENDED_CODE,
  DEAD_NUMBER_ERROR_MS,
  DEAD_NUMBER_LABEL,
  DEAD_NUMBER_MARKED_LABEL,
  DEAD_NUMBER_NOTICE_MS,
  DEAD_NUMBER_RESULT,
  DEAD_NUMBER_SAVED_TEXT,
  deadNumberErrorText,
  deadNumberSavedText,
  deadNumberViewOf,
} from "./dead-number";

const NOW = "2026-11-18T01:00:00.000Z";
const NOW_MS = Date.parse(NOW);

function state(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
    device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-11-18T00:59:57.000Z", online: true },
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: ["제외"], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: NOW,
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
    ...over,
  };
}

const RUN = { id: "r1", listId: "recall", listLabel: "재통화", filterCount: 0, status: "running", startedAt: "2026-11-18T00:50:00.000Z" };
const DIALING = { id: "a1", entryId: "e1", companyName: "(주)가나정밀", phoneMasked: "010-****-5521", status: "dialing", startedAt: "2026-11-18T00:59:50.000Z", answeredAt: null };
const ACTIVE = { ...DIALING, status: "active", answeredAt: "2026-11-18T00:58:55.000Z" };
const PENDING = { id: "a1", entryId: "e1", companyName: "(주)가나정밀", phoneMasked: "010-****-5521", status: "active", talkSec: 0 };
const ENDED = { ...PENDING, status: "ended", talkSec: 12 };

describe("deadNumberViewOf — 서버 상태 current 의 두 칸 읽기", () => {
  it("울리는 중이고 canMarkDeadNumber 가 참이면 단추 자리(저장 전)", () => {
    expect(deadNumberViewOf({ ...DIALING, canMarkDeadNumber: true })).toEqual({ attemptId: "a1", marked: false, companyName: "(주)가나정밀" });
  });
  it("업체 이름(companyName)을 같이 넘긴다 — 앞뒤 빈칸은 떼고, 비었거나 없으면 칸 자체를 두지 않는다", () => {
    expect(deadNumberViewOf({ ...DIALING, companyName: "  가나정밀  ", canMarkDeadNumber: true })?.companyName).toBe("가나정밀");
    expect(deadNumberViewOf({ ...DIALING, companyName: "   ", canMarkDeadNumber: true })).toEqual({ attemptId: "a1", marked: false });
    expect(deadNumberViewOf({ ...DIALING, companyName: "", canMarkDeadNumber: true })).not.toHaveProperty("companyName");
    const { companyName: _omit, ...noName } = DIALING;
    void _omit;
    expect(deadNumberViewOf({ ...noName, canMarkDeadNumber: true })).toEqual({ attemptId: "a1", marked: false });
  });
  it("이미 결번으로 저장했으면(deadNumberMarked 참) 저장함 자리 — 단추가 아니라 「끊는 중」 알약", () => {
    expect(deadNumberViewOf({ ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true })).toEqual({ attemptId: "a1", marked: true, companyName: "(주)가나정밀" });
    expect(deadNumberViewOf({ ...DIALING, deadNumberMarked: true })).toEqual({ attemptId: "a1", marked: true, companyName: "(주)가나정밀" });
  });
  it("두 칸이 없거나 거짓이면 자리 없음 — 옛 서버는 단추가 없다", () => {
    expect(deadNumberViewOf(DIALING)).toBeNull();
    expect(deadNumberViewOf({ ...DIALING, canMarkDeadNumber: false })).toBeNull();
    expect(deadNumberViewOf({ ...DIALING, canMarkDeadNumber: false, deadNumberMarked: false })).toBeNull();
  });
  it("참(true)만 참으로 읽는다 — 글자 「true」 같은 값은 단추를 만들지 않는다", () => {
    const odd = { ...DIALING, canMarkDeadNumber: "true" as unknown as boolean, deadNumberMarked: 1 as unknown as boolean };
    expect(deadNumberViewOf(odd)).toBeNull();
  });
  it("받은 통화(active)이거나 current 가 없으면 자리 없음", () => {
    expect(deadNumberViewOf({ ...ACTIVE, canMarkDeadNumber: true, deadNumberMarked: true })).toBeNull();
    expect(deadNumberViewOf(null)).toBeNull();
    expect(deadNumberViewOf(undefined)).toBeNull();
  });
  it("글과 결과 값은 정해진 그대로 — 결과는 기존 결과 저장 길의 「결번」", () => {
    expect(DEAD_NUMBER_RESULT).toBe("결번");
    expect(DEAD_NUMBER_LABEL).toBe("결번 — 저장하고 다음 번호");
    expect(DEAD_NUMBER_MARKED_LABEL).toBe("결번 저장함 · 끊는 중");
    expect(DEAD_NUMBER_SAVED_TEXT).toBe("결번으로 저장했습니다 · 다음 번호로 넘어갑니다");
    expect(DEAD_NUMBER_CALL_ENDED_CODE).toBe("CALL_ENDED_FIRST");
  });
  it("시간 상수 — 새 번호가 뜬 뒤 1.5초 동안 누름을 막고, 안내 6초·실패 줄 10초", () => {
    expect(DEAD_NUMBER_ARM_MS).toBe(1500);
    expect(DEAD_NUMBER_ERROR_MS).toBe(10000);
    expect(DEAD_NUMBER_NOTICE_MS).toBe(6000);
  });
});

describe("deadNumberSavedText — 저장 성공 안내", () => {
  it("업체 이름이 있으면 「이름」을 앞에 붙인다", () => {
    expect(deadNumberSavedText("(주)가나정밀")).toBe("「(주)가나정밀」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다");
    expect(deadNumberSavedText("  가나정밀 ")).toBe("「가나정밀」 결번으로 저장했습니다 · 다음 번호로 넘어갑니다");
  });
  it("이름이 없거나 비었으면 지금 글(DEAD_NUMBER_SAVED_TEXT) 그대로", () => {
    expect(deadNumberSavedText()).toBe(DEAD_NUMBER_SAVED_TEXT);
    expect(deadNumberSavedText(undefined)).toBe(DEAD_NUMBER_SAVED_TEXT);
    expect(deadNumberSavedText("")).toBe(DEAD_NUMBER_SAVED_TEXT);
    expect(deadNumberSavedText("   ")).toBe(DEAD_NUMBER_SAVED_TEXT);
  });
});

describe("deadNumberErrorText — 저장 실패 안내", () => {
  it("업체 이름이 있으면 「이름」 서버 메시지 — 메시지 글자는 그대로", () => {
    expect(deadNumberErrorText("통화가 먼저 끝나 「부재」로 저장됐습니다.", "(주)가나정밀")).toBe("「(주)가나정밀」 통화가 먼저 끝나 「부재」로 저장됐습니다.");
  });
  it("이름이 없거나 비었으면 메시지만", () => {
    expect(deadNumberErrorText("이미 저장된 결과입니다.")).toBe("이미 저장된 결과입니다.");
    expect(deadNumberErrorText("이미 저장된 결과입니다.", undefined)).toBe("이미 저장된 결과입니다.");
    expect(deadNumberErrorText("이미 저장된 결과입니다.", "  ")).toBe("이미 저장된 결과입니다.");
  });
  it("메시지가 비었으면 이름만 남기지 않고 빈 글 — 보일 것이 없다", () => {
    expect(deadNumberErrorText("", "(주)가나정밀")).toBe("");
    expect(deadNumberErrorText("", undefined)).toBe("");
  });
});

describe("callPanel — 거는 중 칸의 deadNumber", () => {
  it("거는 중 + canMarkDeadNumber → deadNumber {attemptId, marked:false}, attemptId 뜻은 그대로(결과 칸에서만 값, 여기서는 null)", () => {
    const view = callPanel(state({ run: RUN, current: { ...DIALING, canMarkDeadNumber: true } }), NOW_MS, false);
    expect(view).toEqual({
      kind: "dialing",
      pill: { label: "거는 중", tone: "live" },
      company: "(주)가나정밀",
      phone: "010-****-5521",
      text: "10초 / 25초",
      entryId: "e1",
      attemptId: null,
      deadNumber: { attemptId: "a1", marked: false, companyName: "(주)가나정밀" },
    });
    expect(view?.attemptId).toBeNull();
  });
  it("거는 중 + deadNumberMarked → deadNumber marked:true", () => {
    const view = callPanel(state({ run: RUN, current: { ...DIALING, canMarkDeadNumber: false, deadNumberMarked: true } }), NOW_MS, false);
    expect(view?.kind).toBe("dialing");
    expect(view?.deadNumber).toEqual({ attemptId: "a1", marked: true, companyName: "(주)가나정밀" });
    expect(view?.attemptId).toBeNull();
  });
  it("두 칸이 없는 옛 서버 — deadNumber 가 없고(칸 자체가 없다) 기존 모양 그대로", () => {
    const view = callPanel(state({ run: RUN, current: DIALING }), NOW_MS, false);
    expect(view?.deadNumber ?? null).toBeNull();
    expect(view).not.toHaveProperty("deadNumber");
  });
  it("울리는 중이라도 current 가 없는 틈(다음 번호 고르는 중)에는 단추 자리가 없다", () => {
    expect(callPanel(state({ run: RUN }), NOW_MS, false)).not.toHaveProperty("deadNumber");
  });
  it("받은 통화·결과 입력·방금 저장함 칸에는 deadNumber 가 없다 — 두 칸이 참이어도", () => {
    const connected = callPanel(
      state({ run: { ...RUN, status: "connected" }, current: { ...ACTIVE, canMarkDeadNumber: true, deadNumberMarked: true }, pendingResult: PENDING }),
      NOW_MS,
      false,
    );
    expect(connected?.kind).toBe("result");
    expect(connected).not.toHaveProperty("deadNumber");
    const result = callPanel(state({ pendingResult: ENDED }), NOW_MS, false);
    expect(result?.kind).toBe("result");
    expect(result).not.toHaveProperty("deadNumber");
    const saved = callPanel(state(), NOW_MS, true);
    expect(saved?.kind).toBe("saved");
    expect(saved).not.toHaveProperty("deadNumber");
  });
});
