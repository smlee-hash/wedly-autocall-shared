// NO.965 「성과」 탭 시험 도우미 — 화면 부품 시험들이 함께 쓰는 줄 만들기·그리기·누르기.
// 시험 파일은 맨 위에 `// @vitest-environment jsdom` 을 둬야 한다(이 파일은 DOM 이 있다고 보고 쓴다).
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import type { VisitContractKind, VisitPerformanceRow } from "./types";
import type { AutocallSelectProps } from "../settings/types";
import type { LookupRateBase, PerfStats, WeekPoint } from "./performance-view";

/** 시험 줄 한 개 — 이름·날짜 등 필요한 것만 덮어쓴다 */
export function rowOf(
  id: string,
  over: Partial<Omit<VisitPerformanceRow, "id" | "contract">> & { contract?: VisitContractKind | null } = {},
): VisitPerformanceRow {
  return {
    id,
    companyName: `업체 ${id}`,
    businessAddress: `서울시 ${id}동`,
    visitDay: "2026-12-10",
    rep: "장윤출",
    lookupDone: false,
    contract: null,
    visitLinked: true,
    ...over,
  };
}

export function statsOf(over: Partial<PerfStats> = {}): PerfStats {
  return { visit: 0, lookup: 0, contract: 0, fund: 0, cert: 0, ...over };
}

/** 시험 칸 하나 — 조회율 바탕(rateBase)은 따로 주지 않으면 그 칸 방문접수·조회를 그대로 쓴다(뺀 접수 0건) */
export function weekOf(
  start: string,
  over: Partial<PerfStats> = {},
  flags: { current?: boolean; rateBase?: Partial<LookupRateBase> } = {},
): WeekPoint {
  const stats = statsOf(over);
  return { start, stats, current: flags.current ?? false, rateBase: { visit: stats.visit, lookup: stats.lookup, excluded: 0, ...flags.rateBase } };
}

export interface Mounted {
  container: HTMLDivElement;
  root: Root;
  render: (node: React.ReactElement) => void;
  unmount: () => void;
}

/** 새 상자에 그린다. 시험이 끝나면 unmount 를 불러 치운다 */
export function mount(node: React.ReactElement): Mounted {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (next: React.ReactElement) => {
    React.act(() => root.render(next));
  };
  render(node);
  return {
    container,
    root,
    render,
    unmount: () => {
      React.act(() => root.unmount());
      container.remove();
    },
  };
}

/** 비동기 일(받아오기·다시 그리기)이 끝날 때까지 몇 번 기다린다 */
export async function settle(times = 4): Promise<void> {
  for (let i = 0; i < times; i++) {
    await React.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

export function click(el: Element | null): void {
  if (!el) throw new Error("누를 요소를 찾지 못했습니다");
  React.act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

/** 손가락·마우스 포인터 움직임 한 번(pointerdown·pointermove·pointerup·pointercancel) */
export function pointer(el: Element | null, type: string, at: { x: number; y: number }, pointerType = "touch"): void {
  if (!el) throw new Error("포인터를 댈 요소를 찾지 못했습니다");
  React.act(() => {
    // 시험 환경(jsdom)에 PointerEvent 생성자가 없어 같은 이름의 마우스 이벤트에 포인터 값 둘을 얹는다 — React 는 이 값만 읽는다
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y });
    el.dispatchEvent(Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: pointerType } }));
  });
}

/** 마우스를 올린다(React 는 mouseover 로 onMouseEnter 를 만든다) */
export function hover(el: Element | null): void {
  if (!el) throw new Error("마우스를 올릴 요소를 찾지 못했습니다");
  React.act(() => {
    el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, cancelable: true }));
  });
}

/** 마우스를 뗀다(밖으로 나가는 mouseout) */
export function unhover(el: Element | null): void {
  if (!el) throw new Error("마우스를 뗄 요소를 찾지 못했습니다");
  React.act(() => {
    el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, cancelable: true }));
  });
}

export function keydown(el: Element | null, key: string): void {
  if (!el) throw new Error("키를 누를 요소를 찾지 못했습니다");
  React.act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

/** 키보드 초점을 준다(실제 focus 를 부르고 React 가 듣는 focusin 도 보낸다) */
export function focus(el: Element | null): void {
  if (!el) throw new Error("초점을 줄 요소를 찾지 못했습니다");
  React.act(() => {
    (el as HTMLElement | SVGElement).focus();
    el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
}

export function blur(el: Element | null): void {
  if (!el) throw new Error("초점을 뺄 요소를 찾지 못했습니다");
  React.act(() => {
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

/** 상자 가로 폭을 정한다(jsdom 은 늘 0 이라 차트 폭을 시험하려면 필요). 되돌리는 함수를 돌려준다 */
export function stubClientWidth(width: number): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  return () => {
    if (original) Object.defineProperty(HTMLElement.prototype, "clientWidth", original);
    else Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  };
}

/** 요소가 차지하는 폭·높이를 정한다(jsdom 은 offsetWidth·offsetHeight 가 늘 0 이라 설명 풍선 자리를 시험하려면 필요). 되돌리는 함수를 돌려준다 */
export function stubOffsetSize(width: number, height: number): () => void {
  const widthOriginal = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const heightOriginal = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => width });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => height });
  return () => {
    if (widthOriginal) Object.defineProperty(HTMLElement.prototype, "offsetWidth", widthOriginal);
    else Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
    if (heightOriginal) Object.defineProperty(HTMLElement.prototype, "offsetHeight", heightOriginal);
    else Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  };
}

/** 글자가 정확히 같은 단추(또는 요소)를 찾는다 */
export function byText<T extends Element = HTMLElement>(root: ParentNode, selector: string, text: string): T {
  const hit = [...root.querySelectorAll<T>(selector)].find((el) => el.textContent?.trim() === text);
  if (!hit) throw new Error(`「${text}」 글자가 든 ${selector} 요소를 찾지 못했습니다`);
  return hit;
}

/**
 * 앱 고르기 칸(ERP·일루아 CustomSelect) 흉내 — 여는 단추(aria-label·controlClassName)와 열리면 보이는 항목(li role=option).
 * 시험은 단추를 누르고 항목을 눌러 고른다.
 */
export function FakeSelect({ value, onChange, options, className, controlClassName, "aria-label": ariaLabel }: AutocallSelectProps) {
  const [open, setOpen] = React.useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <div className={className}>
      <button type="button" aria-label={ariaLabel} aria-expanded={open} className={controlClassName} onClick={() => setOpen((v) => !v)}>
        {current?.label ?? ""}
      </button>
      {open && (
        <ul role="listbox">
          {options.map((o) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
