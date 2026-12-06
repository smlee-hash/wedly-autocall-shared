// @vitest-environment jsdom
// 공용 창(Modal) — Esc 는 이미 다른 곳이 처리한 키면 창을 닫지 않고, Tab 은 창 밖(뒤쪽 화면)으로 나가지 못한다. 창 위에 창이 뜨면 맨 위 창만 키를 받는다.
// 다만 창 밖에 따로 그려진 칸(`data-modal-free-focus` 표시·다른 창(role="dialog")·목록·메뉴) 안에서만 움직이는 Tab 은 건드리지 않고(칸 밖으로 나가려는 Tab 은 창 안으로 돌린다),
// 초점이 창 패널 자체에 있어도 Shift+Tab 은 밖으로 나가지 못한다.
// jsdom 은 화면 배치를 모르므로 보이는 요소 판정(getClientRects)만 보이는 것으로 대신한다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
