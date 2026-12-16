// 「영업자별 시간당 통화」 표 칸 순서 바꾸기(2026-12-16 대표님 채팅 요청 「컬럼 위치를 드래그앤드롭으로 수정 · 수정하면 전체에 반영」).
// 순서 정리·옮기기·칸 글자 늘어놓기·굵은 칸·저장 통로 응답 읽기는 화면·서버·슬랙 보고가 함께 쓰는 순수 함수다.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOURLY_COL_ORDER,
  HOURLY_BY_STAFF_COLUMNS,
  HOURLY_COL_ORDER_CONFLICT_MESSAGE,
  hourlyCellsInOrder,
  hourlyColumnEmphasis,
  interpretHourlyColOrderPut,
  moveHourlyColumn,
  parseHourlyColOrderGet,
  readHourlyColOrderPutBody,
  sameHourlyColOrder,
  sanitizeHourlyColOrder,
  type HourlyColumn,
} from "./hourly-by-staff-view";

const D = [...HOURLY_BY_STAFF_COLUMNS] as HourlyColumn[];

describe("기본 순서", () => {
  it("기본 순서는 지금 칸 목록과 같다(처음 화면은 바뀌지 않는다)", () => {
    expect([...DEFAULT_HOURLY_COL_ORDER]).toEqual(D);
    expect(DEFAULT_HOURLY_COL_ORDER).toHaveLength(13);
  });
});

describe("sanitizeHourlyColOrder — 저장된 순서 정리", () => {
  it("배열이 아니면 기본 순서(새 배열)", () => {
    for (const raw of [null, undefined, "방문 접수 수", 3, {}, { colOrder: D }]) {
      const out = sanitizeHourlyColOrder(raw);
      expect(out).toEqual(D);
      expect(out).not.toBe(DEFAULT_HOURLY_COL_ORDER);
    }
  });

  it("올바른 순서는 그대로", () => {
    const reversed = [...D].reverse();
    expect(sanitizeHourlyColOrder(reversed)).toEqual(reversed);
  });

  it("모르는 이름·글자가 아닌 값·「영업자」는 버리고 중복은 처음 것만 남긴다", () => {
    const raw = ["연결률", "영업자", "없는 칸", 7, null, "연결률", ...D];
    const out = sanitizeHourlyColOrder(raw);
    expect(out).toHaveLength(13);
    expect(out[0]).toBe("연결률");
    expect(new Set(out).size).toBe(13);
    expect(out).not.toContain("영업자");
  });

  it("빠진 칸은 기본 순서에서 바로 앞 칸 뒤에 끼운다(앞 칸이 없으면 맨 앞)", () => {
    // 「첫 통화」가 빠졌다 — 기본 순서의 바로 앞 칸 「방문 접수 수」 뒤에 들어간다
    const withoutFirst = D.filter((c) => c !== "첫 통화");
    const moved = moveHourlyColumn(withoutFirst as HourlyColumn[], "방문 접수 수", "연결률");
    const out = sanitizeHourlyColOrder(moved);
    expect(out).toHaveLength(13);
    expect(out.indexOf("첫 통화")).toBe(out.indexOf("방문 접수 수") + 1);
    // 「방문 접수 수」(기본 첫 칸)가 빠졌으면 맨 앞
    const out2 = sanitizeHourlyColOrder(D.filter((c) => c !== "방문 접수 수").reverse());
    expect(out2[0]).toBe("방문 접수 수");
    expect(out2).toHaveLength(13);
  });

  it("빈 배열이면 기본 순서", () => {
    expect(sanitizeHourlyColOrder([])).toEqual(D);
  });
});

describe("moveHourlyColumn — 끌어 놓은 칸 자리로 옮기기", () => {
  it("오른쪽으로 끌면 놓은 칸 뒤로 간다(맨 끝으로도 옮길 수 있다)", () => {
    const out = moveHourlyColumn(D, "방문 접수 수", "다음 통화 대기 시간");
    expect(out[12]).toBe("방문 접수 수");
    expect(out[11]).toBe("다음 통화 대기 시간");
    expect(out).toHaveLength(13);
  });

  it("왼쪽으로 끌면 놓은 칸 앞으로 간다(맨 앞으로도 옮길 수 있다)", () => {
    const out = moveHourlyColumn(D, "연결률", "방문 접수 수");
    expect(out.slice(0, 2)).toEqual(["연결률", "방문 접수 수"]);
    expect(out).toHaveLength(13);
  });

  it("바로 옆 칸끼리는 자리를 바꾼다", () => {
    const right = moveHourlyColumn(D, "첫 통화", "마지막 통화");
    expect(right.slice(1, 3)).toEqual(["마지막 통화", "첫 통화"]);
    const left = moveHourlyColumn(D, "마지막 통화", "첫 통화");
    expect(left.slice(1, 3)).toEqual(["마지막 통화", "첫 통화"]);
  });

  it("같은 칸에 놓거나 순서에 없는 칸이면 그대로(새 배열)", () => {
    const same = moveHourlyColumn(D, "연결률", "연결률");
    expect(same).toEqual(D);
    expect(same).not.toBe(D);
    expect(moveHourlyColumn(D, "없는 칸" as HourlyColumn, "연결률")).toEqual(D);
    expect(moveHourlyColumn(D, "연결률", "없는 칸" as HourlyColumn)).toEqual(D);
  });

  it("원래 배열은 바꾸지 않는다", () => {
    const before = [...D];
    moveHourlyColumn(D, "방문 접수 수", "연결률");
    expect(D).toEqual(before);
  });
});

describe("sameHourlyColOrder", () => {
  it("같은 순서면 true, 하나라도 다르면 false", () => {
    expect(sameHourlyColOrder(D, [...D])).toBe(true);
    expect(sameHourlyColOrder(D, moveHourlyColumn(D, "첫 통화", "마지막 통화"))).toBe(false);
    expect(sameHourlyColOrder(D, D.slice(1))).toBe(false);
  });
});

describe("hourlyCellsInOrder — 칸 글자를 순서대로", () => {
  const cells = D.map((c) => `값:${c}`);

  it("기본 순서면 받은 그대로", () => {
    expect(hourlyCellsInOrder(cells, D)).toEqual(D.map((column) => ({ column, text: `값:${column}` })));
  });

  it("바꾼 순서면 칸 이름과 글자가 함께 따라간다", () => {
    const order = moveHourlyColumn(D, "연결률", "방문 접수 수");
    const out = hourlyCellsInOrder(cells, order);
    expect(out.map((x) => x.column)).toEqual(order);
    expect(out.every((x) => x.text === `값:${x.column}`)).toBe(true);
  });

  it("칸 글자가 모자라면 「-」", () => {
    const out = hourlyCellsInOrder(cells.slice(0, 2), D);
    expect(out[0].text).toBe("값:방문 접수 수");
    expect(out[12].text).toBe("-");
  });
});

describe("hourlyColumnEmphasis — 굵은 칸은 자리가 아니라 칸 이름으로", () => {
  it("방문 접수 수는 굵게·강조색, 시간당 전화 수는 굵게, 나머지는 보통", () => {
    expect(hourlyColumnEmphasis("방문 접수 수")).toEqual({ bold: true, accent: true });
    expect(hourlyColumnEmphasis("시간당 전화 수")).toEqual({ bold: true, accent: false });
    for (const c of D.filter((x) => x !== "방문 접수 수" && x !== "시간당 전화 수")) {
      expect(hourlyColumnEmphasis(c)).toEqual({ bold: false, accent: false });
    }
  });
});

describe("parseHourlyColOrderGet — 읽기 응답", () => {
  it("성공 응답은 정리한 순서·세대·바꿀 수 있는지", () => {
    const order = moveHourlyColumn(D, "연결률", "방문 접수 수");
    expect(parseHourlyColOrderGet({ success: true, data: { colOrder: order, version: 4, canEdit: true } })).toEqual({
      colOrder: order,
      version: 4,
      canEdit: true,
    });
  });

  it("저장된 순서가 없으면(null) 기본 순서·세대 0", () => {
    expect(parseHourlyColOrderGet({ success: true, data: { colOrder: null, version: 0, canEdit: false } })).toEqual({
      colOrder: D,
      version: 0,
      canEdit: false,
    });
  });

  it("canEdit 은 정확히 true 일 때만 true, 세대가 이상하면 0", () => {
    expect(parseHourlyColOrderGet({ success: true, data: { colOrder: D, version: -1, canEdit: "true" } })).toEqual({
      colOrder: D,
      version: 0,
      canEdit: false,
    });
    expect(parseHourlyColOrderGet({ success: true, data: { colOrder: D, version: 1.5 } })?.version).toBe(0);
  });

  it("실패 응답·모양이 틀린 응답은 null", () => {
    expect(parseHourlyColOrderGet({ success: false, error: { code: "FORBIDDEN", message: "x" } })).toBeNull();
    expect(parseHourlyColOrderGet(null)).toBeNull();
    expect(parseHourlyColOrderGet({ success: true })).toBeNull();
    expect(parseHourlyColOrderGet("x")).toBeNull();
  });
});

describe("readHourlyColOrderPutBody — 저장 요청 몸통(서버가 쓴다)", () => {
  it("순서 배열과 0 이상 정수 세대를 받는다 — 순서는 정리해서 돌려준다", () => {
    const order = moveHourlyColumn(D, "연결률", "방문 접수 수");
    expect(readHourlyColOrderPutBody({ colOrder: order, baseVersion: 0 })).toEqual({ ok: true, colOrder: order, baseVersion: 0 });
    // 모르는 칸은 빼고, 빠진 칸은 기본 순서의 바로 앞 칸 뒤(앞 칸이 없으면 맨 앞)에 채운다 — sanitize 와 같은 결과
    const raw = ["연결률", "방문 접수 수", "없는 칸"];
    const r = readHourlyColOrderPutBody({ colOrder: raw, baseVersion: 3 });
    expect(r).toEqual({ ok: true, colOrder: sanitizeHourlyColOrder(raw), baseVersion: 3 });
    expect(r.ok && r.colOrder[0]).toBe("연결률");
    expect(r.ok && r.colOrder).toHaveLength(13);
    expect(r.ok && r.colOrder).not.toContain("없는 칸");
  });

  it("순서가 배열이 아니거나 너무 길면 거절", () => {
    for (const body of [null, "x", {}, { colOrder: "연결률", baseVersion: 0 }, { colOrder: new Array(51).fill("연결률"), baseVersion: 0 }]) {
      const r = readHourlyColOrderPutBody(body);
      expect(r.ok).toBe(false);
      expect(!r.ok && r.message).toBe("칸 순서 형식이 올바르지 않습니다.");
    }
  });

  it("세대 값이 0 이상 정수가 아니면 거절", () => {
    for (const baseVersion of [undefined, -1, 1.5, "1", null]) {
      const r = readHourlyColOrderPutBody({ colOrder: D, baseVersion });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.message).toBe("칸 순서 세대 값이 올바르지 않습니다.");
    }
  });
});

describe("interpretHourlyColOrderPut — 저장 응답 읽기", () => {
  const order = moveHourlyColumn(D, "연결률", "방문 접수 수");

  it("성공이면 서버가 정리한 순서와 새 세대", () => {
    expect(interpretHourlyColOrderPut(200, { success: true, data: { colOrder: order, version: 2 } })).toEqual({
      action: "ok",
      colOrder: order,
      version: 2,
    });
  });

  it("409 충돌이면 최신 순서·세대와 안내 글", () => {
    expect(
      interpretHourlyColOrderPut(409, {
        success: false,
        error: { code: "CONFLICT", message: HOURLY_COL_ORDER_CONFLICT_MESSAGE },
        data: { colOrder: order, version: 7 },
      }),
    ).toEqual({ action: "conflict", colOrder: order, version: 7, message: HOURLY_COL_ORDER_CONFLICT_MESSAGE });
  });

  it("409 인데 최신 값이 깨져 있으면 오류로 본다(그 값으로 다시 저장해 계속 충돌하지 않게)", () => {
    const r = interpretHourlyColOrderPut(409, { success: false, data: { colOrder: order, version: -2 } });
    expect(r.action).toBe("error");
    const r2 = interpretHourlyColOrderPut(409, { success: false, data: { version: 3 } });
    expect(r2.action).toBe("error");
  });

  it("403 은 서버 글 그대로 + 바꿀 권한 없음 표시", () => {
    expect(interpretHourlyColOrderPut(403, { success: false, error: { code: "FORBIDDEN", message: "이 메뉴의 설정을 바꿀 권한이 없습니다." } })).toEqual({
      action: "error",
      message: "이 메뉴의 설정을 바꿀 권한이 없습니다.",
      forbidden: true,
    });
  });

  it("그 밖의 실패·빈 응답은 기본 안내 글", () => {
    expect(interpretHourlyColOrderPut(500, null)).toEqual({ action: "error", message: "칸 순서를 저장하지 못했습니다.", forbidden: false });
    expect(interpretHourlyColOrderPut(500, { success: false, error: { code: "INTERNAL", message: "서버 글" } })).toEqual({
      action: "error",
      message: "서버 글",
      forbidden: false,
    });
  });

  it("충돌 안내 글", () => {
    expect(HOURLY_COL_ORDER_CONFLICT_MESSAGE).toBe("다른 사람이 먼저 칸 순서를 바꿨습니다. 최신 순서를 불러왔습니다.");
  });
});
