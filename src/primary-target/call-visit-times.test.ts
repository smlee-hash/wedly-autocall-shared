// NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 화면 틀과 상관없는 규칙(날짜순·문구·상태)을 시험한다.
import { describe, expect, it } from "vitest";
import {
  CALL_VISIT_TIMES_TEXT,
  buildCallVisitTimesView,
  callRegionField,
  callVisitTimesNotice,
  callVisitTimesStaleNote,
  orderVisitTimeItems,
  pickVisitTimesAnswer,
  visitTimeSortDay,
} from "./call-visit-times";
import type { SlackScheduleNotice, SlackScheduleNoticeItem, SlackTimeConstraint } from "./types";

/** 2026-12-16(수) 12:00 서울 */
const NOW_1216 = Date.UTC(2026, 11, 16, 3, 0);
/** 2026-12-30(수) 12:00 서울 — 연말에서 연초 날짜를 다음 해로 읽는지 본다 */
const NOW_1230 = Date.UTC(2026, 11, 30, 3, 0);

function constraint(dates: string[], extra: Partial<SlackTimeConstraint> = {}): SlackTimeConstraint {
  return {
    dates,
    dateLabel: dates.join(", "),
    minMinute: 540,
    maxMinute: 1020,
    allowLabel: "09:00 ~ 17:00",
    exclusions: [],
    structured: true,
    ...extra,
  };
}

function item(id: string, regions: string[], c: SlackTimeConstraint | null): SlackScheduleNoticeItem {
  return {
    id,
    regions,
    label: regions.join(" "),
    source: "slack",
    receivedAt: "2026-12-15T01:00:00.000Z",
    rawSummary: "",
    constraint: c,
  };
}

function schedule(items: SlackScheduleNoticeItem[], version = 3): SlackScheduleNotice {
  return { version, updatedAt: "2026-12-16T01:00:00.000Z", items };
}

describe("CALL_VISIT_TIMES_TEXT — 화면 문구(요청서 문구 그대로)", () => {
  it("제목·없음·주소 확인 문구가 요청서와 같다", () => {
    expect(CALL_VISIT_TIMES_TEXT.title).toBe("방문 가능 시간");
    expect(CALL_VISIT_TIMES_TEXT.regionLabel).toBe("고객 지역");
    expect(CALL_VISIT_TIMES_TEXT.noRequest).toBe("이 지역은 정해진 방문 시간 요청이 없습니다");
    expect(CALL_VISIT_TIMES_TEXT.addressCheck).toBe("주소 확인 필요");
    expect(CALL_VISIT_TIMES_TEXT.loading).toBe("불러오는 중…");
    expect(CALL_VISIT_TIMES_TEXT.failed).toBe("방문 가능 시간을 불러오지 못했습니다");
    expect(CALL_VISIT_TIMES_TEXT.regionFailed).toBe("불러오지 못했습니다");
  });
});

describe("visitTimeSortDay — 요청의 가장 이른 날짜(서울 날짜의 날 번호)", () => {
  it("연도 없는 「M/D」는 지금과 가장 가까운 해로 읽는다(ERP pickDateYear 와 같은 잣대)", () => {
    expect(visitTimeSortDay(item("a", ["x"], constraint(["12/17"])), NOW_1216)).toBe(Date.UTC(2026, 11, 17));
    // 12/30 에 본 「1/2」는 다음 해 1월 2일
    expect(visitTimeSortDay(item("a", ["x"], constraint(["1/2"])), NOW_1230)).toBe(Date.UTC(2027, 0, 2));
  });

  it("「YYYY-MM-DD」도 읽고, 여러 날짜면 가장 이른 날을 쓴다", () => {
    expect(visitTimeSortDay(item("a", ["x"], constraint(["2027-01-05"])), NOW_1230)).toBe(Date.UTC(2027, 0, 5));
    expect(visitTimeSortDay(item("a", ["x"], constraint(["12/20", "12/18", "12/19"])), NOW_1216)).toBe(Date.UTC(2026, 11, 18));
  });

  it("날짜가 없거나(조건 없음·빈 목록) 못 읽는 날짜(2/30·글자)뿐이면 null", () => {
    expect(visitTimeSortDay(item("a", ["x"], null), NOW_1216)).toBeNull();
    expect(visitTimeSortDay(item("a", ["x"], constraint([])), NOW_1216)).toBeNull();
    expect(visitTimeSortDay(item("a", ["x"], constraint(["2/30", "다음 주"])), NOW_1216)).toBeNull();
  });
});

describe("orderVisitTimeItems — 날짜순(가장 이른 날짜), 날짜 없는 요청은 뒤, 같으면 받은 순서", () => {
  it("연말·연초가 섞여도 날짜 차례대로 놓는다", () => {
    const noDate = item("n1", ["경기 양주시"], constraint([]));
    const jan2 = item("j", ["경기 안성시"], constraint(["1/2"]));
    const dec31 = item("d", ["경기 이천시"], constraint(["12/31"]));
    const iso = item("i", ["경기 화성시"], constraint(["2027-01-01"]));
    const free = item("z", ["경남 김해시"], null);
    const dec31b = item("d2", ["경남 창원시"], constraint(["12/31"]));
    const input = [noDate, jan2, dec31, iso, free, dec31b];
    const ordered = orderVisitTimeItems(input, NOW_1230).map((it) => it.id);
    expect(ordered).toEqual(["d", "d2", "i", "j", "n1", "z"]);
    // 받은 배열은 그대로 둔다
    expect(input.map((it) => it.id)).toEqual(["n1", "j", "d", "i", "z", "d2"]);
  });

  it("여러 날짜인 요청은 가장 이른 날짜로 줄을 선다", () => {
    const later = item("later", ["a"], constraint(["12/19"]));
    const multi = item("multi", ["b"], constraint(["12/20", "12/18"]));
    expect(orderVisitTimeItems([later, multi], NOW_1216).map((it) => it.id)).toEqual(["multi", "later"]);
  });
});

describe("buildCallVisitTimesView — 통화 창이 그릴 상태", () => {
  const a = item("a", ["경기 이천시"], constraint(["12/18"]));
  const b = item("b", ["경기 안성시"], constraint(["12/17"]));
  const c = item("c", ["경남 김해시"], null);

  it("답을 아직 못 받았으면 loading, 실패했으면 failed", () => {
    expect(buildCallVisitTimesView({ answer: undefined, schedule: schedule([a]), nowMs: NOW_1216 })).toEqual({ status: "loading" });
    expect(buildCallVisitTimesView({ answer: null, schedule: schedule([a]), nowMs: NOW_1216 })).toEqual({ status: "failed" });
  });

  it("맞는 요청 id 를 지금 안내 목록에서 찾아 날짜순으로 — 목록에 없는 id 는 건너뛴다", () => {
    const view = buildCallVisitTimesView({
      answer: { region: "경기 이천시", matchedItemIds: ["a", "gone", "b"] },
      schedule: schedule([a, b, c]),
      nowMs: NOW_1216,
    });
    expect(view.status).toBe("ready");
    if (view.status !== "ready") return;
    expect(view.region).toBe("경기 이천시");
    expect(view.items.map((it) => it.id)).toEqual(["b", "a"]);
  });

  it("안내 목록이 없으면(지역 연동 꺼짐) 요청은 0건 — 지역은 그대로 보인다", () => {
    expect(
      buildCallVisitTimesView({ answer: { region: "경기 이천시", matchedItemIds: ["a"] }, schedule: null, nowMs: NOW_1216 }),
    ).toEqual({ status: "ready", region: "경기 이천시", items: [] });
  });

  it("지역을 못 읽었으면 region null, 옛 ERP(지역을 안 보냄)면 region undefined 를 그대로 싣는다", () => {
    const unknown = buildCallVisitTimesView({ answer: { region: null, matchedItemIds: [] }, schedule: schedule([a]), nowMs: NOW_1216 });
    expect(unknown).toEqual({ status: "ready", region: null, items: [] });
    const legacy = buildCallVisitTimesView({ answer: { matchedItemIds: ["a"] }, schedule: schedule([a]), nowMs: NOW_1216 });
    expect(legacy.status === "ready" && legacy.region).toBeUndefined();
    expect(legacy.status === "ready" && legacy.items.map((it) => it.id)).toEqual(["a"]);
  });

  it("이전 답을 다시 묻지 못해 그대로 둔 답(stale)이면 stale 표시를 싣는다 — 아니면 키가 없다", () => {
    const stale = buildCallVisitTimesView({
      answer: { region: "경기 이천시", matchedItemIds: ["a"], stale: true },
      schedule: schedule([a]),
      nowMs: NOW_1216,
    });
    expect(stale).toEqual({ status: "ready", region: "경기 이천시", items: [a], stale: true });
    const fresh = buildCallVisitTimesView({ answer: { region: "경기 이천시", matchedItemIds: ["a"] }, schedule: schedule([a]), nowMs: NOW_1216 });
    expect(fresh).toEqual({ status: "ready", region: "경기 이천시", items: [a] });
  });

  it("업체 정보를 못 불러왔으면(주소를 모름) 답과 상관없이 주소 확인 필요 상태", () => {
    expect(
      buildCallVisitTimesView({
        answer: { region: "경기 이천시", matchedItemIds: ["a"] },
        schedule: schedule([a]),
        detailFailed: true,
        nowMs: NOW_1216,
      }),
    ).toEqual({ status: "ready", region: null, items: [] });
    expect(buildCallVisitTimesView({ answer: undefined, schedule: schedule([a]), detailFailed: true, nowMs: NOW_1216 })).toEqual({
      status: "ready",
      region: null,
      items: [],
    });
  });
});

describe("callRegionField — 업체 표의 「고객 지역」 칸", () => {
  it("상태마다 값과 색 갈래", () => {
    expect(callRegionField({ status: "loading" })).toEqual({ value: "불러오는 중…", tone: "loading" });
    expect(callRegionField({ status: "failed" })).toEqual({ value: "불러오지 못했습니다", tone: "empty" });
    expect(callRegionField({ status: "ready", region: "경기 이천시", items: [] })).toEqual({ value: "경기 이천시", tone: "value" });
    expect(callRegionField({ status: "ready", region: null, items: [] })).toEqual({ value: "주소 확인 필요", tone: "warn" });
  });

  it("옛 ERP 라 지역을 모르면(undefined) 칸을 그리지 않는다", () => {
    expect(callRegionField({ status: "ready", region: undefined, items: [] })).toBeNull();
  });
});

describe("callVisitTimesNotice — 「방문 가능 시간」 구역의 한 줄 안내(요청 카드 대신)", () => {
  const a = item("a", ["경기 이천시"], constraint(["12/18"]));

  it("요청이 있으면 null(카드를 그린다) — 지역을 못 읽었어도 맞는 요청은 보인다", () => {
    expect(callVisitTimesNotice({ status: "ready", region: "경기 이천시", items: [a] })).toBeNull();
    expect(callVisitTimesNotice({ status: "ready", region: null, items: [a] })).toBeNull();
  });

  it("요청이 없으면 지역을 읽었는지에 따라 없음 / 주소 확인 필요", () => {
    expect(callVisitTimesNotice({ status: "ready", region: "경기 이천시", items: [] })).toBe("이 지역은 정해진 방문 시간 요청이 없습니다");
    expect(callVisitTimesNotice({ status: "ready", region: undefined, items: [] })).toBe("이 지역은 정해진 방문 시간 요청이 없습니다");
    expect(callVisitTimesNotice({ status: "ready", region: null, items: [] })).toBe("주소 확인 필요");
  });

  it("불러오는 중·실패 문구", () => {
    expect(callVisitTimesNotice({ status: "loading" })).toBe("불러오는 중…");
    expect(callVisitTimesNotice({ status: "failed" })).toBe("방문 가능 시간을 불러오지 못했습니다");
  });
});

describe("callVisitTimesStaleNote — 이전 내용을 보이고 있다는 한 줄", () => {
  const a = item("a", ["경기 이천시"], constraint(["12/18"]));

  it("stale 이면 문구, 아니면 null", () => {
    expect(callVisitTimesStaleNote({ status: "ready", region: "경기 이천시", items: [a], stale: true })).toBe(
      "최신 요청을 불러오지 못했습니다 — 이전 내용입니다",
    );
    expect(callVisitTimesStaleNote({ status: "ready", region: "경기 이천시", items: [a] })).toBeNull();
    expect(callVisitTimesStaleNote({ status: "loading" })).toBeNull();
    expect(callVisitTimesStaleNote({ status: "failed" })).toBeNull();
  });
});

describe("pickVisitTimesAnswer — 받은 답을 지금 주소에 쓸 수 있는지", () => {
  const answer = { region: "경기 이천시", matchedItemIds: ["a"] };

  it("받은 답이 없거나 다른 주소의 답이면 undefined(불러오는 중) — 옛 업체 답을 보이지 않는다", () => {
    expect(pickVisitTimesAnswer(null, "경기 이천시 부발읍 1")).toBeUndefined();
    expect(pickVisitTimesAnswer({ address: "경기 안성시 공도읍 1", answer }, "경기 이천시 부발읍 1")).toBeUndefined();
  });

  it("같은 주소(앞뒤 공백 무시)면 그 답 — 실패(null)도 그대로", () => {
    expect(pickVisitTimesAnswer({ address: "경기 이천시 부발읍 1", answer }, "  경기 이천시 부발읍 1 ")).toBe(answer);
    expect(pickVisitTimesAnswer({ address: "경기 이천시 부발읍 1", answer: null }, "경기 이천시 부발읍 1")).toBeNull();
  });

  it("다시 묻지 못해 그대로 둔 답이면 stale 표시를 붙여 돌려준다", () => {
    expect(pickVisitTimesAnswer({ address: "경기 이천시 부발읍 1", answer, stale: true }, "경기 이천시 부발읍 1")).toEqual({
      ...answer,
      stale: true,
    });
  });
});
