// @vitest-environment jsdom
// 공용 창(Modal) — Esc 는 이미 다른 곳이 처리한 키면 창을 닫지 않고, Tab 은 창 밖(뒤쪽 화면)으로 나가지 못한다. 창 위에 창이 뜨면 맨 위 창만 키를 받는다.
// 다만 창 밖에 따로 그려진 칸(`data-modal-free-focus` 표시·다른 창(role="dialog")·목록·메뉴) 안에서만 움직이는 Tab 은 건드리지 않고(칸 밖으로 나가려는 Tab 은 창 안으로 돌린다),
// 초점이 창 패널 자체에 있어도 Shift+Tab 은 밖으로 나가지 못한다.
// jsdom 은 화면 배치를 모르므로 보이는 요소 판정(getClientRects)만 보이는 것으로 대신한다.
// 0.8.5: 이 창보다 위에 그려진 앱의 창(상세창·확인 창) 안의 초점은 끌어오지 않고, 이 창 자체가 그런 창에 가려졌으면 Tab 이 이 창을 통째로 건너뛰게 한다(브라우저 기본 Tab 이 안 보이는 단추에 닿지 않게).
//        겹친 공용 창·배경 막 아래의 확인 창은 끌어온다 — 맨 아래 describe 가 elementsFromPoint·getBoundingClientRect 를 흉내 내어 본다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Modal as EntryModal, MODAL_FREE_FOCUS_ATTR as EntryFreeFocusAttr } from "../index";
import { MODAL_FREE_FOCUS_ATTR, Modal } from "./Modal";

let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const onCloseInner = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() => [{}] as unknown as DOMRectList);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await React.act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

async function render(node: React.ReactNode) {
  await React.act(async () => {
    root.render(node);
  });
}

function key(target: Element | Document, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
  React.act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

const byId = (id: string) => document.getElementById(id);

describe("Esc", () => {
  it("창 안에서 Esc 를 누르면 창이 닫힌다", async () => {
    await render(
      <Modal open onClose={onClose} title="창">
        <input id="inside" />
      </Modal>,
    );
    key(byId("inside") ?? document, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("안쪽에서 이미 처리한 Esc(preventDefault)는 창을 닫지 않는다 — 안쪽 선택창만 닫히고 고치던 값은 남는다", async () => {
    await render(
      <Modal open onClose={onClose} title="창">
        <input
          id="inside"
          onKeyDown={(e) => {
            if (e.key === "Escape") e.preventDefault();
          }}
        />
      </Modal>,
    );
    const event = key(byId("inside") ?? document, "Escape");
    expect(event.defaultPrevented).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    // 안쪽이 처리하지 않은 다음 Esc 는 창을 닫는다
    key(document, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("창 위에 창이 뜨면 맨 위 창만 닫힌다", async () => {
    await render(
      <>
        <Modal open onClose={onClose} title="아래 창">
          <input id="outer" />
        </Modal>
        <Modal open onClose={onCloseInner} title="위 창">
          <input id="inner" />
        </Modal>
      </>,
    );
    key(byId("inner") ?? document, "Escape");
    expect(onCloseInner).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Tab — 초점이 창 밖으로 나가지 않는다", () => {
  const behind = () => byId("behind") as HTMLButtonElement;

  async function open(children: React.ReactNode = null) {
    await render(
      <>
        <button id="behind">뒤쪽 오토콜 시작</button>
        <Modal open onClose={onClose} title="창" footer={<button id="foot">푸터</button>}>
          <button id="first">첫째</button>
          {children}
          <button id="last">마지막</button>
        </Modal>
        <button id="after">창 뒤 단추</button>
      </>,
    );
  }

  it("맨 끝 단추에서 Tab 을 누르면 창 안 첫 단추로 돌아온다(뒤쪽 단추로 나가지 않는다)", async () => {
    await open();
    // 창 머리의 닫기 단추가 첫 초점 자리, 푸터 단추가 마지막 자리다
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    byId("foot")?.focus();
    const event = key(byId("foot") ?? document, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    expect(document.activeElement).not.toBe(behind());
  });

  it("첫 단추에서 Shift+Tab 을 누르면 창 안 마지막 단추로 간다", async () => {
    await open();
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    close?.focus();
    const event = key(close ?? document, "Tab", { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("끝이 아닌 단추의 Tab 은 건드리지 않는다 — 브라우저가 다음 칸으로 옮긴다", async () => {
    await open();
    byId("first")?.focus();
    const event = key(byId("first") ?? document, "Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("first"));
  });

  it("초점이 창 밖(뒤쪽 화면)에 있거나 아무 데도 없을 때 Tab 을 누르면 창 안 첫 단추로 들어온다", async () => {
    await open();
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    behind().focus();
    key(behind(), "Tab");
    expect(document.activeElement).toBe(close);

    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    key(document.body, "Tab");
    expect(document.activeElement).toBe(close);
  });

  it("창 밖에서 Shift+Tab 으로 들어오면 마지막 단추로 간다", async () => {
    await open();
    behind().focus();
    key(behind(), "Tab", { shiftKey: true });
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("보이지 않는 단추(숨김)는 건너뛰고 보이는 마지막 단추로 돌아온다", async () => {
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      return (this.id === "foot" ? [] : [{}]) as unknown as DOMRectList;
    });
    await open();
    byId("last")?.focus();
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    // 푸터 단추가 숨어 있으니 「마지막」이 끝이다
    const event = key(byId("last") ?? document, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
  });

  it("누를 수 있는 것이 하나도 없으면 창 자체에 초점을 둔다", async () => {
    await render(
      <>
        <button id="behind">뒤쪽</button>
        <Modal open onClose={onClose}>
          <p>글뿐인 창</p>
        </Modal>
      </>,
    );
    behind().focus();
    const event = key(behind(), "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(document.querySelector('[role="dialog"]'));
  });

  it("창 위에 창이 뜨면 맨 위 창 안에서만 돈다", async () => {
    await render(
      <>
        <Modal open onClose={onClose} title="아래 창">
          <button id="outer">아래 창 단추</button>
        </Modal>
        <Modal open onClose={onCloseInner} title="위 창">
          <button id="inner">위 창 단추</button>
        </Modal>
      </>,
    );
    const top = document.querySelectorAll('[role="dialog"]')[1];
    const topClose = top.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    byId("inner")?.focus();
    key(byId("inner") ?? document, "Tab");
    expect(document.activeElement).toBe(topClose);
    expect(top.contains(document.activeElement)).toBe(true);
  });

  it("창이 닫히면 Tab 을 더 이상 가로채지 않는다", async () => {
    await open();
    await render(<button id="behind">뒤쪽 오토콜 시작</button>);
    behind().focus();
    const event = key(behind(), "Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(behind());
  });
});

describe("Tab — 창 밖에서도 그 안에서 움직이는 초점은 건드리지 않는 곳", () => {
  const closeButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
  const behindButton = () => byId("behind");

  async function openWithOutside(outside: React.ReactNode) {
    await render(
      <>
        <button id="behind">뒤쪽 오토콜 시작</button>
        <Modal open onClose={onClose} title="창" footer={<button id="foot">푸터</button>}>
          <button id="first">첫째</button>
        </Modal>
        {outside}
      </>,
    );
  }

  it("표시 이름은 data-modal-free-focus 다 — 앱이 같은 이름으로 칸에 단다", () => {
    expect(MODAL_FREE_FOCUS_ATTR).toBe("data-modal-free-focus");
  });

  it("data-modal-free-focus 칸 안에서만 움직이는 Tab 은 그대로 둔다 — 막지 않고 초점도 창으로 끌려오지 않는다", async () => {
    await openWithOutside(
      <div data-modal-free-focus="">
        <textarea aria-label="메모" />
        <button id="save">저장</button>
      </div>,
    );
    const memo = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="메모"]');
    memo?.focus();
    expect(document.activeElement).toBe(memo);
    const tab = key(document, "Tab");
    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(memo);

    // 맨 끝 「저장」에서 Shift+Tab 은 칸 안(메모 칸)으로 가는 길이라 그대로 둔다
    byId("save")?.focus();
    const back = key(document, "Tab", { shiftKey: true });
    expect(back.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("save"));
  });

  it("data-modal-free-focus 칸의 맨 끝에서 Tab 은 칸 밖(뒤쪽 화면)으로 나가려는 것이라 막고 창 안 첫 요소로 돌린다", async () => {
    await openWithOutside(
      <div data-modal-free-focus="">
        <textarea aria-label="메모" />
        <button id="save">저장</button>
      </div>,
    );
    byId("save")?.focus();
    const event = key(document, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(behindButton());
  });

  it("data-modal-free-focus 칸의 맨 처음에서 Shift+Tab 은 막고 창 안 맨 끝 요소로 돌린다", async () => {
    await openWithOutside(
      <div data-modal-free-focus="">
        <textarea aria-label="메모" />
        <button id="save">저장</button>
      </div>,
    );
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="메모"]')?.focus();
    const event = key(document, "Tab", { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("창 밖의 다른 창(role=dialog)도 같다 — 안에서 움직이는 Tab 은 그대로, 맨 끝에서 나가려는 Tab 은 창 안 첫 요소로", async () => {
    await openWithOutside(
      <div role="dialog" aria-label="상세">
        <input id="cell-1" aria-label="첫째 칸" />
        <input id="cell-2" aria-label="둘째 칸" />
      </div>,
    );
    byId("cell-1")?.focus();
    const inside = key(document, "Tab");
    expect(inside.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("cell-1"));

    byId("cell-2")?.focus();
    const leaving = key(document, "Tab");
    expect(leaving.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
  });

  it("Tab 으로 닿는 요소가 없는 따로 그려진 목록(listbox)은 예전처럼 손대지 않는다", async () => {
    await openWithOutside(
      <div role="listbox" aria-label="목록">
        <div role="option" id="option-1" aria-selected="false" tabIndex={-1}>
          옵션
        </div>
      </div>,
    );
    byId("option-1")?.focus();
    expect(document.activeElement).toBe(byId("option-1"));
    const event = key(document, "Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("option-1"));
  });
});

describe("Tab — 초점이 창 패널 자체에 있을 때", () => {
  async function openPanel() {
    await render(
      <>
        <button id="behind">뒤쪽 오토콜 시작</button>
        <Modal open onClose={onClose} title="창" footer={<button id="foot">푸터</button>}>
          <p>글과 여백</p>
          <button id="last">마지막</button>
        </Modal>
      </>,
    );
    const panel = document.querySelector<HTMLElement>('[role="dialog"]');
    if (panel === null) throw new Error("창 패널을 찾지 못했습니다");
    panel.focus();
    expect(document.activeElement).toBe(panel);
    return panel;
  }

  it("Shift+Tab 은 막고 창 안 맨 끝 요소로 간다(뒤쪽 화면으로 나가지 않는다)", async () => {
    await openPanel();
    const event = key(document, "Tab", { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("Tab 은 막고 창 안 맨 처음 요소로 간다", async () => {
    await openPanel();
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    const event = key(document, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
  });
});

// 0.8.5 — 앱의 창(표시 없는 상세창·확인 창)이 이 창보다 위에 그려져 있으면 그 안의 초점은 끌어오지 않는다. 이 창 자체가 그런 창에 가려졌으면 Tab 이 이 창을 통째로 건너뛴다.
// jsdom 은 화면 배치를 모르므로 두 가지를 흉내 낸다 — 「그 자리에 겹쳐 그려진 것들을 위에서부터」(document.elementsFromPoint)와 「요소 크기」(getBoundingClientRect).
// 흉내 내는 방식 — 공용 창 패널만 화면 가운데쯤의 큰 사각형(PANEL_BOX)을 갖고, 나머지 요소(초점 요소)는 화면 왼쪽 위의 작은 사각형(가운데 점 (60, 20))을 갖는다.
// elementsFromPoint 는 점이 패널 사각형 안이면 「패널 쪽」 배열(이 창이 가려졌는지 묻는 다섯 점), 아니면 「초점 쪽」 배열(초점 요소가 위인지 아래인지 묻는 한 점)을 돌려준다.
// 배열은 위에서부터 — 이 창(배경 막 포함) 안의 것이 먼저면 안 가려졌다/이 창 아래(끌어옴), 통화 칸·목록·메뉴는 건너뛰고, 그 밖의 것이 먼저면 가려졌다/이 창보다 위(손대지 않음)다.
describe("Tab — 이 창보다 위에 그려진 창 안의 초점은 끌어오지 않는다(0.8.5)", () => {
  interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
  }
  // 겹쳐 그려진 것들의 배열 — null·undefined(못 찾은 요소)는 흉내 낼 때 빼 준다
  type Stack = (Element | null | undefined)[];

  // 공용 창 패널의 사각형 — jsdom 기본 화면(window.innerWidth × innerHeight = 1024 × 768) 안에 있고, 초점 요소의 사각형(10, 10, 100 × 20)과 겹치지 않는다
  const PANEL_BOX: Box = { left: 300, top: 200, width: 400, height: 300 };
  // 패널 사각형의 다섯 점 — 가운데, 그리고 네 귀퉁이 쪽(가로·세로 1/4·3/4). 이 창이 가려졌는지는 이 다섯 점으로 묻는다
  const PANEL_POINTS: [number, number][] = [
    [500, 350],
    [400, 275],
    [600, 275],
    [400, 425],
    [600, 425],
  ];
  // 초점 요소(10, 10, 가로 100 × 세로 20)의 가운데 점 — 초점이 위에 그려졌는지는 이 한 점으로 묻는다
  const FOCUS_POINT: [number, number] = [60, 20];
  const PANEL_SELECTOR = '[role="dialog"][aria-modal="true"]';

  const closeButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
  // 공용 창 패널 — 창이 겹쳐 열리면 나중에 그려진 것이 뒤에 온다
  const panels = () => Array.from(document.querySelectorAll<HTMLElement>(PANEL_SELECTOR));
  const firstPanel = () => panels()[0];
  const topPanel = () => panels()[panels().length - 1];
  // 공용 창의 배경 막 — 패널의 형제로 화면 전체를 덮어 뒤쪽 화면을 가린다
  const backdropOf = (panel: HTMLElement | undefined) => Array.from(panel?.parentElement?.children ?? []).find((el) => el.getAttribute("aria-hidden") === "true");
  const backdrop = () => backdropOf(firstPanel());

  const domRect = (b: Box) =>
    ({ left: b.left, top: b.top, width: b.width, height: b.height, right: b.left + b.width, bottom: b.top + b.height, x: b.left, y: b.top, toJSON: () => ({}) }) as DOMRect;
  const inBox = (b: Box, x: number, y: number) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;

  // 공용 창 패널만 PANEL_BOX 를, 그 밖의 요소는 (10, 10)에서 시작하는 이 크기의 사각형을 갖는다 — 가운데 점은 (10 + 가로/2, 10 + 세로/2).
  // own 이 사각형을 돌려주는 요소는 그 사각형을 따른다(겹친 창·화면 밖으로 밀린 칸을 흉내 낼 때)
  function placeBox(width: number, height: number, own: (el: Element) => Box | undefined = () => undefined) {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return domRect(own(this) ?? (this.matches(PANEL_SELECTOR) ? PANEL_BOX : { left: 10, top: 10, width, height }));
    });
  }

  // document.elementsFromPoint 를 흉내 낸다(jsdom 에는 없다). 점이 패널 사각형(panelBox) 안이면 panel(), 아니면 focus() 의 배열(위에서부터)을 돌려준다.
  // 기본 패널 쪽은 [패널, 배경 막] — 이 창이 가장 위라 가려지지 않았다
  function hitStack({
    panel = () => [topPanel(), backdropOf(topPanel())],
    focus = () => [],
    panelBox = PANEL_BOX,
  }: {
    panel?: (x: number, y: number) => Stack;
    focus?: (x: number, y: number) => Stack;
    panelBox?: Box;
  } = {}) {
    const fn = vi.fn<(x: number, y: number) => Element[]>((x, y) =>
      (inBox(panelBox, x, y) ? panel(x, y) : focus(x, y)).filter((el): el is Element => el !== null && el !== undefined),
    );
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, writable: true, value: fn });
    return fn;
  }
  // 점을 물은 기록 — 패널 쪽(이 창이 가려졌는지)과 초점 쪽(초점 요소가 위인지)으로 나눈다
  type HitFn = ReturnType<typeof hitStack>;
  const callsOnPanel = (fn: HitFn, panelBox = PANEL_BOX) => fn.mock.calls.filter(([x, y]) => inBox(panelBox, x, y));
  const callsOnFocus = (fn: HitFn, panelBox = PANEL_BOX) => fn.mock.calls.filter(([x, y]) => !inBox(panelBox, x, y));

  beforeEach(() => {
    placeBox(100, 20);
  });

  afterEach(() => {
    delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  async function openWithApp(app: React.ReactNode) {
    await render(
      <>
        <button id="behind">뒤쪽 오토콜 시작</button>
        <Modal open onClose={onClose} title="창" footer={<button id="foot">푸터</button>}>
          <button id="first">첫째</button>
        </Modal>
        {app}
      </>,
    );
  }

  // 그 칸에 초점을 두고 Tab(또는 Shift+Tab)을 누른다
  function tabFromEl(el: HTMLElement | null, shiftKey = false) {
    el?.focus();
    return key(el ?? document, "Tab", { shiftKey });
  }
  const tabFrom = (id: string, shiftKey = false) => tabFromEl(byId(id), shiftKey);

  const detail = (
    <div id="detail">
      <input id="d1" aria-label="첫째 칸" />
      <input id="d2" aria-label="둘째 칸" />
      <input id="d3" aria-label="셋째 칸" />
    </div>
  );

  const confirmDialog = (
    <div id="confirm" role="alertdialog" aria-label="확인">
      <button id="ok1">취소</button>
      <button id="ok2">삭제</button>
    </div>
  );

  // 초점 요소 자신이 가장 위에 그려지고, 그 아래로 앱의 창 → 공용 창 배경 막 순으로 쌓인 모양
  const stackedUnder = (appBoxId: string) => () => [document.activeElement, byId(appBoxId), backdrop()];

  // 이 창 자체가 앱의 창(appBoxId)에 가려진 모양 — 패널 안 어느 점이든 가장 위가 앱의 창이고 그 아래로 패널·배경 막이 이어진다
  const coveredBy = (appBoxId: string) => () => [byId(appBoxId), topPanel(), backdropOf(topPanel())];

  // 오토콜 통화 칸 — 어느 창보다도 위에 뜨는 칸(data-modal-free-focus). 그 안의 요소 하나(#memo)가 그림 위에 걸친다
  const callBox = (
    <div id="call-box" data-modal-free-focus="">
      <textarea id="memo" aria-label="메모" />
      <button id="save">저장</button>
    </div>
  );

  it("시험 전제 — 흉내 낸 패널 사각형이 jsdom 화면 안에 있고, 다섯 점은 사각형의 가운데·1/4·3/4 점이며, 초점 요소의 점은 패널 밖이다", () => {
    expect(PANEL_BOX.left + PANEL_BOX.width).toBeLessThanOrEqual(window.innerWidth);
    expect(PANEL_BOX.top + PANEL_BOX.height).toBeLessThanOrEqual(window.innerHeight);
    const at = (fx: number, fy: number) => [PANEL_BOX.left + PANEL_BOX.width * fx, PANEL_BOX.top + PANEL_BOX.height * fy];
    expect(PANEL_POINTS).toEqual([at(0.5, 0.5), at(0.25, 0.25), at(0.75, 0.25), at(0.25, 0.75), at(0.75, 0.75)]);
    expect(inBox(PANEL_BOX, ...FOCUS_POINT)).toBe(false);
  });

  it("표시 없는 앱 상세창이 위에 그려졌으면 첫 칸 Shift+Tab·가운데 Tab·끝 칸 Tab 모두 막지 않고 초점도 그대로다", async () => {
    await openWithApp(detail);
    // [초점 요소, 상세창 div, 공용 배경 막]
    const hit = hitStack({ focus: stackedUnder("detail") });

    const first = tabFrom("d1", true);
    expect(first.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d1"));

    const middle = tabFrom("d2");
    expect(middle.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));

    const last = tabFrom("d3");
    expect(last.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d3"));

    // 공용 창의 닫기 단추·푸터 단추로 끌려가지 않았다
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
    // 초점 요소의 위치는 요소 사각형의 가운데 점(10 + 50, 10 + 10)으로 세 번 물었고, 이 창이 가려졌는지는 패널 가운데 점으로 물었다(배경 막이 먼저라 안 가려짐)
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT, FOCUS_POINT, FOCUS_POINT]);
    expect(hit).toHaveBeenCalledWith(500, 350);
  });

  it("role=alertdialog 확인 창이 위에 그려졌으면 안에서 움직이는 Tab 도, 밖으로 나가는 쪽 Tab 도 막지 않는다", async () => {
    await openWithApp(confirmDialog);
    // [초점 단추, alertdialog div, 공용 배경 막]
    hitStack({ focus: stackedUnder("confirm") });

    // 끝 단추 Shift+Tab · 첫 단추 Tab — 창 안에서 움직이는 쪽
    const endBack = tabFrom("ok2", true);
    expect(endBack.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok2"));
    const startForward = tabFrom("ok1");
    expect(startForward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok1"));

    // 끝 단추 Tab · 첫 단추 Shift+Tab — 확인 창 맨 끝에서 나가는 쪽도 이 창이 끌어오지 않는다
    const endForward = tabFrom("ok2");
    expect(endForward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok2"));
    const startBack = tabFrom("ok1", true);
    expect(startBack.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok1"));
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
  });

  it("뒤쪽 화면 단추가 이 창의 배경 막에 가려졌으면 Tab 은 막고 창 안 첫 요소(닫기 단추)로 들어온다", async () => {
    await openWithApp(null);
    // [공용 배경 막, #behind] — 가장 위가 이 창이라 끌어온다
    const hit = hitStack({ focus: () => [backdrop(), byId("behind")] });
    expect(backdrop()?.getAttribute("aria-hidden")).toBe("true");

    const forward = tabFrom("behind");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT]);

    // Shift+Tab 으로 들어오면 창 안 맨 끝 요소(푸터 단추)로 간다
    const backward = tabFrom("behind", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("뒤쪽 화면 단추를 통화 칸이 덮어도 통화 칸은 건너뛰고 그 아래 배경 막을 보므로 Tab 은 막고 창 안 첫 요소로 끌어온다", async () => {
    await openWithApp(callBox);
    // [통화 칸 안 요소, 공용 배경 막, #behind]
    const hit = hitStack({ focus: () => [byId("memo"), backdrop(), byId("behind")] });

    const forward = tabFrom("behind");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT]);

    const backward = tabFrom("behind", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("위에 뜬 상세창의 칸을 통화 칸이 덮어도 통화 칸은 건너뛰고 그 아래 상세창 칸을 보므로 막지 않고 초점도 그대로다", async () => {
    await openWithApp(
      <>
        {detail}
        {callBox}
      </>,
    );
    // [통화 칸 안 요소, 상세창 칸(초점 요소), 공용 배경 막] — 통화 칸 다음 처음 나온 것이 앱의 창이라 이 창보다 위다
    const hit = hitStack({ focus: () => [byId("memo"), document.activeElement, backdrop()] });

    const forward = tabFrom("d2");
    expect(forward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));

    const backward = tabFrom("d1", true);
    expect(backward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d1"));
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT, FOCUS_POINT]);
  });

  it("겹쳐 그려진 것이 통화 칸 안 요소뿐이고 배열이 끝나면 이 창 아래로 본다 — 뒤쪽 단추의 Tab 은 막고 창 안으로 끌어온다", async () => {
    await openWithApp(callBox);
    hitStack({ focus: () => [byId("memo"), byId("save")] });

    const event = tabFrom("behind");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
  });

  it("data-modal-free-focus 칸은 위에 그려졌어도 0.8.4 그대로다 — 안에서 움직이는 Tab 은 두고, 맨 끝에서 나가는 Tab 은 막아 창 안 첫 요소로 돌린다", async () => {
    await openWithApp(callBox);
    // [초점 요소, 통화 칸, 공용 배경 막] — 통화 칸 자체의 초점은 위 그림 판정을 거치지 않는다
    const hit = hitStack({ focus: stackedUnder("call-box") });

    // 칸 안에서 움직이는 Tab — 그대로
    const inside = tabFrom("memo");
    expect(inside.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("memo"));

    // 칸 맨 끝에서 Tab — 막고 창 안 첫 요소로
    const leaving = tabFrom("save");
    expect(leaving.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));

    // 칸 맨 처음에서 Shift+Tab — 막고 창 안 맨 끝 요소로
    const leavingBack = tabFrom("memo", true);
    expect(leavingBack.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
    // 초점 쪽 점은 한 번도 묻지 않았다(이 창이 가려졌는지만 패널 가운데 점으로 물었다)
    expect(callsOnFocus(hit)).toEqual([]);
    expect(hit).toHaveBeenCalledWith(500, 350);
  });

  it("elementsFromPoint 가 없는 환경(jsdom 기본)에서 role=alertdialog 는 안에서 움직이는 Tab 은 그대로 두고 맨 끝에서 나가는 Tab 만 창 안으로 돌린다", async () => {
    expect(typeof document.elementsFromPoint).toBe("undefined");
    await openWithApp(confirmDialog);

    // 안에서 움직이는 쪽 — 그대로
    const endBack = tabFrom("ok2", true);
    expect(endBack.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok2"));
    const startForward = tabFrom("ok1");
    expect(startForward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("ok1"));

    // 맨 끝에서 나가는 Tab — 막고 창 안 첫 요소로(기존 role=dialog 시험과 같은 모양)
    const leaving = tabFrom("ok2");
    expect(leaving.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    // 맨 처음에서 나가는 Shift+Tab — 막고 창 안 맨 끝 요소로
    const leavingBack = tabFrom("ok1", true);
    expect(leavingBack.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it.each([
    ["가로·세로가 모두 0", 0, 0],
    ["세로만 0", 100, 0],
    ["가로만 0", 0, 20],
  ])("초점 요소의 크기가 %s 이면 위에 그려진 것으로 보지 않는다 — 표시 없는 상세창의 Tab 도 창 안으로 끌려온다(0.8.4 그대로)", async (_label, width, height) => {
    await openWithApp(detail);
    // 초점 요소의 사각형만 0 으로 만든다 — 패널 사각형은 그대로라 이 창은 가려지지 않았다
    placeBox(width, height);
    // 그림을 물으면 상세창이 위라고 답하는 모양이어도, 크기가 0 이면 초점 요소 쪽 점으로는 묻지도 않는다
    const hit = hitStack({ focus: stackedUnder("detail") });

    const forward = tabFrom("d3");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    const backward = tabFrom("d1", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
    expect(callsOnFocus(hit)).toEqual([]);
    // 이 창이 가려졌는지는 패널 가운데 점으로 물었다(두 번 눌렀으니 두 번)
    expect(callsOnPanel(hit)).toEqual([PANEL_POINTS[0], PANEL_POINTS[0]]);
  });

  describe("이 창 자체가 위에 뜬 창에 가려졌을 때 — 패널 다섯 점이 모두 이 창 밖의 것에 덮였으면 다음 칸이 이 창 밖일 때는 Tab 을 막지 않는다", () => {
    const detailWithList = (
      <div id="detail">
        <input id="d1" aria-label="첫째 칸" />
        <div role="listbox" aria-label="목록">
          <button id="lb1" type="button">
            하나
          </button>
          <button id="lb2" type="button">
            둘
          </button>
        </div>
      </div>
    );

    it("통화 칸 맨 끝 단추의 Tab 과 맨 처음 요소의 Shift+Tab 은 막지 않고 초점도 그대로다 — 안 보이는 이 창으로 끌려가지 않는다", async () => {
      await openWithApp(
        <>
          {detail}
          {callBox}
        </>,
      );
      const hit = hitStack({ panel: coveredBy("detail") });

      const forward = tabFrom("save");
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("save"));

      const backward = tabFrom("memo", true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("memo"));
      expect(document.activeElement).not.toBe(closeButton());
      expect(document.activeElement).not.toBe(byId("foot"));
      // 가려졌다고 보면 초점 요소의 위치는 묻지도 않는다
      expect(callsOnFocus(hit)).toEqual([]);
    });

    it("상세창 안 목록(role=listbox)의 끝 단추 Tab 과 첫 단추 Shift+Tab 도 막지 않고 초점도 그대로다", async () => {
      await openWithApp(detailWithList);
      hitStack({ panel: coveredBy("detail") });

      const forward = tabFrom("lb2");
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("lb2"));

      const backward = tabFrom("lb1", true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("lb1"));
      expect(document.activeElement).not.toBe(closeButton());
      expect(document.activeElement).not.toBe(byId("foot"));
    });

    it("초점이 body 일 때 Tab·Shift+Tab 은 막지 않고 초점도 공용 창 단추로 끌려가지 않는다", async () => {
      await openWithApp(detail);
      hitStack({ panel: coveredBy("detail") });
      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).toBe(document.body);

      const forward = key(document.body, "Tab");
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(document.body);

      const backward = key(document.body, "Tab", { shiftKey: true });
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(document.body);
      expect(document.activeElement).not.toBe(closeButton());
      expect(document.activeElement).not.toBe(byId("foot"));
    });

    it("가려진 공용 창 안의 마지막 단추(푸터) Tab 과 첫 단추(닫기) Shift+Tab 도 막지 않는다 — 안 보이는 창 안에 가두지 않는다", async () => {
      await openWithApp(detail);
      hitStack({ panel: coveredBy("detail") });

      const forward = tabFrom("foot");
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("foot"));

      const backward = tabFromEl(closeButton(), true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(closeButton());
    });

    it("패널 가운데·네 귀퉁이 쪽 다섯 점으로 겹친 것을 물었다 — 가운데 점은 (300 + 200, 200 + 150), 귀퉁이 쪽은 사각형의 1/4·3/4", async () => {
      await openWithApp(detail);
      const hit = hitStack({ panel: coveredBy("detail") });

      const event = tabFrom("d2");
      expect(event.defaultPrevented).toBe(false);
      // 한 번 누른 Tab 으로 다섯 점을 차례로 물었고, 다섯 점 모두 덮여 이 창은 가려졌다
      expect(hit.mock.calls).toEqual(PANEL_POINTS);
      expect(hit).toHaveBeenCalledWith(500, 350);
    });

    it("패널이 화면 밖에 있으면 겹친 것을 묻지 않고 가려졌다고 보지 않는다 — 평소대로 가둔다", async () => {
      await openWithApp(detail);
      const offScreen: Box = { left: 2000, top: 200, width: 400, height: 300 };
      placeBox(100, 20, (el) => (el.matches(PANEL_SELECTOR) ? offScreen : undefined));
      const hit = hitStack({ panelBox: offScreen, panel: coveredBy("detail") });

      const event = tabFrom("foot");
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(closeButton());
      expect(hit).not.toHaveBeenCalled();
    });
  });

  // 가려진 이 창은 Tab 이 통째로 건너뛴다 — 브라우저 기본 Tab 은 z-index 와 상관없이 DOM 순서로 다음 칸을 고르므로, 가만히 두면 안 보이는 이 창의
  // 「닫기」·「연결 끊기」(「처음부터 다시 걸기」)에 초점이 들어가 Enter 한 번에 눌린다. jsdom 은 기본 Tab 이동을 하지 않아 시험 도우미(pressTab)가 브라우저처럼 옮긴다.
  describe("이 창 자체가 가려졌을 때 — 브라우저 기본 Tab 이 안 보이는 이 창 안으로 들어가지 않게 건너뛴다", () => {
    // 브라우저가 Tab 으로 닿게 하는 칸 — 이 파일의 시험이 Tab 대상으로 보는 것과 같은 선택자(tabindex=-1 제외)·보이는 것만. Modal.tsx 코드는 가져오지 않고 따로 쓴다
    const TAB_TARGET =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const tabTargets = () =>
      Array.from(document.body.querySelectorAll<HTMLElement>(TAB_TARGET)).filter(
        (el) => el.getClientRects().length > 0 && el.closest('[hidden], [aria-hidden="true"], [inert]') === null,
      );

    // 지금 초점 요소(없으면 body)에 Tab 을 쏘고, 막히지 않았으면 브라우저처럼 DOM 순서의 다음(Shift 면 앞) 칸으로 초점을 옮긴다.
    // 초점이 목록에 없으면 DOM 위치로 그 뒤(앞)의 첫 칸을, 초점이 body 면 맨 처음(Shift 면 맨 끝)을 고르고, 끝을 넘으면 돈다(실제 브라우저는 주소창 등을 거친다)
    function pressTab(shift = false): KeyboardEvent {
      const from: Element = document.activeElement ?? document.body;
      const event = key(from, "Tab", { shiftKey: shift });
      if (event.defaultPrevented) return event;
      const targets = tabTargets();
      const last = targets.length - 1;
      let next: HTMLElement | undefined;
      if (from === document.body || from === document.documentElement) {
        next = shift ? targets[last] : targets[0];
      } else {
        const at = targets.findIndex((el) => el === from);
        if (at >= 0) {
          next = targets[(at + (shift ? -1 : 1) + targets.length) % targets.length];
        } else if (shift) {
          const before = targets.filter((el) => (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0);
          next = before[before.length - 1] ?? targets[last];
        } else {
          const after = targets.filter((el) => (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
          next = after[0] ?? targets[0];
        }
      }
      next?.focus();
      return event;
    }

    const closeButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    const inPanel = () => topPanel().contains(document.activeElement);

    // 오토콜 통화 칸 — 어느 창보다 위에 뜨는 칸. 실제 DOM 순서는 [통화 칸] → [공용 창] → [앱 상세창]이다
    const callBoxTwo = (
      <div id="call-box" data-modal-free-focus="">
        <button id="call-detail" type="button">
          상세 열기
        </button>
        <button id="call-redial" type="button">
          처음부터 다시 걸기
        </button>
      </div>
    );
    const hangUp = (
      <Modal open onClose={onClose} title="연결">
        <button id="hang-up" type="button">
          연결 끊기
        </button>
      </Modal>
    );
    const appDetail = (
      <div id="detail" role="dialog" aria-label="상세">
        <button id="d-first" type="button">
          상세 첫째
        </button>
        <button id="d-second" type="button">
          상세 둘째
        </button>
      </div>
    );
    // 이 창이 위에 뜬 상세창에 가려진 모양 — 패널 안 다섯 점 모두 가장 위가 상세창이다. 초점 쪽 점은 묻지 않는다(초점 위치 판정은 가려졌을 땐 거치지 않는다)
    async function openCovered(layout: React.ReactNode) {
      await render(layout);
      return hitStack({ panel: coveredBy("detail") });
    }

    it("(A) 통화 칸 마지막 단추에서 Tab — 초점이 가려진 이 창이 아니라 상세창 첫 단추로 간다", async () => {
      const hit = await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      byId("call-redial")?.focus();
      const event = pressTab();
      expect(document.activeElement).toBe(byId("d-first"));
      expect(inPanel()).toBe(false);
      expect(event.defaultPrevented).toBe(true);
      expect(callsOnFocus(hit)).toEqual([]);
    });

    it("(B) 상세창 첫 단추에서 Shift+Tab — 가려진 이 창을 건너뛰고 통화 칸 마지막 단추로 간다", async () => {
      const hit = await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      byId("d-first")?.focus();
      const event = pressTab(true);
      expect(document.activeElement).toBe(byId("call-redial"));
      expect(inPanel()).toBe(false);
      expect(event.defaultPrevented).toBe(true);
      expect(callsOnFocus(hit)).toEqual([]);
    });

    it("(C) 초점이 가려진 이 창 안 「닫기」에 있을 때 — Tab 은 상세창 첫 단추로, Shift+Tab 은 통화 칸 마지막 단추로 나간다", async () => {
      await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      closeButton()?.focus();
      expect(inPanel()).toBe(true);
      const forward = pressTab();
      expect(document.activeElement).toBe(byId("d-first"));
      expect(inPanel()).toBe(false);
      expect(forward.defaultPrevented).toBe(true);

      closeButton()?.focus();
      // 앞 칸이 이미 이 창 밖이라 막지 않는다 — 브라우저가 옮긴다
      const backward = pressTab(true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("call-redial"));
      expect(inPanel()).toBe(false);
    });

    it("(C') 초점이 가려진 이 창 안 마지막 단추(연결 끊기)에 있을 때 — Tab 은 상세창 첫 단추로, Shift+Tab 은 안 보이는 「닫기」를 건너뛰고 통화 칸 마지막 단추로 간다", async () => {
      await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      byId("hang-up")?.focus();
      pressTab();
      expect(document.activeElement).toBe(byId("d-first"));

      byId("hang-up")?.focus();
      const backward = pressTab(true);
      expect(document.activeElement).toBe(byId("call-redial"));
      expect(inPanel()).toBe(false);
      expect(backward.defaultPrevented).toBe(true);
    });

    it("(D) 초점이 body 이고 이 창이 DOM 맨 앞일 때 — Tab 은 이 창을 건너뛴 첫 칸(상세창 첫 단추)으로, Shift+Tab 은 맨 끝 칸으로 간다", async () => {
      await openCovered(
        <>
          {hangUp}
          {appDetail}
        </>,
      );
      expect(document.activeElement).toBe(document.body);
      const forward = pressTab();
      expect(document.activeElement).toBe(byId("d-first"));
      expect(inPanel()).toBe(false);
      expect(forward.defaultPrevented).toBe(true);

      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).toBe(document.body);
      const backward = pressTab(true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("d-second"));
    });

    it("(E) 가려졌어도 다음 칸이 이미 이 창 밖이면 막지 않는다 — 상세창 안의 Tab·Shift+Tab 은 브라우저·위 창 몫", async () => {
      const hit = await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      byId("d-first")?.focus();
      const forward = pressTab();
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("d-second"));
      // 가려졌는지만 패널 다섯 점으로 물었다 — 초점 요소의 위치는 묻지 않았다
      expect(hit.mock.calls).toEqual(PANEL_POINTS);

      const backward = pressTab(true);
      expect(backward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("d-first"));
      expect(callsOnFocus(hit)).toEqual([]);
    });

    it("(F) 이 창 밖에 Tab 으로 닿는 칸이 하나도 없으면 막기만 하고 초점은 지금 자리에 둔다 — 안 보이는 이 창 안으로 들어가지 않는다", async () => {
      await openCovered(
        <>
          {hangUp}
          <div id="detail" role="dialog" aria-label="상세">
            글뿐인 상세창
          </div>
        </>,
      );
      // 초점이 body 일 때
      expect(document.activeElement).toBe(document.body);
      const fromBody = pressTab();
      expect(document.activeElement).toBe(document.body);
      expect(inPanel()).toBe(false);
      expect(fromBody.defaultPrevented).toBe(true);

      // 초점이 이 창 안 「닫기」일 때 — Tab 도 Shift+Tab 도 그 자리에 둔다
      closeButton()?.focus();
      const forward = pressTab();
      expect(document.activeElement).toBe(closeButton());
      expect(forward.defaultPrevented).toBe(true);
      const backward = pressTab(true);
      expect(document.activeElement).toBe(closeButton());
      expect(backward.defaultPrevented).toBe(true);
    });

    it("(G) 초점이 Tab 대상이 아닌 칸(tabindex=-1)에 있어도 DOM 위치로 다음·앞 칸을 골라 이 창을 건너뛴다", async () => {
      await openCovered(
        <>
          {callBoxTwo}
          {hangUp}
          <div id="gap" tabIndex={-1}>
            사이 칸
          </div>
          {appDetail}
        </>,
      );
      byId("gap")?.focus();
      expect(document.activeElement).toBe(byId("gap"));
      // 앞 칸은 안 보이는 이 창의 단추들 — 건너뛰고 통화 칸 마지막 단추로
      const backward = pressTab(true);
      expect(document.activeElement).toBe(byId("call-redial"));
      expect(backward.defaultPrevented).toBe(true);

      byId("gap")?.focus();
      // 뒤 칸은 이미 이 창 밖(상세창 첫 단추)이라 막지 않는다
      const forward = pressTab();
      expect(forward.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(byId("d-first"));
    });

    it("(H) 비교용 — 같은 배치라도 이 창이 가려지지 않았으면 통화 칸 마지막 단추의 Tab 은 예전처럼 이 창 안 첫 요소(닫기)로 돌린다", async () => {
      await render(
        <>
          {callBoxTwo}
          {hangUp}
          {appDetail}
        </>,
      );
      // 이 창이 가장 위 — [패널, 배경 막]
      const hit = hitStack();
      byId("call-redial")?.focus();
      const event = pressTab();
      expect(document.activeElement).toBe(closeButton());
      expect(event.defaultPrevented).toBe(true);
      expect(inPanel()).toBe(true);
      expect(hit).toHaveBeenCalledWith(500, 350);
    });

    // 겹쳐 열린 공용 창 둘 — 실제 DOM 순서는 [통화 칸] → [아래 창(설정)] → [위 창(연결)] → [앱 상세창]이다
    const lowerModal = (
      <Modal open onClose={onCloseInner} title="설정">
        <button id="lower-btn" type="button">
          설정 저장
        </button>
      </Modal>
    );
    const PANEL_ATTR = "data-autocall-modal-panel";
    const anyPanelHasFocus = () => panels().some((p) => p.contains(document.activeElement));

    it("(I) 겹쳐 열린 공용 창 둘이 모두 상세창에 가려졌으면 — 가려진 위 창을 건너뛰며 같이 가려진 아래 창(설정)의 단추에도 닿지 않는다", async () => {
      await openCovered(
        <>
          {callBoxTwo}
          {lowerModal}
          {hangUp}
          {appDetail}
        </>,
      );
      // 공용 창 패널마다 표시가 실제 DOM 속성으로 붙는다 — 아래 창을 찾는 길이 이 표시다
      expect(panels().map((p) => p.getAttribute(PANEL_ATTR))).toEqual(["", ""]);
      expect(panels().map((p) => p.getAttribute("aria-modal"))).toEqual(["true", "true"]);

      // 상세창 첫 단추에서 Shift+Tab — 앞 칸은 위 창의 「연결 끊기」이지만, 위 창·아래 창을 모두 건너뛰고 통화 칸 마지막 단추로
      byId("d-first")?.focus();
      const backward = pressTab(true);
      expect(backward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(byId("call-redial"));
      expect(anyPanelHasFocus()).toBe(false);

      // 통화 칸 마지막 단추에서 Tab — 다음 칸은 안 보이는 아래 창의 「닫기」이지만, 두 창을 모두 건너뛰고 상세창 첫 단추로
      const forward = pressTab();
      expect(forward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(byId("d-first"));
      expect(anyPanelHasFocus()).toBe(false);
    });

    it("(J) 비교용 — 아래 창(설정)이 가려지지 않았으면(위 창만 상세창에 가려짐) 그 안의 단추에는 닿는다", async () => {
      // 아래 창만 다른 사각형(상세창과 겹치지 않는 오른쪽 위)에 있고, 그 사각형의 점에서는 아래 창이 가장 위로 보인다
      const LOWER_BOX: Box = { left: 750, top: 100, width: 200, height: 150 };
      await render(
        <>
          {callBoxTwo}
          {lowerModal}
          {hangUp}
          {appDetail}
        </>,
      );
      placeBox(100, 20, (el) => (el === firstPanel() ? LOWER_BOX : undefined));
      const hit = hitStack({
        panel: coveredBy("detail"),
        focus: (x, y) => (inBox(LOWER_BOX, x, y) ? [firstPanel(), backdropOf(firstPanel())] : []),
      });

      // 상세창 첫 단추에서 Shift+Tab — 가려진 위 창은 건너뛰지만 보이는 아래 창의 「설정 저장」에는 닿는다
      byId("d-first")?.focus();
      const backward = pressTab(true);
      expect(backward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(byId("lower-btn"));
      expect(firstPanel().contains(document.activeElement)).toBe(true);
      expect(topPanel().contains(document.activeElement)).toBe(false);
      // 아래 창이 가려졌는지는 그 창의 사각형 가운데 점(750 + 100, 100 + 75)으로 물었다
      expect(hit).toHaveBeenCalledWith(850, 175);

      // 아래 창 마지막 단추에서 Tab — 다음 칸은 가려진 위 창이라 건너뛰고 상세창 첫 단추로
      const forward = pressTab();
      expect(forward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(byId("d-first"));
    });
  });

  it("일부만 덮임— 패널 가운데 점만 토스트가 덮고 나머지 점은 이 창이 먼저면 가려진 것으로 보지 않고 평소대로 가둔다", async () => {
    await openWithApp(<div id="toast">저장했습니다</div>);
    const [centerX, centerY] = PANEL_POINTS[0];
    const hit = hitStack({
      panel: (x, y) => (x === centerX && y === centerY ? [byId("toast"), topPanel(), backdropOf(topPanel())] : [topPanel(), backdropOf(topPanel())]),
    });

    // 공용 창 마지막 단추(푸터)에서 Tab — 막고 첫 요소(닫기)로
    const forward = tabFrom("foot");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    // 가운데 점은 덮였고 둘째 점이 안 덮여 거기서 멈췄다
    expect(hit.mock.calls).toEqual([PANEL_POINTS[0], PANEL_POINTS[1]]);

    // 첫 요소(닫기)에서 Shift+Tab — 막고 맨 끝 요소(푸터)로
    const backward = tabFromEl(closeButton(), true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("통화 칸이 패널 다섯 점을 모두 덮어도 통화 칸은 건너뛰므로 가려진 것으로 보지 않고 평소대로 가둔다", async () => {
    await openWithApp(callBox);
    // [통화 칸 안 요소, 패널, 배경 막] — 통화 칸을 건너뛰면 이 창이 먼저다
    const hit = hitStack({ panel: () => [byId("memo"), topPanel(), backdropOf(topPanel())] });

    const forward = tabFrom("foot");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    const backward = tabFromEl(closeButton(), true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
    // 첫 점(가운데)에서 이미 안 덮인 것으로 나와 누를 때마다 한 점씩만 물었다
    expect(callsOnPanel(hit)).toEqual([PANEL_POINTS[0], PANEL_POINTS[0]]);
  });

  it("겹친 공용 창 — 위 공용 창 B 의 배경 막 아래에 있는 아래 공용 창 A 안 단추의 Tab·Shift+Tab 은 B 안으로 끌어온다", async () => {
    await render(
      <>
        <button id="behind">뒤쪽 오토콜 시작</button>
        <Modal open onClose={onClose} title="아래 공용 창 A" footer={<button id="a-foot">A 푸터</button>}>
          <button id="a-first">A 첫째</button>
        </Modal>
        <Modal open onClose={onCloseInner} title="위 공용 창 B" footer={<button id="b-foot">B 푸터</button>}>
          <button id="b-first">B 첫째</button>
        </Modal>
      </>,
    );
    const [panelA, panelB] = panels();
    // 공용 창 패널이 둘 — 아래 A 와 위 B(나중에 그려짐). 각자 자기 단추를 품고 있다
    expect(panels()).toHaveLength(2);
    expect(panelA.contains(byId("a-first"))).toBe(true);
    expect(panelB.contains(byId("b-first"))).toBe(true);
    // 위 공용 창 B 는 다른 사각형 — 두 공용 창 패널이 서로 다른 사각형을 갖는다
    const boxB: Box = { left: 450, top: 120, width: 360, height: 280 };
    placeBox(100, 20, (el) => (el === panelB ? boxB : undefined));
    // B 패널 점은 [B 패널, B 배경 막](안 가려짐), 초점 점은 [B 배경 막, A 단추, A 패널] — 가장 위가 B 의 배경 막이라 A 는 B 아래다
    const hit = hitStack({
      panelBox: boxB,
      panel: () => [panelB, backdropOf(panelB)],
      focus: () => [backdropOf(panelB), document.activeElement, panelA],
    });
    const closeOfB = panelB.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');

    // A 의 가운데 단추(닫기와 푸터 사이)라 A 안에서는 Tab·Shift+Tab 모두 움직이는 길이지만, A 가 B 의 아래라 B 안 첫 요소·맨 끝 요소로 끌어온다
    const forward = tabFrom("a-first");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeOfB);
    expect(callsOnFocus(hit, boxB)).toEqual([FOCUS_POINT]);

    const backward = tabFrom("a-first", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("b-foot"));
  });

  it("배경 막 아래의 role=alertdialog — 칸 끝이 아닌 단추(ok1)의 Tab 도 막고 공용 창 첫 요소(닫기)로, 끝이 아닌 단추(ok2)의 Shift+Tab 은 맨 끝 요소로 끌어온다", async () => {
    await openWithApp(confirmDialog);
    // [배경 막, 초점 단추, 확인 창] — 가장 위가 이 창의 배경 막이라 확인 창은 이 창 아래다
    hitStack({ focus: () => [backdrop(), document.activeElement, byId("confirm")] });

    const forward = tabFrom("ok1");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    const backward = tabFrom("ok2", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("상관없는 토스트가 뒤쪽 단추 위에 겹쳐도 토스트는 건너뛰고 그 아래 배경 막을 보므로 Tab 은 막고 창 안으로 끌어온다", async () => {
    await openWithApp(<div id="toast">저장했습니다</div>);
    // [토스트, 공용 배경 막, #behind] — 토스트는 뒤쪽 단추와 상관없어 건너뛴다
    const hit = hitStack({ focus: () => [byId("toast"), backdrop(), byId("behind")] });

    const forward = tabFrom("behind");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT]);

    const backward = tabFrom("behind", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("상세창 안 다른 요소(머리 막대)가 먼저 나와도 건너뛰고 초점 요소를 담은 상세창이 나오면 위에 그려진 것으로 보고 막지 않는다", async () => {
    await openWithApp(
      <div id="detail">
        <div id="detail-head">머리 막대</div>
        <input id="d1" aria-label="첫째 칸" />
        <input id="d2" aria-label="둘째 칸" />
        <input id="d3" aria-label="셋째 칸" />
      </div>,
    );
    // [머리 막대(초점 요소와 무관한 형제), 상세창(초점 요소의 조상), 공용 배경 막]
    const hit = hitStack({ focus: () => [byId("detail-head"), byId("detail"), backdrop()] });

    const forward = tabFrom("d2");
    expect(forward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));

    const backward = tabFrom("d2", true);
    expect(backward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
    expect(callsOnFocus(hit)).toEqual([FOCUS_POINT, FOCUS_POINT]);
  });

  it("초점 칸이 화면 위쪽 밖으로 밀렸으면 화면과 겹치는 가장 가까운 바깥 상자(상세창)의 보이는 부분 가운데로 물어 위에 그려진 것으로 본다", async () => {
    await openWithApp(detail);
    // 둘째 칸만 화면 위쪽 밖(top -500, 높이 20), 그 부모 상세창은 화면 아래로 삐져나가는 큰 상자 — 보이는 부분은 가로 600~1000, 세로 56~768(화면 높이)
    const boxD2: Box = { left: 10, top: -500, width: 100, height: 20 };
    const boxDetail: Box = { left: 600, top: 56, width: 400, height: 800 };
    placeBox(100, 20, (el) => (el.id === "d2" ? boxD2 : el.id === "detail" ? boxDetail : undefined));
    // 상세창의 보이는 부분 가운데 — 가로 (600 + 1000) / 2 = 800, 세로 (56 + 768) / 2 = 412
    const visibleCenter: [number, number] = [(600 + 1000) / 2, (56 + window.innerHeight) / 2];
    expect(visibleCenter).toEqual([800, 412]);
    // 그 점의 배열 [상세창, 공용 배경 막] — 가장 위가 초점 요소를 담은 상세창이라 위
    const hit = hitStack({ focus: () => [byId("detail"), backdrop()] });

    const forward = tabFrom("d2");
    expect(forward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));
    expect(document.activeElement).not.toBe(closeButton());
    // 화면 밖인 요소 자신의 가운데 점(60, -490)이 아니라 상세창의 보이는 부분 가운데 점으로 물었다
    expect(callsOnFocus(hit)).toEqual([visibleCenter]);
  });

  it("패키지 입구(index)에서 Modal·MODAL_FREE_FOCUS_ATTR 를 내보낸다 — 공용 창 파일의 것과 같은 값이다", () => {
    expect(EntryModal).toBe(Modal);
    expect(EntryFreeFocusAttr).toBe(MODAL_FREE_FOCUS_ATTR);
    expect(EntryFreeFocusAttr).toBe("data-modal-free-focus");
  });
});
