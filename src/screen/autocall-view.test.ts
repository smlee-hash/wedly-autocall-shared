// NO.775 오토콜 화면의 순수 규칙 — 승인 시안(docs/previews/2026-11-18-no775-autocall.html)의 renderStart·renderNow 와 같은 글을 내는지 본다.
// 재작업(11-19): 1차 DB 화면 안의 막대·통화 칸으로 옮기며 목록 이름·탭 막기·통화 칸·한가할 때 물음 간격을 더했다.
import type { FilterCondition } from "@wedly/ui-shared";
import { describe, expect, it } from "vitest";
import type { AutocallScreenState } from "./autocall-view";
import * as autocallView from "./autocall-view";
import {
  backoffDelayMs,
  callPanel,
  deviceLine,
  editedText,
  filterChips,
  filterSummary,
  fmtDuration,
  gapOptionLabel,
  hoursLabel,
  isQuiet,
  isSavedDuringCall,
  kstHm,
  listCaption,
  nowMode,
  nowProgress,
  pauseText,
  pollDelayMs,
  retryOptionLabel,
  ringOptionLabel,
  roundStartOf,
  ROUND_DONE_TEXT,
  ROUND_RESTARTED_TODAY_TEXT,
  ruleRows,
  skipRows,
  skipTotal,
  startBlock,
  statePill,
  stopText,
  talkClock,
  targetNote,
  todayRows,
} from "./autocall-view";

// 2026-11-18(수) 10:00 KST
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
    lists: [{ id: "recall", label: "재통화" }],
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

describe("지금 상태 — 시안의 다섯 모드", () => {
  it("아무것도 없으면 멈춤(쉼)", () => {
    expect(nowMode(state())).toBe("idle");
  });
  it("거는 중·울림 시도는 거는 중", () => {
    expect(nowMode(state({ run: RUN, current: DIALING }))).toBe("dialing");
    expect(nowMode(state({ run: RUN, current: { ...DIALING, status: "ringing" } }))).toBe("dialing");
  });
  it("실행은 열렸는데 시도가 아직 없으면(다음 번호 고르는 틈) 거는 중", () => {
    expect(nowMode(state({ run: RUN }))).toBe("dialing");
  });
  it("받은 통화(active)는 연결됨 — 결과를 이미 저장했어도 통화가 끝날 때까지 연결됨", () => {
    expect(nowMode(state({ run: { ...RUN, status: "connected" }, current: ACTIVE, pendingResult: PENDING }))).toBe("connected");
    expect(nowMode(state({ current: ACTIVE, pendingResult: null }))).toBe("connected");
  });
  it("통화가 끝났고 결과가 없으면 결과 입력 기다림", () => {
    expect(nowMode(state({ pendingResult: { ...PENDING, status: "ended", talkSec: 134 } }))).toBe("result");
  });
  it("오늘 멈춘 실행이 있으면 멈춤(까닭 보임)", () => {
    expect(nowMode(state({ lastStop: { stopReason: "staff-stop", endedAt: "2026-11-18T00:30:00.000Z" } }))).toBe("paused");
  });
  it("어제 멈춘 실행은 까닭을 보이지 않는다", () => {
    const s = state({ lastStop: { stopReason: "staff-stop", endedAt: "2026-11-17T09:00:00.000Z" } });
    expect(nowMode(s)).toBe("idle");
    expect(pauseText(s)).toBeNull();
  });
  it("알약 글과 색 — 시안 map 그대로", () => {
    expect(statePill("idle")).toEqual({ label: "멈춤", tone: "stop" });
    expect(statePill("paused")).toEqual({ label: "멈춤", tone: "stop" });
    expect(statePill("dialing")).toEqual({ label: "거는 중", tone: "live" });
    expect(statePill("connected")).toEqual({ label: "연결됨", tone: "ok" });
    expect(statePill("result")).toEqual({ label: "결과 입력 기다림", tone: "ok" });
  });
});

describe("멈춘 까닭 글 — 업무폰 앱(AppText.stopWhy)과 같은 표", () => {
  it.each([
    ["staff-stop", "직원이 멈춤"],
    ["incoming", "걸려 온 전화가 있어 멈췄습니다"],
    ["hours", "거는 시간이 끝나 멈췄습니다"],
    ["unpaired", "업무폰 연결을 끊었습니다"],
    ["device-changed", "업무폰 연결을 끊었습니다"],
    ["empty", "목록의 번호를 모두 걸었습니다"],
    ["dial-failed", "전화를 걸지 못해 멈췄습니다"],
    ["dialer-role", "업무폰의 통화 읽기가 꺼져 멈췄습니다"],
    ["device-lost", "업무폰 소식이 끊겨 멈췄습니다"],
    ["auth-revoked", "오토콜 사용 권한이 없어 멈췄습니다"],
    ["connected", "받은 통화가 있어 멈췄습니다"],
    ["모르는-까닭", "오토콜이 멈췄습니다"],
    ["", "오토콜이 멈췄습니다"],
  ])("%s → %s", (reason, text) => {
    expect(stopText(reason)).toBe(text);
  });
  it("받은 통화로 멈췄고 결과를 저장했으면 「결과를 저장했습니다」(시안 finishSaved)", () => {
    expect(pauseText(state({ lastStop: { stopReason: "connected", endedAt: "2026-11-18T00:40:00.000Z" } }))).toBe("결과를 저장했습니다");
  });
  it("열린 실행이 있거나 끝난 시각이 없으면 까닭을 보이지 않는다", () => {
    expect(pauseText(state({ run: RUN, lastStop: { stopReason: "staff-stop", endedAt: "2026-11-18T00:30:00.000Z" } }))).toBeNull();
    expect(pauseText(state({ lastStop: { stopReason: "staff-stop", endedAt: null } }))).toBeNull();
  });
  it("KST 자정 경계 — 어제 23:59 KST 에 멈춘 것은 오늘이 아니다", () => {
    const s = state({ serverNow: "2026-11-17T15:00:30.000Z", lastStop: { stopReason: "hours", endedAt: "2026-11-17T14:59:00.000Z" } });
    expect(pauseText(s)).toBeNull();
  });
});

describe("오토콜 시작 단추 — 시안 renderStart", () => {
  it("시작할 수 있으면 막힘 없음", () => {
    expect(startBlock(state(), 5)).toEqual({ running: false, disabled: false, why: "" });
  });
  it("업무폰이 없으면 연결부터", () => {
    expect(startBlock(state({ device: null }), 5)).toEqual({ running: false, disabled: true, why: "업무폰을 먼저 연결해 주세요" });
  });
  it("서버가 막는 차례 그대로 — 옛 판 앱 → 통화 읽기 → 신호 끊김 → 거는 시간 → 결과", () => {
    const base = state();
    const dev = base.device ?? null;
    if (!dev) throw new Error("기기 준비 실패");
    expect(startBlock(state({ device: { ...dev, appVersion: "1.0.0", dialerRole: false } }), 5).why).toBe("업무폰 오토콜 앱을 새 판(1.3.0)으로 설치해야 오토콜을 시작할 수 있습니다");
    expect(startBlock(state({ device: { ...dev, dialerRole: false }, withinHours: false }), 5).why).toBe("업무폰 오토콜 앱에서 「통화 읽기 켜기」를 마쳐 주세요");
    expect(startBlock(state({ device: { ...dev, online: false }, withinHours: false }), 5).why).toBe("업무폰 앱이 꺼져 있거나 인터넷이 끊겼습니다");
    expect(startBlock(state({ withinHours: false, pendingResult: { ...PENDING, status: "ended" } }), 5).why).toBe("지금은 거는 시간이 아닙니다 (평일 09:00 ~ 19:00)");
    expect(startBlock(state({ pendingResult: { ...PENDING, status: "ended" } }), 5).why).toBe("통화 결과를 저장해야 다음 번호를 겁니다");
  });
  it("거는 시간 글은 설정의 시간을 쓴다", () => {
    const s = state({ withinHours: false, settings: { ...state().settings, hours: { start: "10:00", end: "18:00" } } });
    expect(startBlock(s, 5).why).toBe("지금은 거는 시간이 아닙니다 (평일 10:00 ~ 18:00)");
  });
  it("걸 수 있는 번호가 0개면 막는다 — 아직 못 셌으면(null) 막지 않는다", () => {
    expect(startBlock(state(), 0)).toEqual({ running: false, disabled: true, why: "이 목록에는 지금 걸 수 있는 번호가 없습니다" });
    expect(startBlock(state(), null).disabled).toBe(false);
  });
  it("도는 중에는 시작 대신 멈춤 — 글은 비운다", () => {
    expect(startBlock(state({ run: RUN, current: DIALING }), 5)).toEqual({ running: true, disabled: true, why: "" });
  });
  it("통화 중에 결과를 저장했으면 통화가 끝날 때까지 기다리라고 알린다", () => {
    const s = state({ current: ACTIVE, pendingResult: null });
    expect(isSavedDuringCall(s)).toBe(true);
    expect(startBlock(s, 5)).toEqual({ running: true, disabled: true, why: "결과를 저장했습니다 — 통화가 끝나면 다시 시작할 수 있습니다" });
  });
  it("받은 통화의 결과를 아직 안 골랐으면 저장 전 상태", () => {
    expect(isSavedDuringCall(state({ current: ACTIVE, pendingResult: PENDING }))).toBe(false);
  });
  it("지금 탭이 서버 목록에 없으면(지워진 탭 등) 막는다 — 업무폰·시간·결과 다음, 번호 0개보다 먼저", () => {
    expect(startBlock(state(), 5, false)).toEqual({ running: false, disabled: true, why: "이 탭은 오토콜 목록으로 쓸 수 없습니다" });
    expect(startBlock(state(), 0, false).why).toBe("이 탭은 오토콜 목록으로 쓸 수 없습니다");
    expect(startBlock(state({ device: null }), 5, false).why).toBe("업무폰을 먼저 연결해 주세요");
    expect(startBlock(state({ pendingResult: { ...PENDING, status: "ended" } }), 5, false).why).toBe("통화 결과를 저장해야 다음 번호를 겁니다");
    expect(startBlock(state(), 5, true).disabled).toBe(false);
  });
  // NO.797 — 대상 조건에 맞는 DB 가 0개면 시작하지 않는다
  it("대상 조건에 맞는 DB 가 없으면 막는다 — 탭 막기 다음, 번호 0개보다 먼저", () => {
    expect(startBlock(state(), 0, true, true)).toEqual({ running: false, disabled: true, why: "오토콜 대상 조건에 맞는 DB가 없습니다" });
    expect(startBlock(state(), null, true, true).why).toBe("오토콜 대상 조건에 맞는 DB가 없습니다");
    expect(startBlock(state(), 0, false, true).why).toBe("이 탭은 오토콜 목록으로 쓸 수 없습니다");
    expect(startBlock(state({ device: null }), 0, true, true).why).toBe("업무폰을 먼저 연결해 주세요");
    expect(startBlock(state(), 5, true, false).disabled).toBe(false);
    expect(startBlock(state({ run: RUN, current: DIALING }), 0, true, true)).toEqual({ running: true, disabled: true, why: "" });
  });
  // 줄 모드(narrow) — 표에는 줄이 있는데 설정 조건에 맞는 줄이 하나도 없으면 시작하지 않는다
  it("조건에 맞는 줄이 없으면 막는다 — 대상 조건 막기 다음, 번호 0개보다 먼저", () => {
    expect(startBlock(state(), 0, true, false, true)).toEqual({ running: false, disabled: true, why: "조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요" });
    expect(startBlock(state(), null, true, false, true).why).toBe("조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요");
    expect(startBlock(state(), 0, true, true, true).why).toBe("오토콜 대상 조건에 맞는 DB가 없습니다");
    expect(startBlock(state(), 0, false, false, true).why).toBe("이 탭은 오토콜 목록으로 쓸 수 없습니다");
    expect(startBlock(state({ device: null }), 0, true, false, true).why).toBe("업무폰을 먼저 연결해 주세요");
    expect(startBlock(state(), 5, true, false, false).disabled).toBe(false);
    expect(startBlock(state({ run: RUN, current: DIALING }), 0, true, false, true)).toEqual({ running: true, disabled: true, why: "" });
  });
  // 0.7.0 — 여섯째 인자는 번호 0개일 때만 바꾼다. 안 주면 위 시험 전부 그대로다
  it("noCallableText 를 주면 번호 0개일 때 그 글로 막는다 — 다른 까닭의 글은 그대로", () => {
    expect(startBlock(state(), 0, true, false, false, { noCallableText: "올린 번호가 없습니다" })).toEqual({ running: false, disabled: true, why: "올린 번호가 없습니다" });
    expect(startBlock(state({ device: null }), 0, true, false, false, { noCallableText: "올린 번호가 없습니다" }).why).toBe("업무폰을 먼저 연결해 주세요");
    expect(startBlock(state(), 5, true, false, false, { noCallableText: "올린 번호가 없습니다" })).toEqual({ running: false, disabled: false, why: "" });
    expect(startBlock(state(), null, true, false, false, { noCallableText: "올린 번호가 없습니다" }).disabled).toBe(false);
  });
  it("allowEmptyStart 를 주면 번호 0개여도 막지 않는다 — 글은 noCallableText 가 있을 때만 남는다", () => {
    expect(startBlock(state(), 0, true, false, false, { allowEmptyStart: true })).toEqual({ running: false, disabled: false, why: "" });
    expect(startBlock(state(), 0, true, false, false, { allowEmptyStart: true, noCallableText: "올린 번호가 없습니다" })).toEqual({
      running: false,
      disabled: false,
      why: "올린 번호가 없습니다",
    });
  });
  it("allowEmptyStart 도 다른 까닭은 풀지 않는다 — 업무폰·시간·결과 저장·탭·필터가 먼저 막는다", () => {
    const allow = { allowEmptyStart: true };
    expect(startBlock(state({ device: null }), 0, true, false, false, allow).disabled).toBe(true);
    expect(startBlock(state({ withinHours: false }), 0, true, false, false, allow).disabled).toBe(true);
    expect(startBlock(state({ pendingResult: { ...PENDING, status: "ended" } }), 0, true, false, false, allow).why).toBe("통화 결과를 저장해야 다음 번호를 겁니다");
    expect(startBlock(state(), 0, false, false, false, allow).why).toBe("이 탭은 오토콜 목록으로 쓸 수 없습니다");
    expect(startBlock(state(), 0, true, false, true, allow).why).toBe("조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요");
    expect(startBlock(state({ run: RUN, current: DIALING }), 0, true, false, false, allow)).toEqual({ running: true, disabled: true, why: "" });
  });
});

describe("목록 이름 — 막대에 「탭 이름 탭 · 내 필터 N개」(NO.803)", () => {
  it("「내 필터 N개」를 붙인다 — 비웠으면 「내 필터 0개」(0.8.3 승인 시안)", () => {
    expect(listCaption("재통화", 0)).toBe("재통화 탭 · 내 필터 0개");
    expect(listCaption("재통화", 2)).toBe("재통화 탭 · 내 필터 2개");
  });
  it("필터를 아직 모르거나 읽지 못했으면(null) 0개라고 하지 않고 뺀다", () => {
    expect(listCaption("재통화", null)).toBe("재통화 탭");
    expect(listCaption("재통화", null, 1)).toBe("재통화 탭 · 대상 조건 1개");
  });
  it("관리자 대상 조건이 있으면 「대상 조건 N개」를 뒤에 붙인다", () => {
    expect(listCaption("재통화", 2, 1)).toBe("재통화 탭 · 내 필터 2개 · 대상 조건 1개");
    expect(listCaption("재통화", 0, 3)).toBe("재통화 탭 · 내 필터 0개 · 대상 조건 3개");
    expect(listCaption("재통화", 0, 0)).toBe("재통화 탭 · 내 필터 0개");
  });
  it("넷째 값으로 목록 낱말을 바꾼다 — 기본은 「탭」이라 ERP 결과는 그대로", () => {
    expect(listCaption("경정청구", 0, 0, "목록")).toBe("경정청구 목록 · 내 필터 0개");
    expect(listCaption("경정청구", 2, 1, "목록")).toBe("경정청구 목록 · 내 필터 2개 · 대상 조건 1개");
    expect(listCaption("재통화", 2, 1, "탭")).toBe(listCaption("재통화", 2, 1));
  });
});

// NO.803 직원별 오토콜 필터 — 관리자 목록의 필터 요약·마지막 수정 글
const FIELDS = [
  { key: "businessAddress", label: "사업장 주소", type: "text" },
  { key: "businessType", label: "사업자 유형(자동)", type: "select" },
  { key: "createdAt", label: "등록일", type: "date" },
];

describe("필터 요약 — 「사업장 주소 포함 수원시」", () => {
  it("칸 이름·조건 이름·값을 한 줄로, 여러 조건은 「 · 」로 잇는다", () => {
    expect(filterSummary([{ field: "businessAddress", operator: "contains", value: "수원시" }], FIELDS)).toBe("사업장 주소 포함 수원시");
    expect(
      filterSummary(
        [
          { field: "businessAddress", operator: "contains", value: "수원시" },
          { field: "businessType", operator: "in", value: ["법인", "법인(추정)"] },
        ],
        FIELDS,
      ),
    ).toBe("사업장 주소 포함 수원시 · 사업자 유형(자동) 값과 동일 법인, 법인(추정)");
  });
  it("값이 없는 조건은 조건 이름까지만, 기간은 「~」로 잇는다", () => {
    expect(filterSummary([{ field: "businessAddress", operator: "is_empty" }], FIELDS)).toBe("사업장 주소 비어있음");
    expect(filterSummary([{ field: "createdAt", operator: "date_today" }], FIELDS)).toBe("등록일 오늘");
    expect(filterSummary([{ field: "createdAt", operator: "date_between", value: ["2026-11-01", "2026-11-23"] }], FIELDS)).toBe("등록일 기간 선택 2026-11-01 ~ 2026-11-23");
  });
  it("없는 칸이면 칸 id 그대로, 빈 목록은 「필터 없음」, 읽지 못한 필터는 「필터를 읽지 못함」", () => {
    expect(filterSummary([{ field: "gone", operator: "not_contains", value: "전북" }], FIELDS)).toBe("gone 포함하지 않음 전북");
    expect(filterSummary([], FIELDS)).toBe("필터 없음");
    expect(filterSummary(null, FIELDS)).toBe("필터를 읽지 못함");
  });
});

describe("마지막 수정 — 「홍길동 · 11/23 14:05」(한국 시각)", () => {
  it("고친 사람과 한국 날짜·시각, 없으면 「—」", () => {
    expect(editedText("2026-11-23T05:05:00.000Z", "홍길동")).toBe("홍길동 · 11/23 14:05");
    // 한국 날짜가 하루 넘어가는 때
    expect(editedText("2026-11-23T15:30:00.000Z", "김영희")).toBe("김영희 · 11/24 00:30");
    expect(editedText("2026-11-23T05:05:00.000Z", "")).toBe("11/23 14:05");
    expect(editedText(null, "홍길동")).toBe("—");
    expect(editedText("not-a-date", "홍길동")).toBe("—");
  });
});

describe("내 오토콜 필터를 읽지 못했으면 시작을 막는다", () => {
  it("서버가 저장값을 읽지 못했으면(null) 까닭을 보인다 — 넓혀 걸지 않는다", () => {
    const broken = state({ myFilter: { filters: null, updatedAt: null, updatedByName: "" } });
    expect(startBlock(broken, null)).toEqual({ running: false, disabled: true, why: "내 오토콜 필터를 읽지 못했습니다. 설정에서 다시 저장해 주세요" });
    // 앞 까닭(업무폰·시간)이 먼저
    expect(startBlock({ ...broken, device: null }, null).why).toBe("업무폰을 먼저 연결해 주세요");
  });
});

describe("시간 글", () => {
  it("fmt — 시안 그대로(0초·N초·M분 SS초)", () => {
    expect(fmtDuration(0)).toBe("0초");
    expect(fmtDuration(9)).toBe("9초");
    expect(fmtDuration(60)).toBe("1분 00초");
    expect(fmtDuration(134)).toBe("2분 14초");
    expect(fmtDuration(-3)).toBe("0초");
    expect(fmtDuration(12.9)).toBe("12초");
  });
  it("통화 시계 m:ss", () => {
    expect(talkClock(0)).toBe("0:00");
    expect(talkClock(75)).toBe("1:15");
    expect(talkClock(-1)).toBe("0:00");
  });
  it("KST 시:분", () => {
    expect(kstHm("2026-11-18T01:42:10.000Z")).toBe("10:42");
    expect(kstHm("2026-11-17T15:05:00.000Z")).toBe("00:05");
  });
});

describe("지금 칸의 글·막대", () => {
  it("쉼 — 줄표와 안내", () => {
    expect(nowProgress(state(), NOW_MS)).toEqual({ company: "—", phone: "오토콜 시작을 누르면 여기에 거는 번호가 뜹니다", barPct: 0, text: "" });
  });
  it("멈춤 — 까닭이 업체 자리에", () => {
    const s = state({ lastStop: { stopReason: "incoming", endedAt: "2026-11-18T00:59:00.000Z" } });
    expect(nowProgress(s, NOW_MS).company).toBe("걸려 온 전화가 있어 멈췄습니다");
  });
  it("거는 중 — 서버 시각 기준 울린 초 / 끊는 시간", () => {
    const p = nowProgress(state({ run: RUN, current: DIALING }), NOW_MS);
    expect(p).toEqual({ company: "(주)가나정밀", phone: "010-****-5521", barPct: 40, text: "10초 / 25초" });
  });
  it("울린 초는 끊는 시간을 넘지 않는다", () => {
    const p = nowProgress(state({ run: RUN, current: DIALING }), NOW_MS + 60_000);
    expect(p.barPct).toBe(100);
    expect(p.text).toBe("25초 / 25초");
  });
  it("다음 번호 고르는 틈", () => {
    expect(nowProgress(state({ run: RUN }), NOW_MS)).toEqual({ company: "—", phone: "업무폰이 다음 번호를 거는 중입니다", barPct: 0, text: "" });
  });
  it("연결됨 — 받은 때부터 통화 시계", () => {
    const p = nowProgress(state({ current: ACTIVE, pendingResult: PENDING }), NOW_MS);
    expect(p).toEqual({ company: "(주)가나정밀", phone: "010-****-5521", barPct: 100, text: "통화 1:05" });
  });
  it("결과 입력 기다림 — 끝난 통화 시간", () => {
    const p = nowProgress(state({ pendingResult: { ...PENDING, status: "ended", talkSec: 134 } }), NOW_MS);
    expect(p).toEqual({ company: "(주)가나정밀", phone: "010-****-5521", barPct: 100, text: "통화 2분 14초" });
  });
});

describe("통화 칸 — 왼쪽 아래, 상세창 위에 뜨는 작은 칸(옛 결과 창을 대신한다)", () => {
  it("거는 중 — 울린 초 / 끊는 시간, 상세 열기는 그 업체 줄", () => {
    expect(callPanel(state({ run: RUN, current: DIALING }), NOW_MS, false)).toEqual({
      kind: "dialing",
      pill: { label: "거는 중", tone: "live" },
      company: "(주)가나정밀",
      phone: "010-****-5521",
      text: "10초 / 25초",
      entryId: "e1",
      attemptId: null,
    });
  });
  it("다음 번호 고르는 틈 — 업체 없이 안내만", () => {
    expect(callPanel(state({ run: RUN }), NOW_MS, false)).toEqual({
      kind: "dialing",
      pill: { label: "거는 중", tone: "live" },
      company: "—",
      phone: "업무폰이 다음 번호를 거는 중입니다",
      text: "",
      entryId: null,
      attemptId: null,
    });
  });
  it("받은 통화 — 통화 중에도 결과를 고를 수 있게 결과 칸(「연결됨 · 통화 중」·통화 시계)", () => {
    expect(callPanel(state({ run: { ...RUN, status: "connected" }, current: ACTIVE, pendingResult: PENDING }), NOW_MS, false)).toEqual({
      kind: "result",
      pill: { label: "연결됨 · 통화 중", tone: "ok" },
      company: "(주)가나정밀",
      phone: "010-****-5521",
      text: "통화 1:05",
      entryId: "e1",
      attemptId: "a1",
    });
  });
  it("통화가 끝나고 결과를 기다림 — 「통화 끝 · 시간」", () => {
    expect(callPanel(state({ pendingResult: { ...PENDING, status: "ended", talkSec: 134 } }), NOW_MS, false)).toEqual({
      kind: "result",
      pill: { label: "통화 끝 · 2분 14초", tone: "ok" },
      company: "(주)가나정밀",
      phone: "010-****-5521",
      text: "",
      entryId: "e1",
      attemptId: "a1",
    });
  });
  it("통화 중에 결과를 이미 저장함 — 연결됨, 결과 칸 없이", () => {
    expect(callPanel(state({ current: ACTIVE, pendingResult: null }), NOW_MS, false)).toMatchObject({ kind: "connected", pill: { label: "연결됨", tone: "ok" }, text: "통화 1:05", entryId: "e1", attemptId: null });
  });
  it("방금 저장함 — 이어서 걸기·닫기 칸(이 화면에서 저장한 뒤에만)", () => {
    expect(callPanel(state({ lastStop: { stopReason: "connected", endedAt: "2026-11-18T00:59:00.000Z" } }), NOW_MS, true)).toEqual({
      kind: "saved",
      pill: { label: "결과 저장함", tone: "ok" },
      company: "결과를 저장했습니다",
      phone: "이어서 걸면 지금 화면 목록으로 다시 겁니다",
      text: "",
      entryId: null,
      attemptId: null,
    });
  });
  it("돌지 않고 방금 저장한 것도 없으면 칸을 띄우지 않는다 — 다시 돌면 저장함 칸은 사라진다", () => {
    expect(callPanel(state(), NOW_MS, false)).toBeNull();
    expect(callPanel(state({ lastStop: { stopReason: "staff-stop", endedAt: "2026-11-18T00:59:00.000Z" } }), NOW_MS, false)).toBeNull();
    expect(callPanel(state({ run: RUN, current: DIALING }), NOW_MS, true)?.kind).toBe("dialing");
  });
});

describe("오늘 표", () => {
  const rows = [
    { id: "a4", at: "2026-11-18T00:59:50.000Z", companyName: "한결식품", phoneMasked: "010-****-3318", result: null, ringSec: 0, talkSec: 0, connected: false },
    { id: "a3", at: "2026-11-18T00:55:00.000Z", companyName: "(주)다온테크", phoneMasked: "010-****-7710", result: "재통화", ringSec: 9, talkSec: 134, connected: true },
    { id: "a2", at: "2026-11-18T00:54:00.000Z", companyName: "세움물산", phoneMasked: "010-****-2093", result: "부재", ringSec: 25, talkSec: 0, connected: false },
    { id: "a1", at: "2026-11-18T00:53:00.000Z", companyName: "(주)가나정밀", phoneMasked: "010-****-5521", result: null, ringSec: 7, talkSec: 0, connected: false },
    { id: "a0", at: "2026-11-18T00:52:00.000Z", companyName: "누리상사", phoneMasked: "010-****-1111", result: null, ringSec: 6, talkSec: 40, connected: true },
  ];
  it("지금 거는 통화·결과를 기다리는 통화는 표에서 뺀다 — 지금 칸과 결과 창에 이미 있다", () => {
    const s = state({ run: RUN, current: { ...DIALING, id: "a4" }, today: { totals: { calls: 5, connected: 2, noAnswer: 1, spentSec: 246 }, rows } });
    expect(todayRows(s).map((r) => r.id)).toEqual(["a3", "a2", "a1", "a0"]);
  });
  it("한 줄 — 시각·결과 딱지·울림·통화", () => {
    const s = state({ today: { totals: { calls: 5, connected: 2, noAnswer: 1, spentSec: 246 }, rows } });
    const out = todayRows(s);
    expect(out[1]).toEqual({ id: "a3", time: "09:55", companyName: "(주)다온테크", phoneMasked: "010-****-7710", result: "재통화", variant: "green", ring: "9초", talk: "2분 14초" });
    expect(out[2]).toMatchObject({ result: "부재", variant: "default", ring: "25초", talk: "0초" });
  });
  it("결과 없이 끝난 줄 — 안 받았으면 「멈춤」, 받았으면 「결과 입력 기다림」", () => {
    const s = state({ today: { totals: { calls: 5, connected: 2, noAnswer: 1, spentSec: 246 }, rows } });
    const out = todayRows(s);
    expect(out.find((r) => r.id === "a1")).toMatchObject({ result: "멈춤", variant: "default" });
    expect(out.find((r) => r.id === "a0")).toMatchObject({ result: "결과 입력 기다림", variant: "default" });
  });
});

describe("업무폰 줄", () => {
  const dev = { model: "SM-M536S", appVersion: "1.0.0", dialerRole: true, lastSeenAt: "2026-11-18T00:59:57.000Z", online: true };
  it("모델 · 앱 판 · N초 전 신호", () => {
    expect(deviceLine(dev, NOW_MS)).toBe("SM-M536S · 앱 1.0.0 · 3초 전 신호");
  });
  it("분·시간·일 단위", () => {
    expect(deviceLine({ ...dev, lastSeenAt: "2026-11-18T00:55:00.000Z" }, NOW_MS)).toBe("SM-M536S · 앱 1.0.0 · 5분 전 신호");
    expect(deviceLine({ ...dev, lastSeenAt: "2026-11-17T22:00:00.000Z" }, NOW_MS)).toBe("SM-M536S · 앱 1.0.0 · 3시간 전 신호");
    expect(deviceLine({ ...dev, lastSeenAt: "2026-11-16T01:00:00.000Z" }, NOW_MS)).toBe("SM-M536S · 앱 1.0.0 · 2일 전 신호");
  });
  it("신호가 없거나 PC 시계가 앞서도 깨지지 않는다", () => {
    expect(deviceLine({ ...dev, lastSeenAt: null }, NOW_MS)).toBe("SM-M536S · 앱 1.0.0 · 신호 없음");
    expect(deviceLine(dev, NOW_MS - 60_000)).toBe("SM-M536S · 앱 1.0.0 · 0초 전 신호");
  });
  it("빈 모델·판은 건너뛴다", () => {
    expect(deviceLine({ ...dev, model: "", appVersion: "" }, NOW_MS)).toBe("3초 전 신호");
  });
});

describe("빠지는 번호 — 걸린 번호가 있는 줄만", () => {
  // 2026-12-03 승인 시안 — NO.775 시안은 0개 줄도 보였지만 나중에 승인된 시안이 0개 줄을 숨긴다. 나중 승인을 따른다.
  it("0개 줄은 모두 숨기고 걸린 번호가 있는 줄만 시안 차례 그대로 보인다", () => {
    const rows = skipRows({ refused: 1, contracted: 2, "other-owner": 4 });
    expect(rows.map((r) => r.label)).toEqual(["수신거부", "계약한 업체", "다른 담당·하이브 업체"]);
    expect(rows.map((r) => r.count)).toEqual([1, 2, 4]);
  });

  it("아무 번호도 안 빠지면 줄이 하나도 없다 — 칸이 없는 옛 서버도 같다", () => {
    expect(skipRows({})).toEqual([]);
    expect(skipRows({ refused: 0, "dead-number": 0, status: 0, duplicate: 0, "round-called": 0 })).toEqual([]);
  });

  it("줄 차례는 늘 시안 차례 — 칸을 보낸 차례와 상관없다", () => {
    const rows = skipRows({ status: 356, "invalid-phone": 135, refused: 1211 });
    expect(rows.map((r) => r.label)).toEqual(["수신거부", "번호 없음·잘못된 번호", "진행상태로 빠짐"]);
    expect(rows.at(-1)?.count).toBe(356);
  });

  it("「진행상태로 빠짐」·「목록 안 같은 번호」도 걸린 번호가 있을 때만 맨 뒤에", () => {
    expect(skipRows({ status: 0, duplicate: 0 })).toEqual([]);
    const rows = skipRows({ duplicate: 2, status: 3 });
    expect(rows.map((r) => r.label)).toEqual(["진행상태로 빠짐", "목록 안 같은 번호"]);
    expect(rows.map((r) => r.count)).toEqual([3, 2]);
  });

  it("「관심 없음」으로 빠진 번호는 「수신거부」 바로 아래 줄로 보인다 — 0개면 숨긴다(NO.1068)", () => {
    const rows = skipRows({ "dead-number": 1, "not-interested": 2, refused: 3 });
    expect(rows.map((r) => [r.label, r.count])).toEqual([["수신거부", 3], ["관심 없음", 2], ["결번", 1]]);
    expect(skipRows({ "not-interested": 0 })).toEqual([]);
  });

  it("「통화한 번호 쉬는 기간」 줄은 없어졌다 — 옛 서버가 recent-call 개수를 보내도 줄로 늘어놓지 않는다", () => {
    const rows = skipRows({ "called-today": 1, "recent-call": 5 } as Record<string, number>);
    expect(rows.map((r) => r.label)).toEqual(["오늘 이미 건 번호"]);
    expect(rows.map((r) => r.label)).not.toContain("통화한 번호 쉬는 기간");
    expect(skipTotal(rows)).toBe(1);
  });

  it("합계는 보이는 줄의 합 — 숨긴 줄은 0개라 빠져도 같다", () => {
    expect(skipTotal(skipRows({ refused: 1, duplicate: 2, status: 0 }))).toBe(3);
    expect(skipTotal(skipRows({}))).toBe(0);
  });

  // 0.8.0 — 이번 바퀴에 이미 건 번호(맨 앞). 옛 서버는 이 칸을 보내지 않는다(0 으로 본다)
  it("「이번 바퀴에 이미 건 번호」는 걸린 번호가 있을 때만 맨 앞에 — 0개거나 옛 서버라 칸이 없으면 숨긴다", () => {
    expect(skipRows({ "round-called": 0 })).toEqual([]);
    const rows = skipRows({ "round-called": 1284, "called-today": 37, status: 18 });
    expect(rows.map((r) => r.label)).toEqual(["이번 바퀴에 이미 건 번호", "오늘 이미 건 번호", "진행상태로 빠짐"]);
    expect(rows[0]).toEqual({ reason: "round-called", label: "이번 바퀴에 이미 건 번호", count: 1284 });
  });

  it("합계에는 이번 바퀴에 이미 건 번호도 든다 — 칸이 없으면 0 으로 센다", () => {
    expect(skipTotal(skipRows({ "round-called": 1284, "called-today": 37, status: 18 }))).toBe(1339);
    expect(skipTotal(skipRows({ refused: 2 }))).toBe(2);
  });
});

describe("한 바퀴 끝(0.8.0) — 멈춘 까닭 글·시작 단추·막대 글", () => {
  // startBlock 의 선택값(StartBlockOptions.round) 꼴로 넘긴다
  const DONE = { round: { done: true, restartedToday: false } } as const;
  const RESTARTED_TODAY = { round: { done: false, restartedToday: true } } as const;

  it("글 두 개는 시안 그대로", () => {
    expect(ROUND_DONE_TEXT).toBe("필터 안 번호를 한 번씩 다 걸었습니다");
    expect(ROUND_RESTARTED_TODAY_TEXT).toBe("처음부터 다시 걸도록 했습니다 · 오늘 건 번호라 내일부터 겁니다");
  });

  it("멈춘 까닭 round-done 은 「필터 안 번호를 한 번씩 다 걸었습니다」", () => {
    expect(stopText("round-done")).toBe("필터 안 번호를 한 번씩 다 걸었습니다");
    // 옛 말은 그대로
    expect(stopText("empty")).toBe("목록의 번호를 모두 걸었습니다");
    expect(stopText("뭔가 새 까닭")).toBe("오토콜이 멈췄습니다");
  });

  it("같은 날 round-done 으로 멈췄으면 멈춤 글로도 보인다", () => {
    expect(pauseText(state({ lastStop: { stopReason: "round-done", endedAt: "2026-11-18T00:30:00.000Z" } }))).toBe("필터 안 번호를 한 번씩 다 걸었습니다");
  });

  it("round.done 이면 걸 수 있는 번호가 0개여도 막지 않는다 — 막대 글만 낸다(누르면 알림 창이 열린다)", () => {
    expect(startBlock(state(), 0, true, false, false, DONE)).toEqual({ running: false, disabled: false, why: ROUND_DONE_TEXT });
    expect(startBlock(state(), null, true, false, false, DONE)).toEqual({ running: false, disabled: false, why: ROUND_DONE_TEXT });
  });

  it("앞선 까닭은 round.done 이어도 먼저 막는다 — 업무폰·옛 앱·통화 읽기·신호·거는 시간·결과·탭·내 필터·대상 조건·조건에 맞는 줄", () => {
    const dev = state().device ?? null;
    if (!dev) throw new Error("기기 준비 실패");
    expect(startBlock(state({ device: null }), 0, true, false, false, DONE).why).toBe("업무폰을 먼저 연결해 주세요");
    expect(startBlock(state({ device: { ...dev, appVersion: "1.0.0" } }), 0, true, false, false, DONE).why).toBe("업무폰 오토콜 앱을 새 판(1.3.0)으로 설치해야 오토콜을 시작할 수 있습니다");
    expect(startBlock(state({ device: { ...dev, dialerRole: false } }), 0, true, false, false, DONE).why).toBe("업무폰 오토콜 앱에서 「통화 읽기 켜기」를 마쳐 주세요");
    expect(startBlock(state({ device: { ...dev, online: false } }), 0, true, false, false, DONE).why).toBe("업무폰 앱이 꺼져 있거나 인터넷이 끊겼습니다");
    expect(startBlock(state({ withinHours: false }), 0, true, false, false, DONE).why).toBe("지금은 거는 시간이 아닙니다 (평일 09:00 ~ 19:00)");
    expect(startBlock(state({ pendingResult: { ...PENDING, status: "ended" } }), 0, true, false, false, DONE).why).toBe("통화 결과를 저장해야 다음 번호를 겁니다");
    expect(startBlock(state(), 0, false, false, false, DONE).why).toBe("이 탭은 오토콜 목록으로 쓸 수 없습니다");
    expect(startBlock(state({ myFilter: { filters: null, updatedAt: null, updatedByName: "" } }), 0, true, false, false, DONE).why).toBe(
      "내 오토콜 필터를 읽지 못했습니다. 설정에서 다시 저장해 주세요",
    );
    expect(startBlock(state(), 0, true, true, false, DONE).why).toBe("오토콜 대상 조건에 맞는 DB가 없습니다");
    expect(startBlock(state(), 0, true, false, true, DONE).why).toBe("조건에 맞는 줄이 없습니다. 설정에서 조건을 바꿔 주세요");
  });

  it("도는 중에는 round.done 이어도 멈춤 그대로 — 글은 비운다", () => {
    expect(startBlock(state({ run: RUN, current: DIALING }), 0, true, false, false, DONE)).toEqual({ running: true, disabled: true, why: "" });
  });

  it("round 를 안 주거나 done 이 아니면 지금과 같다 — 옛 서버", () => {
    expect(startBlock(state(), 0)).toEqual({ running: false, disabled: true, why: "이 목록에는 지금 걸 수 있는 번호가 없습니다" });
    expect(startBlock(state(), 0, true, false, false, { round: { done: false, restartedToday: false } }).why).toBe("이 목록에는 지금 걸 수 있는 번호가 없습니다");
    expect(startBlock(state(), 5, true, false, false, { round: { done: false, restartedToday: false } })).toEqual({ running: false, disabled: false, why: "" });
  });

  it("미리 세기의 round 를 시작 단추 입력으로 — 없거나 done 이 아니면 done 거짓", () => {
    expect(roundStartOf(null)).toEqual({ done: false, restartedToday: false });
    expect(roundStartOf(undefined, true)).toEqual({ done: false, restartedToday: true });
    expect(roundStartOf({ done: false, called: 3, allToday: false })).toEqual({ done: false, restartedToday: false });
    expect(roundStartOf({ done: true, called: 1284, allToday: false })).toEqual({ done: true, restartedToday: false });
  });

  it("처음부터 다시 걸도록 했는데 오늘 걸 번호가 0개면 막고 「…내일부터 겁니다」 글을 낸다", () => {
    expect(startBlock(state(), 0, true, false, false, RESTARTED_TODAY)).toEqual({ running: false, disabled: true, why: ROUND_RESTARTED_TODAY_TEXT });
    // 걸 번호가 생겼거나 아직 못 셌으면 막지 않는다
    expect(startBlock(state(), 5, true, false, false, RESTARTED_TODAY)).toEqual({ running: false, disabled: false, why: "" });
    expect(startBlock(state(), null, true, false, false, RESTARTED_TODAY).disabled).toBe(false);
    // 앞선 까닭이 먼저
    expect(startBlock(state({ device: null }), 0, true, false, false, RESTARTED_TODAY).why).toBe("업무폰을 먼저 연결해 주세요");
  });

  it("앱이 직접 세는 길(barView)의 선택값과 함께 — round.done 이 먼저, 「내일부터」 글이 앱 글보다 먼저", () => {
    const APP = { noCallableText: "앱 글", allowEmptyStart: false } as const;
    // round 가 없으면 barView 선택값 그대로(0.7.0)
    expect(startBlock(state(), 0, true, false, false, APP)).toEqual({ running: false, disabled: true, why: "앱 글" });
    expect(startBlock(state(), 0, true, false, false, { ...APP, allowEmptyStart: true })).toEqual({ running: false, disabled: false, why: "앱 글" });
    // round.done 이면 앱 글보다 한 바퀴 끝 글
    expect(startBlock(state(), 0, true, false, false, { ...APP, ...DONE })).toEqual({ running: false, disabled: false, why: ROUND_DONE_TEXT });
    // 방금 처음부터 다시 걸도록 했는데 0개면 「내일부터」 글 — 막을지는 allowEmptyStart 그대로
    expect(startBlock(state(), 0, true, false, false, { ...APP, ...RESTARTED_TODAY })).toEqual({ running: false, disabled: true, why: ROUND_RESTARTED_TODAY_TEXT });
    expect(startBlock(state(), 0, true, false, false, { ...APP, allowEmptyStart: true, ...RESTARTED_TODAY })).toEqual({
      running: false,
      disabled: false,
      why: ROUND_RESTARTED_TODAY_TEXT,
    });
  });
});

describe("알림 창 필터 칩 — 내 필터 한 줄씩", () => {
  it("조건마다 한 칸 — 필터 요약과 같은 글", () => {
    const filters: FilterCondition[] = [
      { field: "businessAddress", operator: "contains", value: "수원시" },
      { field: "businessType", operator: "in", value: ["법인", "법인(추정)"] },
    ];
    expect(filterChips(filters, FIELDS)).toEqual(["사업장 주소 포함 수원시", "사업자 유형(자동) 값과 동일 법인, 법인(추정)"]);
    expect(filterChips(filters, FIELDS).join(" · ")).toBe(filterSummary(filters, FIELDS));
  });
  it("필터가 없거나 읽지 못했으면 빈 목록 — 칸을 그리지 않는다", () => {
    expect(filterChips([], FIELDS)).toEqual([]);
    expect(filterChips(null, FIELDS)).toEqual([]);
  });
});

describe("설정 선택지 글 — 시안 그대로", () => {
  it("끊는 시간·다시 걸기·간격·거는 시간", () => {
    expect([20, 25, 30, 35, 40, 45, 50].map(ringOptionLabel)).toEqual(["20초", "25초", "30초", "35초", "40초", "45초", "50초"]);
    expect([0, 1, 2, 3].map(retryOptionLabel)).toEqual(["안 함", "1번", "2번", "3번"]);
    expect([1, 2, 3].map(gapOptionLabel)).toEqual(["다음 날", "2일 뒤", "3일 뒤"]);
    expect(hoursLabel({ start: "09:00", end: "19:00" })).toBe("평일 09:00 ~ 19:00");
  });
});

describe("보기 전용 설정 창 — 회사 규칙 줄", () => {
  const settings = { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" } };

  it("ERP 설정 창과 같은 칸 이름·차례로 네 줄 — 거는 시간이 마지막", () => {
    expect(ruleRows(settings)).toEqual([
      { label: "안 받으면 끊는 시간", value: "25초" },
      { label: "부재 번호 먼저 다시 걸기", value: "2번" },
      { label: "다시 걸기 간격", value: "다음 날" },
      { label: "거는 시간", value: "평일 09:00 ~ 19:00" },
    ]);
  });

  it("통화한 번호 쉬는 기간은 없어졌다 — 줄도 글 만드는 함수도 없다", () => {
    for (const retryMax of [0, 2]) {
      expect(ruleRows({ ...settings, retryMax }).map((r) => r.label)).not.toContain("통화한 번호 쉬는 기간");
    }
    expect(autocallView).not.toHaveProperty("cooldownOptionLabel");
  });

  it("다시 걸기를 안 하면(0번) 간격 줄을 뺀다", () => {
    expect(ruleRows({ ...settings, retryMax: 0 })).toEqual([
      { label: "안 받으면 끊는 시간", value: "25초" },
      { label: "부재 번호 먼저 다시 걸기", value: "안 함" },
      { label: "거는 시간", value: "평일 09:00 ~ 19:00" },
    ]);
  });

  it("NO.1090 다시 걸기 횟수가 있는 설정(ERP)이면 마지막 줄에 보인다", () => {
    expect(ruleRows({ ...settings, redialPerDay: 1 }).at(-1)).toEqual({ label: "오늘 건 번호 다시 걸기", value: "하루 1번" });
    expect(ruleRows({ ...settings, redialPerDay: 0 }).at(-1)).toEqual({ label: "오늘 건 번호 다시 걸기", value: "안 함" });
  });

  it("간격이 2일이면 「2일 뒤」", () => {
    const row = ruleRows({ ...settings, retryGapDays: 2 }).find((r) => r.label === "다시 걸기 간격");
    expect(row).toEqual({ label: "다시 걸기 간격", value: "2일 뒤" });
  });
});

describe("보기 전용 설정 창 — 걸 번호 안내", () => {
  it("줄 모드는 표에 보이는 줄에만 건다고 알린다", () => {
    expect(targetNote("entries", "목록")).toBe("걸 번호는 지금 표에 보이는 줄입니다. 표 위 필터·검색으로 줄을 좁히면 그 줄에만 겁니다.");
  });

  it("목록 모드는 고른 목록 이름을 넣는다", () => {
    expect(targetNote("list", "탭")).toBe("걸 번호는 지금 고른 탭의 줄입니다.");
    expect(targetNote("list", "목록")).toBe("걸 번호는 지금 고른 목록의 줄입니다.");
  });
});

describe("다시 읽는 간격", () => {
  it("거는 중·통화 중은 2초, 그 밖은 5초, 창이 가려졌으면 15초", () => {
    expect(pollDelayMs("dialing", false, false)).toBe(2000);
    expect(pollDelayMs("connected", false, false)).toBe(2000);
    expect(pollDelayMs("result", false, false)).toBe(5000);
    expect(pollDelayMs("idle", false, false)).toBe(5000);
    expect(pollDelayMs("dialing", true, false)).toBe(15000);
  });
  it("한가하면(실행도 통화도 없음) 30초, 가려졌으면 60초 — 1차 DB 를 여는 모든 직원이 묻는 부담을 줄인다", () => {
    expect(pollDelayMs("idle", false, true)).toBe(30_000);
    expect(pollDelayMs("idle", true, true)).toBe(60_000);
  });
  it("한가함 = 실행·거는 통화·결과 기다림이 모두 없음 — 업무폰이 연결돼 있어도 한가하다", () => {
    expect(isQuiet(state({ device: null }))).toBe(true);
    expect(isQuiet(state())).toBe(true);
    expect(isQuiet(state({ device: null, run: RUN }))).toBe(false);
    expect(isQuiet(state({ run: RUN }))).toBe(false);
    expect(isQuiet(state({ device: null, pendingResult: { ...PENDING, status: "ended" } }))).toBe(false);
  });
  it("읽기가 잇달아 실패하면 간격을 두 배씩 늘리고 60초에서 멈춘다 — 성공하면 원래 간격", () => {
    expect(backoffDelayMs(5000, 0)).toBe(5000);
    expect(backoffDelayMs(5000, 1)).toBe(10_000);
    expect(backoffDelayMs(5000, 2)).toBe(20_000);
    expect(backoffDelayMs(5000, 3)).toBe(40_000);
    expect(backoffDelayMs(5000, 4)).toBe(60_000);
    expect(backoffDelayMs(5000, 50)).toBe(60_000);
    expect(backoffDelayMs(2000, 1)).toBe(4000);
    expect(backoffDelayMs(60_000, 1)).toBe(60_000);
  });
});
