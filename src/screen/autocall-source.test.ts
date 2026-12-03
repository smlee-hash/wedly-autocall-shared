// 오토콜이 걸 목록의 출처 — 목록 모드는 ERP 원본 use-autocall.ts 가 만들던 요청·열쇠와 글자까지 같고, 줄 모드는 POST 로 줄 id 를 보낸다.
import { describe, expect, it } from "vitest";
import { previewKeyOf, previewRequestOf, roundBodyOf, roundViewKeyOf, sourceListOk, startBodyOf, type AutocallSource } from "./autocall-source";

const list = (listId: string): AutocallSource => ({ kind: "list", listId });
const entries = (entryIds: readonly string[], label = "경정청구"): AutocallSource => ({ kind: "entries", entryIds, label });
const entriesIn = (entryIds: readonly string[], listName: string, label = "경정청구"): AutocallSource => ({ kind: "entries", entryIds, label, list: listName });

describe("미리 세기 요청 — 목록 모드는 ERP 지금 요청과 같다", () => {
  it("주소는 /api/autocall/preview?listId=… 이고 init 은 빈 객체(GET)", () => {
    expect(previewRequestOf(list("recall"))).toEqual({ url: "/api/autocall/preview?listId=recall", init: {} });
  });

  it("목록 id 는 URLSearchParams 로 만든 글자 그대로 — ERP 원본이 만들던 값", () => {
    for (const listId of ["recall", "재통화", "a b&c=d", "탭/1?x#y", ""]) {
      const params = new URLSearchParams({ listId });
      expect(previewRequestOf(list(listId))).toEqual({ url: `/api/autocall/preview?${params.toString()}`, init: {} });
    }
    expect(previewRequestOf(list("a b&c=d"))?.url).toBe("/api/autocall/preview?listId=a+b%26c%3Dd");
  });
});

describe("미리 세기 요청 — 줄 모드는 POST {entryIds, label}", () => {
  it("주소에는 줄 id 를 싣지 않고 본문에 JSON 으로 보낸다", () => {
    expect(previewRequestOf(entries(["e1", "e2"]))).toEqual({
      url: "/api/autocall/preview",
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryIds: ["e1", "e2"], label: "경정청구" }),
      },
    });
    expect(previewRequestOf(entries(["e1"]))?.init.body).toBe('{"entryIds":["e1"],"label":"경정청구"}');
  });

  it("본문에 목록 이름(label)도 싣는다 — 서버가 이번 바퀴 열쇠를 셀 수 있게(시작 본문과 같은 이름)", () => {
    expect(previewRequestOf(entries(["e1"], "재통화 목록"))?.init.body).toBe('{"entryIds":["e1"],"label":"재통화 목록"}');
    const body = JSON.parse(String(previewRequestOf(entries(["e1", "e2"], "신규"))?.init.body));
    expect(body).toEqual(startBodyOf(entries(["e1", "e2"], "신규")));
  });

  it("목록 모드는 label 을 따로 싣지 않는다 — GET ?listId= 그대로", () => {
    expect(previewRequestOf(list("recall"))?.init).toEqual({});
  });

  it("줄이 비었으면 null — 요청하지 않는다", () => {
    expect(previewRequestOf(entries([]))).toBeNull();
  });
});

describe("시작 본문", () => {
  it("목록 모드는 { listId } — ERP 원본이 보내던 본문과 같은 글자", () => {
    expect(startBodyOf(list("recall"))).toEqual({ listId: "recall" });
    expect(JSON.stringify(startBodyOf(list("recall")))).toBe(JSON.stringify({ listId: "recall" }));
  });

  it("줄 모드는 { entryIds, label }", () => {
    expect(startBodyOf(entries(["e1", "e2"], "경정청구"))).toEqual({ entryIds: ["e1", "e2"], label: "경정청구" });
    expect(JSON.stringify(startBodyOf(entries(["e1"], "경정청구")))).toBe('{"entryIds":["e1"],"label":"경정청구"}');
  });
});

describe("다시 걸기(이번 바퀴 처음부터) 요청 본문", () => {
  it("목록 모드는 { listId } 만", () => {
    expect(roundBodyOf(list("recall"))).toEqual({ listId: "recall" });
    expect(JSON.stringify(roundBodyOf(list("recall")))).toBe('{"listId":"recall"}');
  });

  it("줄 모드는 { label } 만 — 줄 id(entryIds)는 싣지 않는다", () => {
    expect(roundBodyOf(entries(["e1", "e2"], "경정청구"))).toEqual({ label: "경정청구" });
    expect(JSON.stringify(roundBodyOf(entries(["e1", "e2"], "경정청구")))).toBe('{"label":"경정청구"}');
    expect(Object.keys(roundBodyOf(entries(["e1"], "x")))).toEqual(["label"]);
  });
});

describe("미리 세기 열쇠", () => {
  it("목록 모드는 `${listId}\\n${filtersKey}\\n${targetKey}` — ERP 원본 열쇠와 같은 글자", () => {
    const filtersKey = JSON.stringify([{ field: "businessAddress", operator: "contains", value: "경기도" }]);
    const targetKey = JSON.stringify([]);
    expect(previewKeyOf(list("recall"), filtersKey, targetKey)).toBe(`recall\n${filtersKey}\n${targetKey}`);
    expect(previewKeyOf(list("recall"), "[]", "[]")).toBe("recall\n[]\n[]");
  });

  it("줄 모드는 entries + 줄 id 를 줄바꿈으로 이은 글자 + 목록 이름 줄 + 필터 열쇠 + 대상 열쇠", () => {
    expect(previewKeyOf(entries(["e1", "e2", "e3"]), "[]", "[]")).toBe("entries\ne1\ne2\ne3\n경정청구\n[]\n[]");
    expect(previewKeyOf(entries(["e1"], "재통화"), "[]", "[]")).toBe("entries\ne1\n재통화\n[]\n[]");
  });

  it("같은 줄 목록이면 같은 열쇠, 다른 줄이면 다른 열쇠 — 줄 순서·개수가 달라도 달라진다", () => {
    const a = previewKeyOf(entries(["e1", "e2"]), "[]", "[]");
    expect(previewKeyOf(entries(["e1", "e2"]), "[]", "[]")).toBe(a);
    expect(previewKeyOf(entries(["e1", "e3"]), "[]", "[]")).not.toBe(a);
    expect(previewKeyOf(entries(["e2", "e1"]), "[]", "[]")).not.toBe(a);
    expect(previewKeyOf(entries(["e1"]), "[]", "[]")).not.toBe(a);
  });

  it("같은 줄이어도 필터·대상 조건이 바뀌면 열쇠가 바뀌고, 목록 이름(label)이 바뀌어도 바뀐다 — 이름이 바뀌면 다시 센다", () => {
    const base = previewKeyOf(entries(["e1"]), "[]", "[]");
    expect(previewKeyOf(entries(["e1"]), '[{"a":1}]', "[]")).not.toBe(base);
    expect(previewKeyOf(entries(["e1"]), "[]", '[{"a":1}]')).not.toBe(base);
    expect(previewKeyOf(entries(["e1"], "다른 이름"), "[]", "[]")).not.toBe(base);
    expect(previewKeyOf(entries(["e1"], "경정청구"), "[]", "[]")).toBe(base);
  });

  it("목록 모드 열쇠는 label 과 상관없이 ERP 원본 글자 그대로", () => {
    expect(previewKeyOf(list("recall"), "[]", "[]")).toBe("recall\n[]\n[]");
  });

  it("목록 모드와 줄 모드 열쇠는 섞이지 않는다", () => {
    expect(previewKeyOf(list("entries"), "[]", "[]")).not.toBe(previewKeyOf(entries([]), "[]", "[]"));
  });
});

describe("줄 모드 list(0.7.0) — 미리 세기 본문", () => {
  it("list 가 있으면 본문이 { entryIds, list }", () => {
    expect(previewRequestOf(entriesIn(["e1", "e2"], "autocall-db"))).toEqual({
      url: "/api/autocall/preview",
      init: { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entryIds: ["e1", "e2"], list: "autocall-db" }) },
    });
    expect(previewRequestOf(entriesIn(["e1"], "autocall-db"))?.init.body).toBe('{"entryIds":["e1"],"list":"autocall-db"}');
  });

  it("list 가 없으면 { entryIds, label } — list 칸 자체가 없다(0.8.0 바퀴 열쇠에 label 을 쓴다)", () => {
    expect(previewRequestOf(entries(["e1"]))?.init.body).toBe('{"entryIds":["e1"],"label":"경정청구"}');
    expect(previewRequestOf({ kind: "entries", entryIds: ["e1"], label: "x", list: undefined })?.init.body).toBe('{"entryIds":["e1"],"label":"x"}');
  });

  it("줄이 비었으면 list 가 있어도 null — 요청하지 않는다", () => {
    expect(previewRequestOf(entriesIn([], "autocall-db"))).toBeNull();
  });
});

describe("줄 모드 list(0.7.0) — 시작 본문", () => {
  it("list 가 있으면 { entryIds, label, list }", () => {
    expect(startBodyOf(entriesIn(["e1", "e2"], "autocall-db", "경정청구"))).toEqual({ entryIds: ["e1", "e2"], label: "경정청구", list: "autocall-db" });
    expect(JSON.stringify(startBodyOf(entriesIn(["e1"], "autocall-db", "경정청구")))).toBe('{"entryIds":["e1"],"label":"경정청구","list":"autocall-db"}');
  });

  it("list 가 없으면 지금 그대로 { entryIds, label } — list 칸 자체가 없다", () => {
    expect(JSON.stringify(startBodyOf(entries(["e1"], "경정청구")))).toBe('{"entryIds":["e1"],"label":"경정청구"}');
    expect("list" in (startBodyOf({ kind: "entries", entryIds: ["e1"], label: "x", list: undefined }) as object)).toBe(false);
  });
});

describe("줄 모드 list(0.7.0) — 미리 세기 열쇠", () => {
  it("list 가 없으면 열쇠에 목록 이름(label)이 들고(0.8.0), list: undefined 는 list 를 안 준 것과 같다", () => {
    expect(previewKeyOf(entries(["e1", "e2", "e3"]), "[]", "[]")).toBe("entries\ne1\ne2\ne3\n경정청구\n[]\n[]");
    expect(previewKeyOf({ kind: "entries", entryIds: ["e1"], label: "경정청구", list: undefined }, "[]", "[]")).toBe(previewKeyOf(entries(["e1"]), "[]", "[]"));
    expect(previewKeyOf(entries(["e1"], "다른 이름"), "[]", "[]")).not.toBe(previewKeyOf(entries(["e1"]), "[]", "[]"));
  });

  it("list 가 있으면 열쇠에 들고, 다른 list 면 다른 열쇠 — 같은 줄·조건이어도 옛 목록 답을 쓰지 않는다", () => {
    const base = previewKeyOf(entries(["e1"]), "[]", "[]");
    const a = previewKeyOf(entriesIn(["e1"], "autocall-db"), "[]", "[]");
    expect(a).not.toBe(base);
    expect(previewKeyOf(entriesIn(["e1"], "autocall-db"), "[]", "[]")).toBe(a);
    expect(previewKeyOf(entriesIn(["e1"], "other"), "[]", "[]")).not.toBe(a);
  });

  it("list 가 있는 열쇠도 목록 이름(label)은 열쇠에 들지 않는다", () => {
    expect(previewKeyOf(entriesIn(["e1"], "autocall-db", "다른 이름"), "[]", "[]")).toBe(previewKeyOf(entriesIn(["e1"], "autocall-db"), "[]", "[]"));
  });
});

describe("줄 모드 list(0.7.0) — 서버 목록과 상관없이 참", () => {
  it("list 가 있어도 줄 모드는 서버 목록과 상관없이 참", () => {
    expect(sourceListOk(entriesIn(["e1"], "autocall-db"), [])).toBe(true);
  });
});

describe("목록이 서버에 있는지", () => {
  const lists = [
    { id: "recall", label: "재통화" },
    { id: "new", label: "신규" },
  ];

  it("목록 모드는 서버 목록에 그 id 가 있으면 참 — ERP tabOk 그대로", () => {
    expect(sourceListOk(list("recall"), lists)).toBe(true);
    expect(sourceListOk(list("gone"), lists)).toBe(false);
    expect(sourceListOk(list("recall"), [])).toBe(false);
  });

  it("줄 모드는 서버 목록과 상관없이 참", () => {
    expect(sourceListOk(entries(["e1"]), [])).toBe(true);
    expect(sourceListOk(entries([]), lists)).toBe(true);
  });
});

describe("0.8.1 바퀴 열쇠(roundViewKeyOf) — 알림 창을 어느 목록·필터에서 보았는지", () => {
  it("목록 모드는 미리 세기 열쇠와 같다(목록 id·필터·대상 조건)", () => {
    expect(roundViewKeyOf(list("recall"), '[{"a":1}]', "[]")).toBe(previewKeyOf(list("recall"), '[{"a":1}]', "[]"));
  });

  it("list 가 없는 줄 모드는 줄 id 가 들지 않는다 — 도는 중 줄이 들어오거나 빠져도 같은 바퀴", () => {
    const a = roundViewKeyOf(entries(["e1", "e2", "e3"]), "[]", "[]");
    expect(roundViewKeyOf(entries(["e1", "e2"]), "[]", "[]")).toBe(a);
    expect(roundViewKeyOf(entries(["e3", "e9", "e1"]), "[]", "[]")).toBe(a);
    expect(roundViewKeyOf(entries([]), "[]", "[]")).toBe(a);
    expect(a).not.toContain("e1");
  });

  it("list 가 없는 줄 모드도 목록 이름·내 필터·대상 조건이 다르면 다른 바퀴", () => {
    const a = roundViewKeyOf(entries(["e1"]), "[]", "[]");
    expect(roundViewKeyOf(entries(["e1"], "다른 이름"), "[]", "[]")).not.toBe(a);
    expect(roundViewKeyOf(entries(["e1"]), '[{"a":1}]', "[]")).not.toBe(a);
    expect(roundViewKeyOf(entries(["e1"]), "[]", '[{"a":1}]')).not.toBe(a);
  });

  it("줄 모드 열쇠는 목록 모드 열쇠와 겹치지 않는다", () => {
    expect(roundViewKeyOf(entries(["e1"], "x"), "[]", "[]")).not.toBe(roundViewKeyOf(list("entries"), "[]", "[]"));
  });

  it("list 가 있는 줄 모드(받은 차례 그대로 — 바퀴 없음)는 미리 세기 열쇠와 같다", () => {
    expect(roundViewKeyOf(entriesIn(["e1"], "autocall-db"), "[]", "[]")).toBe(previewKeyOf(entriesIn(["e1"], "autocall-db"), "[]", "[]"));
  });
});
