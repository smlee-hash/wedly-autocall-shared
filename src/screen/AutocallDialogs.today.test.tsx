// 「오늘 기록」 창(NO.975, 0.9.14) — 위 한 줄 요약에 「기계 응답 N」이 붙는 때와 안 붙는 때, 줄의 기계 응답 딱지.
// 화면 그리기 도구 없이 react-dom/server 의 정적 렌더로 글자를 본다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TodayDialog } from "./AutocallDialogs";
import type { AutocallScreenState } from "./autocall-view";

type Totals = AutocallScreenState["today"]["totals"];

function state(totals: Partial<Totals> = {}, rows: AutocallScreenState["today"]["rows"] = []): AutocallScreenState {
  return {
    device: null,
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 12, connected: 5, noAnswer: 4, spentSec: 600, ...totals }, rows },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-12-14T01:00:00.000Z",
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
  };
}

const render = (s: AutocallScreenState) => renderToStaticMarkup(<TodayDialog state={s} onClose={() => undefined} />);

/** 요약 한 줄 글 */
function summary(html: string): string {
  const m = /<p class="[^"]*">(오늘 건 통화[^<]*)<\/p>/.exec(html);
  expect(m?.[1]).toContain("오늘 건 통화");
  return m?.[1] ?? "";
}

describe("오늘 기록 창 — 요약 한 줄의 기계 응답", () => {
  it("기계 응답이 0보다 크면 맨 끝에 「· 기계 응답 N」이 붙는다", () => {
    const line = summary(render(state({ machine: 3 })));
    expect(line).toBe("오늘 건 통화 12 · 연결 5 · 부재 4 · 걸린 시간 10분 00초 · 기계 응답 3");
  });

  it("0 이면 붙지 않는다", () => {
    expect(summary(render(state({ machine: 0 })))).not.toContain("기계 응답");
  });

  it("옛 서버(칸 없음)는 지금 문구 그대로", () => {
    expect(summary(render(state()))).toBe("오늘 건 통화 12 · 연결 5 · 부재 4 · 걸린 시간 10분 00초");
  });
});

describe("오늘 기록 창 — 줄의 기계 응답 딱지", () => {
  it("결과가 「기계 응답」인 줄은 보라 딱지로 그린다", () => {
    const html = render(
      state(
        { machine: 1 },
        [{ id: "a1", at: "2026-12-14T00:30:00.000Z", companyName: "가나상사", phoneMasked: "010-****-1234", result: "기계 응답", ringSec: 12, talkSec: 30, connected: true }],
      ),
    );
    expect(html).toContain("기계 응답");
    expect(html).toContain("bg-wedly-purple");
  });
});
