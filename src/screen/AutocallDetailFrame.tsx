// 상세창 감싸개 — 통화 칸이 떠 있을 때 상세창 아래를 비우는 규칙을 앱마다 복사하지 않고 패키지 한 곳에 둔다.
import type { ReactNode } from "react";
import { PANEL_OPEN_ATTR, PANEL_SPACE_VAR } from "./AutocallCallPanel";

/** 통화 칸이 떠 있을 때 아래를 비울 상세창을 가리키는 표시 */
export const DETAIL_SPACE_ATTR = "data-autocall-detail-space";
/** 직원이 입력하는 중인지 볼 상세창을 가리키는 표시 — AutocallWorkspace 의 isEditingDetail 이 같은 글자로 찾는다 */
export const DETAIL_EDIT_ATTR = "data-autocall-detail";

// ERP 의 옛 CSS 모듈 규칙과 같은 뜻. 속성·변수 이름을 통화 칸과 같은 상수로 만들어, 한쪽만 바뀌어 여백이 안 비워지는 일을 막는다.
export const DETAIL_SPACE_CSS = `html[${PANEL_OPEN_ATTR}] [${DETAIL_SPACE_ATTR}] .flex-1.overflow-y-auto:not(:has(> .h-full)) { padding-bottom: var(${PANEL_SPACE_VAR}, 0px); }`;

// editing=false 는 「새 업체 창」처럼 여백만 필요하고 입력 중 판정은 빼는 자리 — 입력 중 표시를 아예 붙이지 않는다.
export function AutocallDetailFrame({ children, editing = true }: { children: ReactNode; editing?: boolean }) {
  const marks = editing ? { [DETAIL_SPACE_ATTR]: "", [DETAIL_EDIT_ATTR]: "" } : { [DETAIL_SPACE_ATTR]: "" };
  return (
    <div className="contents" {...marks}>
      {children}
    </div>
  );
}
