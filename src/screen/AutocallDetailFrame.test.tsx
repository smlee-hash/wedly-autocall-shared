// 상세창 감싸개와 통화 칸 여백 규칙 — 규칙 글자가 한 글자만 틀려도 여백이 안 비워지므로 기대 글자를 그대로 적어 정확히 비교한다.
// 화면 그리기 도구가 없어 react-dom/server 의 정적 렌더로 글자를 본다.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AutocallDetailFrame, DETAIL_EDIT_ATTR, DETAIL_SPACE_ATTR, DETAIL_SPACE_CSS } from "./AutocallDetailFrame";
import { AutocallWorkspace } from "./AutocallWorkspace";

const EXPECTED_CSS =
  "html[data-autocall-panel] [data-autocall-detail-space] .flex-1.overflow-y-auto:not(:has(> .h-full)) { padding-bottom: var(--autocall-panel-space, 0px); }";

describe("AutocallDetailFrame — 상세창 감싸개", () => {
  it("editing 기본값이면 두 표시가 다 붙고 class 는 contents 다", () => {
    expect(renderToStaticMarkup(<AutocallDetailFrame>상세</AutocallDetailFrame>)).toBe(
      '<div class="contents" data-autocall-detail-space="" data-autocall-detail="">상세</div>',
    );
  });

  it("editing=false 면 여백 표시만 붙고 입력 중 표시는 없다", () => {
    expect(renderToStaticMarkup(<AutocallDetailFrame editing={false}>새 업체</AutocallDetailFrame>)).toBe(
      '<div class="contents" data-autocall-detail-space="">새 업체</div>',
    );
  });

  it("표시 이름은 앱 CSS·입력 중 판정이 쓰는 글자와 같다", () => {
    expect(DETAIL_SPACE_ATTR).toBe("data-autocall-detail-space");
    expect(DETAIL_EDIT_ATTR).toBe("data-autocall-detail");
  });
});

describe("DETAIL_SPACE_CSS — 통화 칸이 떠 있을 때 상세창 아래를 비우는 규칙", () => {
  it("규칙 글자가 기대한 것과 정확히 같다", () => {
    expect(DETAIL_SPACE_CSS).toBe(EXPECTED_CSS);
  });
});

describe("AutocallWorkspace — 상세창 여백 규칙을 <style> 로 넣는다", () => {
  it("통화 칸이 없어도 <style> 하나 안에 규칙이 들어 있다", () => {
    const html = renderToStaticMarkup(
      <AutocallWorkspace
        source={{ kind: "list", listId: "tab-1" }}
        label="시험 탭"
        selectedEntryId={null}
        hasEntry={() => false}
        onOpenEntry={() => undefined}
        onResultSaved={() => undefined}
        panelOffsetClassName=""
      />,
    );
    expect(html.split("<style").length - 1).toBe(1);
    expect(html).toContain(`<style>${EXPECTED_CSS}</style>`);
  });

  it("입력 중 판정(isEditingDetail)은 DETAIL_EDIT_ATTR 상수로 상세창을 찾는다", () => {
    const source = readFileSync(new URL("./AutocallWorkspace.tsx", import.meta.url), "utf8");
    expect(source).toContain('import { DETAIL_EDIT_ATTR, DETAIL_SPACE_CSS } from "./AutocallDetailFrame";');
    expect(source).toContain("el.closest(`[${DETAIL_EDIT_ATTR}]`)");
    expect(source).not.toContain('closest("[data-autocall-detail]")');
  });
});
