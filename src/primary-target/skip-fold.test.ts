// 「빠지는 번호 N개」 접기 — 공용 막대(AutocallBar)와 같은 줄·같은 차례·같은 글. 줄은 공용 skipRows 가 만든다.
import { describe, expect, it } from "vitest";
import { EXCLUSION_DISPLAY_ORDER, EXCLUSION_LABELS } from "../rules";
import { NO_SKIP_TEXT, buildSkipFold, skipButtonLabel, skipRowClass } from "./skip-fold";

describe("buildSkipFold", () => {
  it("오토콜이 도는 동안은 접기 자체가 없다(공용 막대와 같음)", () => {
    expect(buildSkipFold({ refused: 3 }, true)).toBeNull();
  });

  it("목록이 아직 안 왔거나 건너뜀 칸이 없으면 접기가 없다", () => {
    expect(buildSkipFold(undefined, false)).toBeNull();
  });

  it("걸린 번호가 있는 까닭만, 공용 화면 차례대로 늘어놓는다", () => {
    const fold = buildSkipFold({ duplicate: 2, "round-called": 40, refused: 5, status: 0 }, false);
    expect(fold?.rows.map((r) => r.key)).toEqual(["round-called", "refused", "duplicate"]);
    expect(fold?.rows.map((r) => r.label)).toEqual([
      EXCLUSION_LABELS["round-called"],
      EXCLUSION_LABELS.refused,
      EXCLUSION_LABELS.duplicate,
    ]);
    expect(fold?.rows.map((r) => r.count)).toEqual([40, 5, 2]);
    expect(fold?.total).toBe(47);
  });

  it("공용 까닭 열한 가지가 모두 줄이 된다 — ERP 가 보내는 키와 공용 키가 같다", () => {
    const skipped: Record<string, number> = {};
    for (const reason of EXCLUSION_DISPLAY_ORDER) skipped[reason] = 1;
    // ERP 가 센 까닭 가운데 화면에 늘어놓지 않는 것(recent-call 등)이 섞여 와도 줄이 되지 않는다
    skipped["recent-call"] = 9;
    const fold = buildSkipFold(skipped, false);
    expect(fold?.rows.map((r) => r.key)).toEqual([...EXCLUSION_DISPLAY_ORDER]);
    expect(fold?.total).toBe(EXCLUSION_DISPLAY_ORDER.length);
  });

  it("「관심 없음」으로 빠진 번호도 「수신거부」 바로 아래 줄로 보인다(NO.1068)", () => {
    const fold = buildSkipFold({ duplicate: 1, "not-interested": 7, refused: 3 }, false);
    expect(fold?.rows.map((r) => r.key)).toEqual(["refused", "not-interested", "duplicate"]);
    expect(fold?.total).toBe(11);
  });

  it("모두 0개면 줄은 비고 합계 0 — 접기 단추는 남고 안에는 안내 글이 선다", () => {
    const fold = buildSkipFold({ refused: 0, duplicate: 0 }, false);
    expect(fold).toEqual({ rows: [], total: 0 });
    expect(NO_SKIP_TEXT).toBe("빠지는 번호가 없습니다");
  });

  it("숫자가 아닌 값은 0 으로 본다", () => {
    const fold = buildSkipFold({ refused: Number.NaN, duplicate: "3" as unknown as number }, false);
    expect(fold?.total).toBe(0);
  });
});

describe("skipButtonLabel · skipRowClass", () => {
  it("단추 글은 「빠지는 번호 N개」 — 천 단위 쉼표", () => {
    expect(skipButtonLabel(0)).toBe("빠지는 번호 0개");
    expect(skipButtonLabel(1234)).toBe("빠지는 번호 1,234개");
  });

  it("이번 바퀴에 이미 건 번호 줄만 진한 남색", () => {
    expect(skipRowClass("round-called")).toContain("text-wedly-navy");
    expect(skipRowClass("refused")).toContain("text-wedly-t2");
    expect(skipRowClass("refused")).not.toContain("text-wedly-navy");
  });
});
