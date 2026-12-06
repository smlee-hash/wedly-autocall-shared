// @vitest-environment jsdom
// 공용 창(Modal) — Esc 는 이미 다른 곳이 처리한 키면 창을 닫지 않고, Tab 은 창 밖(뒤쪽 화면)으로 나가지 못한다. 창 위에 창이 뜨면 맨 위 창만 키를 받는다.
// 다만 창 밖에 따로 그려진 칸(`data-modal-free-focus` 표시·다른 창(role="dialog")·목록·메뉴) 안에서만 움직이는 Tab 은 건드리지 않고(칸 밖으로 나가려는 Tab 은 창 안으로 돌린다),
// 초점이 창 패널 자체에 있어도 Shift+Tab 은 밖으로 나가지 못한다.
// jsdom 은 화면 배치를 모르므로 보이는 요소 판정(getClientRects)만 보이는 것으로 대신한다.
// 0.8.5: 이 창보다 위에 그려진 앱의 창(상세창·확인 창) 안의 초점은 끌어오지 않는다 — 맨 아래 describe 가 elementsFromPoint·getBoundingClientRect 를 흉내 내어 본다.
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

// 0.8.5 — 앱의 창(표시 없는 상세창·확인 창)이 이 창보다 위에 그려져 있으면 그 안의 초점은 끌어오지 않는다.
// jsdom 은 화면 배치를 모르므로 두 가지를 흉내 낸다 — 「그 자리에 겹쳐 그려진 것들을 위에서부터」(document.elementsFromPoint)와 「요소 크기」(getBoundingClientRect).
// 배열을 앞에서부터 보아 — 이 창(배경 막 포함) 안의 것이 먼저면 이 창 아래(끌어옴), 통화 칸·목록·메뉴는 건너뛰고, 그 밖의 것이 먼저면 이 창보다 위(손대지 않음), 배열이 끝나면 이 창 아래로 본다.
describe("Tab — 이 창보다 위에 그려진 창 안의 초점은 끌어오지 않는다(0.8.5)", () => {
  const closeButton = () => document.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
  // 공용 창의 배경 막 — 패널의 형제로 화면 전체를 덮어 뒤쪽 화면을 가린다
  const backdrop = () => document.querySelector<HTMLElement>('.absolute.inset-0[aria-hidden="true"]');

  // 모든 요소가 (10, 10)에서 시작하는 이 크기의 사각형을 갖는다 — 가운데 점은 (10 + 가로/2, 10 + 세로/2)
  function placeBox(width: number, height: number) {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ left: 10, top: 10, width, height, right: 10 + width, bottom: 10 + height, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect,
    );
  }

  // document.elementsFromPoint 를 흉내 낸다(jsdom 에는 없다). 겹쳐 그려진 것들은 부를 때마다 pick 으로 정한다(위에서부터)
  function hitStack(pick: () => (Element | null)[]) {
    const fn = vi.fn<(x: number, y: number) => Element[]>(() => pick().filter((el): el is Element => el !== null));
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, writable: true, value: fn });
    return fn;
  }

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
  function tabFrom(id: string, shiftKey = false) {
    const el = byId(id);
    el?.focus();
    return key(el ?? document, "Tab", { shiftKey });
  }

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

  // 오토콜 통화 칸 — 어느 창보다도 위에 뜨는 칸(data-modal-free-focus). 그 안의 요소 하나(#memo)가 그림 위에 걸친다
  const callBox = (
    <div id="call-box" data-modal-free-focus="">
      <textarea id="memo" aria-label="메모" />
      <button id="save">저장</button>
    </div>
  );

  it("표시 없는 앱 상세창이 위에 그려졌으면 첫 칸 Shift+Tab·가운데 Tab·끝 칸 Tab 모두 막지 않고 초점도 그대로다", async () => {
    await openWithApp(detail);
    // [초점 요소, 상세창 div, 공용 배경 막]
    const hit = hitStack(stackedUnder("detail"));

    const first = tabFrom("d1", true);
    expect(first.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d1"));

    const middle = tabFrom("d2");
    expect(middle.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));

    const last = tabFrom("d3");
    expect(last.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d3"));

    // 공용 창의 닫기 단추·푸터 단추로 끌려가지 않았고, 그림 위치는 초점 요소 사각형의 가운데 점(10 + 50, 10 + 10)으로 물었다
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
    expect(hit).toHaveBeenCalledTimes(3);
    expect(hit).toHaveBeenLastCalledWith(60, 20);
  });

  it("role=alertdialog 확인 창이 위에 그려졌으면 안에서 움직이는 Tab 도, 밖으로 나가는 쪽 Tab 도 막지 않는다", async () => {
    await openWithApp(confirmDialog);
    // [초점 단추, alertdialog div, 공용 배경 막]
    hitStack(stackedUnder("confirm"));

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
    const hit = hitStack(() => [backdrop(), byId("behind")]);
    expect(backdrop()?.getAttribute("aria-hidden")).toBe("true");

    const forward = tabFrom("behind");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));
    expect(hit).toHaveBeenCalledTimes(1);

    // Shift+Tab 으로 들어오면 창 안 맨 끝 요소(푸터 단추)로 간다
    const backward = tabFrom("behind", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
  });

  it("뒤쪽 화면 단추를 통화 칸이 덮어도 통화 칸은 건너뛰고 그 아래 배경 막을 보므로 Tab 은 막고 창 안 첫 요소로 끌어온다", async () => {
    await openWithApp(callBox);
    // [통화 칸 안 요소, 공용 배경 막, #behind]
    const hit = hitStack(() => [byId("memo"), backdrop(), byId("behind")]);

    const forward = tabFrom("behind");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("behind"));
    expect(hit).toHaveBeenCalledTimes(1);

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
    const hit = hitStack(() => [byId("memo"), document.activeElement, backdrop()]);

    const forward = tabFrom("d2");
    expect(forward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d2"));

    const backward = tabFrom("d1", true);
    expect(backward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("d1"));
    expect(document.activeElement).not.toBe(closeButton());
    expect(document.activeElement).not.toBe(byId("foot"));
    expect(hit).toHaveBeenCalledTimes(2);
  });

  it("겹쳐 그려진 것이 통화 칸 안 요소뿐이고 배열이 끝나면 이 창 아래로 본다 — 뒤쪽 단추의 Tab 은 막고 창 안으로 끌어온다", async () => {
    await openWithApp(callBox);
    hitStack(() => [byId("memo"), byId("save")]);

    const event = tabFrom("behind");
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());
  });

  it("data-modal-free-focus 칸은 위에 그려졌어도 0.8.4 그대로다 — 안에서 움직이는 Tab 은 두고, 맨 끝에서 나가는 Tab 은 막아 창 안 첫 요소로 돌린다", async () => {
    await openWithApp(callBox);
    // [초점 요소, 통화 칸, 공용 배경 막] — 통화 칸 자체의 초점은 위 그림 판정을 거치지 않는다
    const hit = hitStack(stackedUnder("call-box"));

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
    expect(hit).toHaveBeenCalledTimes(0);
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
    placeBox(width, height);
    // 그림을 물으면 상세창이 위라고 답하는 모양이어도, 크기가 0 이면 묻지도 않는다
    const hit = hitStack(stackedUnder("detail"));

    const forward = tabFrom("d3");
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    const backward = tabFrom("d1", true);
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("foot"));
    expect(hit).toHaveBeenCalledTimes(0);
  });

  it("패키지 입구(index)에서 Modal·MODAL_FREE_FOCUS_ATTR 를 내보낸다 — 공용 창 파일의 것과 같은 값이다", () => {
    expect(EntryModal).toBe(Modal);
    expect(EntryFreeFocusAttr).toBe(MODAL_FREE_FOCUS_ATTR);
    expect(EntryFreeFocusAttr).toBe("data-modal-free-focus");
  });
});
