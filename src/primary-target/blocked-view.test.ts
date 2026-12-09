import { describe, expect, it } from "vitest";
import { blockedCountBadge, blockedReasonText, buildBlockedRowsQuery } from "./blocked-view";

describe("수신거부·없는 번호 탭 도우미", () => {
  it("목록 요청은 늘 view=blocked 로 묻고 검색어가 있을 때만 q 를 붙인다", () => {
    expect(buildBlockedRowsQuery(1, "", 50)).toBe("view=blocked&page=1&size=50");
    expect(buildBlockedRowsQuery(3, "가나&다", 50)).toBe(
      "view=blocked&page=3&size=50&q=%EA%B0%80%EB%82%98%26%EB%8B%A4",
    );
  });

  it("까닭 이름표는 ERP 가 준 글을 먼저 쓰고, 없으면 결번·수신거부로 정한다", () => {
    expect(blockedReasonText({ skipReason: "refused", skipReasonLabel: "수신거부" })).toBe("수신거부");
    expect(blockedReasonText({ skipReason: "dead-number", skipReasonLabel: "" })).toBe("결번");
    expect(blockedReasonText({ skipReason: "refused", skipReasonLabel: "" })).toBe("수신거부");
    expect(blockedReasonText({ skipReason: null, skipReasonLabel: "" })).toBe("수신거부");
  });

  it("탭 숫자는 칸이 없는 옛 ERP·이상한 값이면 비우고, 있으면 천 단위 쉼표로 보인다", () => {
    expect(blockedCountBadge(undefined)).toBe("");
    expect(blockedCountBadge(-1)).toBe("");
    expect(blockedCountBadge(Number.NaN)).toBe("");
    expect(blockedCountBadge(0)).toBe("0");
    expect(blockedCountBadge(1234)).toBe("1,234");
  });
});
