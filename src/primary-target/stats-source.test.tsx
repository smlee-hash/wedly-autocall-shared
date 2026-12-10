// NO.924 — 콜 통계에 WEDLY 직원 통화가 섞인 응답(includesWedly)일 때만 출처 딱지·고르기 이름표를 보인다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatNameCell } from "./PrimaryCallStatsPanel";
import { mergeStaffOptions, staffOptionLabel } from "./primary-autocall-view";

describe("콜 통계 담당자 고르기 — 출처 순서·이름표", () => {
  const mixed = [
    { userId: "w2", name: "하직원", source: "wedly" as const },
    { userId: "r2", name: "나리플", source: "replo" as const },
    { userId: "w1", name: "가직원", source: "wedly" as const },
    { userId: "r1", name: "다리플", source: "replo" as const },
    { userId: "o1", name: "가옛응답" },
  ];

  it("순서 — includesWedly 응답이면 리플로(출처 없는 응답 포함) 먼저, WEDLY 뒤, 각각 이름순(ko)", () => {
    expect(mergeStaffOptions([], mixed, true).map((s) => s.userId)).toEqual(["o1", "r2", "r1", "w1", "w2"]);
    // 이미 합쳐 둔 목록에 새 목록이 들어와도 같은 순서를 지킨다(담당자 한 명을 고르면 서버가 그 사람만 돌려준다).
    const prev = mergeStaffOptions([], mixed.slice(0, 2), true);
    expect(mergeStaffOptions(prev, mixed.slice(2), true).map((s) => s.userId)).toEqual(["o1", "r2", "r1", "w1", "w2"]);
    // 리플로만 있거나 출처가 전혀 없으면 지금 순서(이름순) 그대로다.
    const reploOnly = [
      { userId: "b", name: "나다", source: "replo" as const },
      { userId: "a", name: "가나", source: "replo" as const },
    ];
    expect(mergeStaffOptions([], reploOnly, true).map((s) => s.userId)).toEqual(["a", "b"]);
    expect(
      mergeStaffOptions(
        [],
        [
          { userId: "b", name: "나다" },
          { userId: "a", name: "가나" },
        ],
        true,
      ).map((s) => s.userId),
    ).toEqual(["a", "b"]);
  });

  it("순서 — includesWedly 가 아닌 응답은 source 가 실려 와도 지금처럼 이름순(ERP 「오토콜 대상」 탭은 ERP 직원에 source=wedly 를 싣는다)", () => {
    const byName = ["o1", "w1", "r2", "r1", "w2"]; // 가옛응답·가직원·나리플·다리플·하직원
    expect(mergeStaffOptions([], mixed).map((s) => s.userId)).toEqual(byName);
    expect(mergeStaffOptions([], mixed, false).map((s) => s.userId)).toEqual(byName);
    // includesWedly 응답으로 묶어 둔 뒤 includesWedly 없는 응답이 오면 마지막 응답 기준으로 다시 이름순이 된다(이름표도 그 응답을 따른다).
    const grouped = mergeStaffOptions([], mixed, true);
    expect(mergeStaffOptions(grouped, [], false).map((s) => s.userId)).toEqual(byName);
  });

  it("이름표 — includesWedly 응답에서 WEDLY 직원만 「이름 · WEDLY」, 그 밖은 이름 그대로", () => {
    expect(staffOptionLabel({ name: "가직원", source: "wedly" }, true)).toBe("가직원 · WEDLY");
    expect(staffOptionLabel({ name: "나리플", source: "replo" }, true)).toBe("나리플");
    expect(staffOptionLabel({ name: "옛응답" }, true)).toBe("옛응답");
    // includesWedly 가 아니면(리플로 관리자·일반 계정·ERP 「오토콜 대상」 탭) 지금 화면과 똑같다.
    expect(staffOptionLabel({ name: "가직원", source: "wedly" }, false)).toBe("가직원");
    expect(staffOptionLabel({ name: "가직원", source: "wedly" }, undefined)).toBe("가직원");
  });
});

describe("콜 통계 표 담당자 칸 — 출처 딱지", () => {
  const render = (props: { name: string; source?: "replo" | "wedly"; includesWedly?: boolean }) =>
    renderToStaticMarkup(createElement(StatNameCell, props));

  it("includesWedly 응답이면 이름 뒤에 딱지 — WEDLY 줄=「WEDLY」, 리플로 줄·출처 없는 줄=「리플로」", () => {
    const wedly = render({ name: "가직원", source: "wedly", includesWedly: true });
    expect(wedly).toContain("가직원");
    expect(wedly).toContain(">WEDLY</span>");
    expect(wedly).not.toContain("리플로");
    const replo = render({ name: "나리플", source: "replo", includesWedly: true });
    expect(replo).toContain(">리플로</span>");
    expect(replo).not.toContain("WEDLY");
    expect(render({ name: "옛응답", includesWedly: true })).toContain(">리플로</span>");
  });

  it("두 딱지는 색으로 갈린다 — WEDLY=파랑 옅은 바탕, 리플로=회색 옅은 바탕(WEDLY 토큰만)", () => {
    const wedly = render({ name: "가직원", source: "wedly", includesWedly: true });
    const replo = render({ name: "나리플", source: "replo", includesWedly: true });
    expect(wedly).toContain("bg-wedly-bg-blue");
    expect(wedly).toContain("text-wedly-accent-ink");
    expect(replo).toContain("bg-wedly-bg-gray");
    expect(replo).toContain("text-wedly-t2");
  });

  it("두 딱지 모두 글자 크기는 WEDLY label 층 — 크기는 cn 밖에서 이어 뒤에 붙는 글자 색 class 에 밀려 지워지지 않는다", () => {
    for (const source of ["wedly", "replo"] as const) {
      expect(render({ name: "가직원", source, includesWedly: true })).toContain("text-wedly-label");
    }
  });

  it("includesWedly 가 false·없음이면 딱지 없이 이름만 — 지금 화면과 똑같다", () => {
    for (const includesWedly of [false, undefined]) {
      expect(render({ name: "가직원", source: "wedly", includesWedly })).toBe("가직원");
      expect(render({ name: "나리플", source: "replo", includesWedly })).toBe("나리플");
      expect(render({ name: "옛응답", includesWedly })).toBe("옛응답");
    }
  });
});
