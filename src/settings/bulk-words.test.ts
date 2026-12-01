// NO.813 「낱말 여러 개 넣기」 — 쉼표로 적은 낱말마다 「고른 칸 · 포함하지 않음 · 낱말」 줄을 만드는지 본다.
import { describe, expect, it } from "vitest";
import type { FilterItem } from "@wedly/ui-shared";
import { addExcludeWords, bulkResultText, defaultWordField, splitWords, wordFields } from "./bulk-words";

const WORDS = "어린이집, 유치원, 교회, 주간보호, 요양, 복지, 부동산, 공인중개";
const suwon: FilterItem = { id: "a1", field: "businessAddress", operator: "contains", value: "수원시" };
const strip = (items: FilterItem[]) => items.map(({ field, operator, value }) => ({ field, operator, value }));

describe("splitWords — 쉼표·줄바꿈으로 나누기", () => {
  it("쉼표(, ， 、)와 줄바꿈으로 나누고 앞뒤 빈칸을 지운다", () => {
    expect(splitWords(" 어린이집,유치원 ，교회、주간보호\n요양 ")).toEqual(["어린이집", "유치원", "교회", "주간보호", "요양"]);
  });
  it("빈 낱말은 버리고 같은 낱말은 한 번만", () => {
    expect(splitWords("어린이집,, ,어린이집, 교회,")).toEqual(["어린이집", "교회"]);
    expect(splitWords("   ")).toEqual([]);
  });
});

describe("addExcludeWords — 낱말마다 포함하지 않음 줄", () => {
  it("요청하신 8개 낱말이 기존 조건 뒤에 상호명 · 포함하지 않음 줄 8개로 붙는다", () => {
    const r = addExcludeWords([suwon], "02상호명", WORDS);
    expect(r).toMatchObject({ added: 8, duplicate: 0, overflow: 0, tooLong: 0, left: [] });
    expect(r.items[0]).toBe(suwon);
    expect(strip(r.items.slice(1))).toEqual(
      ["어린이집", "유치원", "교회", "주간보호", "요양", "복지", "부동산", "공인중개"].map((value) => ({ field: "02상호명", operator: "not_contains", value })),
    );
    expect(new Set(r.items.map((it) => it.id)).size).toBe(9);
  });

  it("같은 칸에 같은 낱말 조건이 이미 있으면 건너뛴다 — 다른 칸·다른 조건이면 넣는다", () => {
    const has: FilterItem[] = [
      { id: "b1", field: "02상호명", operator: "not_contains", value: " 교회 " },
      { id: "b2", field: "mainBusiness", operator: "not_contains", value: "요양" },
      { id: "b3", field: "02상호명", operator: "contains", value: "복지" },
    ];
    const r = addExcludeWords(has, "02상호명", "교회, 요양, 복지");
    expect(r).toMatchObject({ added: 2, duplicate: 1 });
    expect(strip(r.items.slice(3))).toEqual([
      { field: "02상호명", operator: "not_contains", value: "요양" },
      { field: "02상호명", operator: "not_contains", value: "복지" },
    ]);
  });

  it("조건은 20줄까지 — 넘는 낱말은 넣지 않고 그 수를 세며, 넣지 못한 낱말을 돌려준다", () => {
    const many = Array.from({ length: 15 }, (_, i): FilterItem => ({ id: `m${i}`, field: "businessAddress", operator: "not_contains", value: `x${i}` }));
    const r = addExcludeWords(many, "02상호명", WORDS);
    expect(r).toMatchObject({ added: 5, overflow: 3, left: ["복지", "부동산", "공인중개"] });
    expect(r.items).toHaveLength(20);
  });

  it("200자가 넘는 낱말은 넣지 않는다(서버가 받지 않는다) — 넣지 못한 낱말로 돌려준다", () => {
    const long = "가".repeat(201);
    const r = addExcludeWords([], "02상호명", `어린이집, ${long}`);
    expect(r).toMatchObject({ added: 1, tooLong: 1, left: [long] });
  });

  it("받은 목록을 고치지 않는다", () => {
    const input = [suwon];
    addExcludeWords(input, "02상호명", WORDS);
    expect(input).toEqual([suwon]);
  });
});

describe("bulkResultText — 넣은 뒤 한 줄 안내", () => {
  it("넣은 수와 저장 안내", () => {
    expect(bulkResultText({ added: 8, duplicate: 0, overflow: 0, tooLong: 0 })).toBe("낱말 8개를 넣었습니다. 저장을 눌러야 적용됩니다.");
  });
  it("건너뛴 것·못 넣은 것을 함께 알린다", () => {
    expect(bulkResultText({ added: 5, duplicate: 1, overflow: 2, tooLong: 1 })).toBe(
      "낱말 5개를 넣었습니다. 이미 있는 1개는 건너뛰었습니다. 조건은 20줄까지라 2개는 넣지 못했습니다. 200자가 넘는 1개는 넣지 못했습니다. 저장을 눌러야 적용됩니다.",
    );
  });
  it("하나도 못 넣었으면 저장 안내 없이", () => {
    expect(bulkResultText({ added: 0, duplicate: 2, overflow: 0, tooLong: 0 })).toBe("넣은 낱말이 없습니다. 이미 있는 2개는 건너뛰었습니다.");
  });
});

describe("wordFields — 낱말을 넣을 수 있는 칸", () => {
  const fields = [
    { key: "progressStatus", label: "진행상태", type: "select" },
    { key: "businessAddress", label: "사업장 주소", type: "text" },
    { key: "02상호명", label: "상호명", type: "title" },
    { key: "registeredAt", label: "등록일", type: "date" },
    { key: "mainBusiness", label: "주업종", type: "text" },
  ];
  it("글자 칸(상호명·글)만 — 선택·날짜 칸은 뺀다", () => {
    expect(wordFields(fields).map((f) => f.key)).toEqual(["businessAddress", "02상호명", "mainBusiness"]);
  });
  it("처음 고른 칸은 상호명 — 없으면 첫 칸, 칸이 없으면 빈 글자", () => {
    expect(defaultWordField(wordFields(fields))).toBe("02상호명");
    expect(defaultWordField(wordFields(fields.filter((f) => f.type !== "title")))).toBe("businessAddress");
    expect(defaultWordField([])).toBe("");
  });
});
