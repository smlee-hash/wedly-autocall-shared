import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KEEP_NUMBER_CLASS, keepNumbers, splitNumberRuns } from "./keep-numbers";

function runsOf(text: string): string[] {
  return splitNumberRuns(text).filter((p) => p.number).map((p) => p.text);
}

describe("keepNumbers — 오토콜 화면 숫자 덩어리 한 줄 묶기", () => {
  it("쉼표·쌍점이 든 숫자와 붙은 단위 전체를 한 덩어리로 묶는다", () => {
    expect(runsOf("통화 완료·제외 1,234건 · 다른 지역 59,540건")).toEqual(["1,234건", "59,540건"]);
    expect(runsOf("전체 61,000건 중 필터 외 1,460건 차단")).toEqual(["61,000건", "1,460건"]);
  });

  it("조각을 이어 붙이면 원래 글과 완전히 같다", () => {
    const sample = "연결 1,200 · 부재 자동 처리 3,450건 · 기계 응답 120건";
    expect(splitNumberRuns(sample).map((p) => p.text).join("")).toBe(sample);
  });

  it("구분자가 없는 숫자는 그대로 둔다", () => {
    expect(keepNumbers("통화 완료 12건")).toBe("통화 완료 12건");
  });

  it("숫자 덩어리만 keep-number span 으로 감싼다", () => {
    const html = renderToStaticMarkup(<p>{keepNumbers("다른 지역 59,540건")}</p>);
    expect(html).toBe(`<p>다른 지역 <span class="${KEEP_NUMBER_CLASS}">59,540건</span></p>`);
  });
});
