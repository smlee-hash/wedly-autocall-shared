// 보기 전용 설정 창 — 회사 규칙 글과 안내가 나오고, 고치는 칸·저장 단추는 하나도 없어야 한다.
// 화면 그리기 도구 없이 react-dom/server 의 정적 렌더로 글자를 본다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AutocallRulesDialog } from "./AutocallRulesDialog";
import type { AutocallScreenState } from "./autocall-view";

function state(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
    device: null,
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-11-18T01:00:00.000Z",
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
    ...over,
  };
}

const render = (s: AutocallScreenState, kind: "list" | "entries" = "entries", noun = "목록") =>
  renderToStaticMarkup(<AutocallRulesDialog state={s} sourceKind={kind} listNoun={noun} onClose={() => undefined} />);

describe("AutocallRulesDialog — 회사 규칙을 보기만 하는 창", () => {
  it("창 제목과 네 칸의 이름·값이 나온다", () => {
    const html = render(state());
    expect(html).toContain("오토콜 설정");
    for (const text of ["안 받으면 끊는 시간", "25초", "부재 번호 먼저 다시 걸기", "2번", "다시 걸기 간격", "다음 날", "거는 시간", "평일 09:00 ~ 19:00"]) {
      expect(html).toContain(text);
    }
  });

  it("값은 숫자 칸 맞춤(tabular-nums)으로 그린다", () => {
    expect(render(state())).toContain("tabular-nums");
  });

  it("다시 걸기를 안 하면 간격 줄이 없다", () => {
    const html = render(state({ settings: { ...state().settings, retryMax: 0 } }));
    expect(html).toContain("안 함");
    expect(html).not.toContain("다시 걸기 간격");
  });

  it("지금 거는 시간이면 그 딱지, 아니면 「거는 시간 아님」 딱지", () => {
    const within = render(state({ withinHours: true }));
    expect(within).toContain("지금 거는 시간");
    expect(within).not.toContain("지금은 거는 시간 아님");
    const outside = render(state({ withinHours: false }));
    expect(outside).toContain("지금은 거는 시간 아님");
    expect(outside).not.toContain("지금 거는 시간");
  });

  it("「오늘 건 번호 다시 걸기」 줄이 뒤에 붙어도 딱지는 「거는 시간」 줄에 남는다(NO.1090)", () => {
    const html = render(state({ settings: { ...state().settings, redialPerDay: 1 } }));
    expect(html).toContain("하루 1번");
    const hoursAt = html.indexOf("평일 09:00 ~ 19:00");
    const redialAt = html.indexOf("오늘 건 번호 다시 걸기");
    const badgeAt = html.indexOf("지금 거는 시간");
    expect(badgeAt).toBeGreaterThan(hoursAt);
    expect(badgeAt).toBeLessThan(redialAt);
  });

  it("걸 번호 안내는 줄 모드와 목록 모드가 다르다", () => {
    expect(render(state(), "entries")).toContain("걸 번호는 지금 표에 보이는 줄입니다. 표 위 필터·검색으로 줄을 좁히면 그 줄에만 겁니다.");
    expect(render(state(), "list", "탭")).toContain("걸 번호는 지금 고른 탭의 줄입니다.");
  });

  it("고칠 수 있는 사람은 관리자뿐이라고 알린다", () => {
    expect(render(state())).toContain("이 규칙은 관리자만 바꿀 수 있습니다.");
  });

  it("입력칸·고르기칸·저장 단추가 없고 단추는 닫기 하나뿐이다", () => {
    const html = render(state());
    for (const tag of ["<input", "<select", "<textarea"]) expect(html).not.toContain(tag);
    expect(html).not.toContain("저장");
    expect(html.split("<button").length - 1).toBe(1);
    expect(html).toContain('aria-label="닫기"');
  });
});
