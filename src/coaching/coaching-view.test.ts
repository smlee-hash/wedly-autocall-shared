import { describe, expect, it } from "vitest";
import type { CoachExample, ObjectionLibraryKind, StaffCounts } from "./types";
import {
  filterLibrary,
  formatRate,
  formatScore,
  normalizeCoachConfig,
  parseCoachConfig,
  pickExamples,
  rankStaff,
  scoreBarPct,
} from "./coaching-view";
import { DEFAULT_COACH_CONFIG } from "./types";

// NO.1014 — 순위·응대 고르기·모음 거르기. 숫자는 시안(NO.1014_응대_코칭_시안.html renderRank·renderLib)과 같은 식으로 손으로 셈.
//   점수 = (내 방문접수율 ÷ 평균 방문접수율) × 방문 비중 + (내 조회율 ÷ 평균 조회율) × (1 − 방문 비중), ×100
//   평균은 최소 통화 이상인 직원만으로 낸다. 앱별로 따로면 앱마다 평균·순위를 따로 낸다.

const A: StaffCounts = { userId: "a", name: "김하나", app: "erp", connected: 100, visits: 20, lookups: 16 };
const B: StaffCounts = { userId: "b", name: "이두리", app: "illua", connected: 100, visits: 10, lookups: 10 };
const C: StaffCounts = { userId: "c", name: "박세나", app: "illua", connected: 50, visits: 5, lookups: 2 };
const D: StaffCounts = { userId: "d", name: "최네오", app: "erp", connected: 60, visits: 6, lookups: 3 };
const F: StaffCounts = { userId: "f", name: "정다섯", app: "illua", connected: 20, visits: 10, lookups: 10 };
const H: StaffCounts = { userId: "h", name: "한여섯", app: "erp", connected: 5, visits: 1, lookups: 0 };

const cfg = (visitWeight: number, scope: "together" | "per-app" = "together", minCalls = 30) => ({ visitWeight, minCalls, scope });

describe("rankStaff", () => {
  it("함께 보기 · 방문 50 — 평균은 순위 안 직원만으로, 통화 부족은 맨 뒤에 점수·순위 없이", () => {
    const rows = rankStaff([F, C, B, A], cfg(50));
    expect(rows.map((r) => r.userId)).toEqual(["a", "b", "c", "f"]);
    expect(rows[0].score).toBeCloseTo(129.545, 2);
    expect(rows[1].score).toBeCloseTo(105.682, 2);
    expect(rows[2].score).toBeCloseTo(64.773, 2);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, null]);
    expect(rows[3].score).toBeNull();
    expect(rows.map((r) => r.coaching)).toEqual([true, true, true, false]);
  });

  it("비율은 방문접수 ÷ 연결, 조회 ÷ 방문접수 — 순위 밖 직원도 비율은 보인다", () => {
    const rows = rankStaff([A, F], cfg(50));
    const a = rows.find((r) => r.userId === "a")!;
    const f = rows.find((r) => r.userId === "f")!;
    expect(a.visitRate).toBeCloseTo(0.2, 6);
    expect(a.lookupRate).toBeCloseTo(0.8, 6);
    expect(f.visitRate).toBeCloseTo(0.5, 6);
    expect(f.lookupRate).toBeCloseTo(1, 6);
    expect(a.name).toBe("김하나");
    expect(a.app).toBe("erp");
    expect(a.connected).toBe(100);
  });

  it("방문 100 — 조회는 빼고 방문접수율만, 같은 점수면 연결 많은 직원이 앞", () => {
    const rows = rankStaff([C, B, A], cfg(100));
    expect(rows.map((r) => r.userId)).toEqual(["a", "b", "c"]);
    expect(rows[0].score).toBeCloseTo(150, 6);
    expect(rows[1].score).toBeCloseTo(75, 6);
    expect(rows[2].score).toBeCloseTo(75, 6);
  });

  it("방문 0 — 조회율만", () => {
    const rows = rankStaff([A, B, C], cfg(0));
    expect(rows.map((r) => r.userId)).toEqual(["b", "a", "c"]);
    expect(rows[0].score).toBeCloseTo(136.364, 2);
    expect(rows[1].score).toBeCloseTo(109.091, 2);
    expect(rows[2].score).toBeCloseTo(54.545, 2);
  });

  it("코칭 문구는 상위 3명만", () => {
    const rows = rankStaff([A, B, C, D], cfg(50));
    expect(rows.map((r) => r.userId)).toEqual(["a", "b", "d", "c"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(rows.map((r) => r.coaching)).toEqual([true, true, true, false]);
  });

  it("앱별로 따로 — 앱마다 평균·순위를 따로 내고 ERP 묶음 → 컨설턴트 앱 묶음 → 순위 밖 순서", () => {
    const rows = rankStaff([F, C, B, D, A], cfg(50, "per-app"));
    expect(rows.map((r) => r.userId)).toEqual(["a", "d", "b", "c", "f"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 1, 2, null]);
    expect(rows[0].score).toBeCloseTo(128.205, 2);
    expect(rows[1].score).toBeCloseTo(71.795, 2);
    expect(rows[2].score).toBeCloseTo(121.429, 2);
    expect(rows[3].score).toBeCloseTo(78.571, 2);
    expect(rows.map((r) => r.coaching)).toEqual([true, true, true, true, false]);
  });

  it("최소 통화와 같은 직원은 순위에 든다 · 순위 밖은 연결 많은 순", () => {
    const G: StaffCounts = { userId: "g", name: "유일곱", app: "erp", connected: 30, visits: 3, lookups: 3 };
    const rows = rankStaff([H, G, F], cfg(50));
    expect(rows.map((r) => r.userId)).toEqual(["g", "f", "h"]);
    expect(rows[0].rank).toBe(1);
    expect(rows[1].rank).toBeNull();
    expect(rows[2].rank).toBeNull();
  });

  it("방문접수 0이면 조회율 0, 평균이 0인 항은 0점", () => {
    const X: StaffCounts = { userId: "x", name: "X", app: "erp", connected: 50, visits: 0, lookups: 0 };
    const Y: StaffCounts = { userId: "y", name: "Y", app: "erp", connected: 50, visits: 5, lookups: 0 };
    const rows = rankStaff([X, Y], cfg(50));
    expect(rows.map((r) => r.userId)).toEqual(["y", "x"]);
    expect(rows[0].score).toBeCloseTo(100, 6);
    expect(rows[1].score).toBeCloseTo(0, 6);
    expect(rows[1].lookupRate).toBe(0);
    expect(rows.every((r) => Number.isFinite(r.score))).toBe(true);
  });

  it("빈 목록이면 빈 줄", () => {
    expect(rankStaff([], cfg(50))).toEqual([]);
  });
});

describe("formatScore · formatRate · scoreBarPct", () => {
  it("점수는 반올림 정수, 순위 밖은 –", () => {
    expect(formatScore(129.545)).toBe("130");
    expect(formatScore(64.4)).toBe("64");
    expect(formatScore(null)).toBe("–");
  });

  it("비율은 정수 퍼센트", () => {
    expect(formatRate(0.21)).toBe("21%");
    expect(formatRate(0.785)).toBe("79%");
    expect(formatRate(0)).toBe("0%");
  });

  it("막대 폭은 1위 점수 대비 0~100", () => {
    expect(scoreBarPct(129.545, 129.545)).toBeCloseTo(100, 6);
    expect(scoreBarPct(64.773, 129.545)).toBeCloseTo(50, 2);
    expect(scoreBarPct(null, 129.545)).toBe(0);
    expect(scoreBarPct(10, 0)).toBe(0);
  });
});

const ex = (id: string, kind: CoachExample["kind"], staffUserId: string, staffRank: number, replyText = "응대"): CoachExample => ({
  id,
  kind,
  customerQuote: "고객 말",
  replyText,
  highlights: [],
  staffUserId,
  staffName: staffUserId,
  staffRank,
  visitRate: 0.2,
  lookupRate: 0.8,
  outcomes: ["방문접수"],
  clipSec: 12,
});

describe("pickExamples", () => {
  const list = [ex("e3", "price", "u3", 3), ex("e1", "price", "u1", 1), ex("t1", "trust", "u1", 1), ex("e2", "price", "u2", 2), ex("e4", "price", "u4", 4)];

  it("같은 유형만, 순위 순으로 limit 개", () => {
    expect(pickExamples(list, "price", "u9", 3).map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
  });

  it("본인 응대는 빼고 다음 순위로 채운다", () => {
    expect(pickExamples(list, "price", "u1", 3).map((e) => e.id)).toEqual(["e2", "e3", "e4"]);
  });

  it("모자라면 있는 만큼", () => {
    expect(pickExamples(list, "trust", "u1", 3)).toEqual([]);
    expect(pickExamples(list, "trust", "u2", 3).map((e) => e.id)).toEqual(["t1"]);
  });
});

const kind = (k: ObjectionLibraryKind["kind"], count30d: number, quote: string, reply: string): ObjectionLibraryKind => ({
  kind: k,
  count30d,
  quote,
  examples: [ex(`${k}-1`, k, "u1", 1, reply)],
});

describe("filterLibrary", () => {
  const kinds = [
    kind("price", 12, "수수료가 너무 비싸요", "성공 보수라 받은 금액에서만 나갑니다"),
    kind("trust", 5, "이 번호 어디서 났어요", "공개된 사업장 정보로 연락드렸습니다"),
    kind("timing", 20, "지금 바빠서요", "1분이면 됩니다"),
  ];
  const ids = (r: ObjectionLibraryKind[]) => r.map((k) => k.kind);

  it("전체·빈 검색이면 자주 나온 순", () => {
    expect(ids(filterLibrary(kinds, "all", ""))).toEqual(["timing", "price", "trust"]);
    expect(ids(filterLibrary(kinds, "all", "   "))).toEqual(["timing", "price", "trust"]);
  });

  it("유형을 고르면 그 유형만", () => {
    expect(ids(filterLibrary(kinds, "price", ""))).toEqual(["price"]);
  });

  it("낱말 여럿은 하나라도 맞으면(또는)", () => {
    expect(ids(filterLibrary(kinds, "all", "번호 바빠"))).toEqual(["timing", "trust"]);
  });

  it("유형 이름·응대 글에서도 찾는다", () => {
    expect(ids(filterLibrary(kinds, "all", "비용"))).toEqual(["price"]);
    expect(ids(filterLibrary(kinds, "all", "성공"))).toEqual(["price"]);
  });

  it("맞는 것이 없거나, 고른 유형과 검색이 엇갈리면 빈 목록", () => {
    expect(filterLibrary(kinds, "all", "없는말")).toEqual([]);
    expect(filterLibrary(kinds, "trust", "바빠")).toEqual([]);
  });

  // 검색칸 자리글 예시(「비싸요, 바빠요, 어디서 번호」)가 실제 고객 말과 끝말이 달라도 찾아야 한다 — 12/18 시안 캡처에서 「비싸요」 0건.
  const spoken = [
    kind("price", 142, "수수료가 얼마예요? 비싸면 안 할래요.", "상담이랑 조회는 비용이 전혀 없으시고요"),
    kind("trust", 118, "이 번호 어디서 알았어요? 이런 전화 많이 와서요.", "공개된 사업자 정보로 연락드렸어요"),
    kind("timing", 96, "지금 바빠서요, 나중에 전화 주세요.", "딱 20초만 여쭤볼게요"),
    kind("decision", 77, "세무사님이랑 상의해 보고 연락드릴게요.", "해당 여부 자료를 먼저 만들어 드릴게요"),
  ];

  it("끝말(요·서요·면 등)을 떼고도 찾는다 — 자리글 예시 셋", () => {
    expect(ids(filterLibrary(spoken, "all", "비싸요"))).toEqual(["price"]);
    expect(ids(filterLibrary(spoken, "all", "바빠요"))).toEqual(["timing"]);
    expect(ids(filterLibrary(spoken, "all", "어디서 번호"))).toEqual(["trust"]);
  });

  it("고객 말에 없는 꼴이어도 유형 대표 낱말로 찾는다", () => {
    expect(ids(filterLibrary(spoken, "all", "비싼데요"))).toEqual(["price"]);
    expect(ids(filterLibrary(spoken, "all", "바쁘다"))).toEqual(["timing"]);
    expect(ids(filterLibrary(spoken, "all", "사기 아니에요"))).toEqual(["trust"]);
  });

  it("끝말을 떼면 한 글자만 남는 낱말은 그대로 찾는다", () => {
    // 「해요」를 떼면 아무것도 안 남으므로 「해요」 그대로 — 고객 말·응대 어디에도 없다.
    expect(filterLibrary(spoken, "all", "해요")).toEqual([]);
  });
});

describe("parseCoachConfig · normalizeCoachConfig", () => {
  const ok = { visitWeight: 70, periodDays: 90, minCalls: 40, scope: "per-app" };

  it("저장 요청은 허용 값만 받는다(관리자 PUT)", () => {
    expect(parseCoachConfig(ok)).toEqual(ok);
    expect(parseCoachConfig({ ...ok, visitWeight: 0, minCalls: 10, periodDays: 14, scope: "together" })).toEqual({
      visitWeight: 0,
      minCalls: 10,
      periodDays: 14,
      scope: "together",
    });
    expect(parseCoachConfig({ ...ok, visitWeight: 100, minCalls: 100 })).toEqual({ ...ok, visitWeight: 100, minCalls: 100 });
  });

  it("범위 밖·10 단위 아님·모르는 값·빠진 칸이면 null", () => {
    expect(parseCoachConfig({ ...ok, visitWeight: 75 })).toBeNull();
    expect(parseCoachConfig({ ...ok, visitWeight: 110 })).toBeNull();
    expect(parseCoachConfig({ ...ok, visitWeight: -10 })).toBeNull();
    expect(parseCoachConfig({ ...ok, visitWeight: "50" })).toBeNull();
    expect(parseCoachConfig({ ...ok, minCalls: 0 })).toBeNull();
    expect(parseCoachConfig({ ...ok, minCalls: 35 })).toBeNull();
    expect(parseCoachConfig({ ...ok, periodDays: 60 })).toBeNull();
    expect(parseCoachConfig({ ...ok, scope: "all" })).toBeNull();
    expect(parseCoachConfig({ visitWeight: 50, periodDays: 30, minCalls: 30 })).toBeNull();
    expect(parseCoachConfig(null)).toBeNull();
    expect(parseCoachConfig("x")).toBeNull();
  });

  it("저장된 값을 읽을 때는 칸마다 틀리면 기본값", () => {
    expect(normalizeCoachConfig(ok)).toEqual(ok);
    expect(normalizeCoachConfig(null)).toEqual(DEFAULT_COACH_CONFIG);
    expect(normalizeCoachConfig({ visitWeight: 75, periodDays: 60, minCalls: 30, scope: "per-app" })).toEqual({
      visitWeight: 50,
      periodDays: 30,
      minCalls: 30,
      scope: "per-app",
    });
  });
});
