// @vitest-environment jsdom
// 창 초점 훅 — 창이 열리면 으뜸 단추로 초점을 옮기고, 닫히면 열기 전에 있던 자리로 돌려준다.
// 글을 치는 중에 창이 저절로 열려도 초점을 빼앗지 않고, 닫을 때도 사용자가 옮긴 초점은 건드리지 않는다.
import { StrictMode, act, useRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTLE_MS, useDialogFocus } from "./use-dialog-focus";

// 시험용 창 — 「확인」이 으뜸 단추다
function Dialog({ enabled = true, name = "확인" }: { enabled?: boolean; name?: string }) {
  const primary = useRef<HTMLButtonElement>(null);
  useDialogFocus(primary, enabled);
  return (
    <div role="dialog">
      <button type="button">취소</button>
      <button type="button" ref={primary}>{name}</button>
    </div>
  );
}

// 으뜸 단추를 아예 달지 않은 창
function DialogWithoutPrimary() {
  const primary = useRef<HTMLButtonElement>(null);
  useDialogFocus(primary);
  return <div role="dialog">내용만 있는 창</div>;
}

let container: HTMLDivElement;
let root: Root;
// 창을 열기 전에 초점이 있던 단추 — React 밖에 둔다(막대의 「오토콜 시작」 자리)
let opener: HTMLButtonElement;

const render = (node: ReactNode) =>
  act(async () => {
    root.render(node);
  });
const closeAll = () => render(null);
const focused = () => document.activeElement;
const buttonOf = (text: string) => Array.from(container.querySelectorAll("button")).find((b) => b.textContent === text);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  opener = document.createElement("button");
  opener.textContent = "오토콜 시작";
  document.body.append(opener);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  opener.focus();
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  opener.remove();
  vi.restoreAllMocks();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe("열릴 때 — 으뜸 단추로 초점을 옮긴다", () => {
  it("단추 위에서 창이 열리면 으뜸 단추로 초점이 옮겨 간다", async () => {
    expect(focused()).toBe(opener);
    await render(<Dialog />);
    expect(focused()).toBe(buttonOf("확인"));
  });

  it("초점을 옮길 때 화면을 움직이지 않는다(preventScroll)", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    await render(<Dialog />);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("켜지 않았으면(enabled 가 거짓) 초점을 옮기지 않는다 — 닫아도 그대로", async () => {
    await render(<Dialog enabled={false} />);
    expect(focused()).toBe(opener);
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("으뜸 단추가 없는 창이어도 깨지지 않는다", async () => {
    await render(<DialogWithoutPrimary />);
    expect(focused()).toBe(opener);
    await closeAll();
    expect(focused()).toBe(opener);
  });
});

describe("글을 치는 중에는 초점을 빼앗지 않는다", () => {
  it.each([
    ["한 줄 입력칸", () => document.createElement("input")],
    ["여러 줄 입력칸", () => document.createElement("textarea")],
    ["고르기 칸", () => document.createElement("select")],
  ])("%s 에 초점이 있으면 창이 열려도 그대로이고, 닫아도 그대로다", async (_name, make) => {
    const field = make();
    document.body.append(field);
    field.focus();
    expect(focused()).toBe(field);

    await render(<Dialog />);
    expect(focused()).toBe(field);
    await closeAll();
    expect(focused()).toBe(field);
    field.remove();
  });

  it("단추 모양 입력칸(button)은 글을 치는 칸이 아니라 초점을 옮긴다", async () => {
    const asButton = document.createElement("input");
    asButton.type = "button";
    document.body.append(asButton);
    asButton.focus();
    await render(<Dialog />);
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(asButton);
    asButton.remove();
  });
});

describe("닫힐 때 — 열기 전에 있던 자리로 돌려준다", () => {
  it("으뜸 단추에 초점이 있는 채 닫히면 열기 전 단추로 돌아간다", async () => {
    await render(<Dialog />);
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("누른 단추가 사라져 초점이 body 로 떨어진 뒤 닫혀도 돌아간다(창 안 단추를 눌러 닫는 길)", async () => {
    await render(<Dialog />);
    // 창 안 다른 단추로 옮겼다가 그 단추가 사라지는 것과 같다 — 초점이 없는 상태
    (focused() as HTMLElement).blur();
    expect(focused()).toBe(document.body);
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("사용자가 창 밖 다른 곳으로 초점을 옮겼으면 닫을 때 건드리지 않는다", async () => {
    const other = document.createElement("button");
    document.body.append(other);
    await render(<Dialog />);
    other.focus();
    await closeAll();
    expect(focused()).toBe(other);
    other.remove();
  });

  it("열기 전 자리가 화면에서 사라졌으면 돌려주지 않고 깨지지도 않는다", async () => {
    await render(<Dialog />);
    opener.remove();
    await closeAll();
    expect(focused()).toBe(document.body);
  });

  it("열기 전에 초점이 어디에도 없었으면(body) 돌려줄 곳이 없다", async () => {
    opener.blur();
    expect(focused()).toBe(document.body);
    await render(<Dialog />);
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(document.body);
  });
});

describe("React 개발 모드(StrictMode)의 열기·닫기·열기에도 열기 전 자리를 잃지 않는다", () => {
  it("StrictMode 로 열어도 으뜸 단추로 옮기고, 닫으면 열기 전 단추로 돌아간다", async () => {
    await render(
      <StrictMode>
        <Dialog />
      </StrictMode>,
    );
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("StrictMode 에서 글 치는 칸에 초점이 있으면 옮기지도 돌려주지도 않는다", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await render(
      <StrictMode>
        <Dialog />
      </StrictMode>,
    );
    expect(focused()).toBe(field);
    await closeAll();
    expect(focused()).toBe(field);
    field.remove();
  });
});

describe("창이 다른 창으로 바뀔 때 — 앞 창이 먼저 돌려주고 뒤 창이 그 자리를 기억한다", () => {
  it("알림 창 → 설정 창으로 한 번에 바뀌고 설정 창을 닫으면 처음 단추로 돌아간다", async () => {
    await render(<Dialog key="alert" name="처음부터 다시 걸기" />);
    expect(focused()).toBe(buttonOf("처음부터 다시 걸기"));

    // 같은 그리기 안에서 앞 창이 사라지고 뒤 창이 생긴다
    await render(<Dialog key="settings" name="설정 저장" />);
    expect(focused()).toBe(buttonOf("설정 저장"));

    await closeAll();
    expect(focused()).toBe(opener);
  });
});

// 0.8.5 — 창이 위에 뜬 앱의 창(상세창·확인 창)에 가려진 채 열렸으면 초점을 옮기지 않는다(닫을 때도 돌려주지 않는다).
// jsdom 은 화면 배치를 모르므로 「요소 크기」(getBoundingClientRect)와 「그 자리에 겹쳐 그려진 것들을 위에서부터」(document.elementsFromPoint)를 흉내 낸다.
// 창 상자(role="dialog")의 바깥 틀(부모 요소)이 「이 창」이다 — 그 안의 것이 먼저 나오면 안 가려진 것, 틀 밖의 것(위에 뜬 상세창)이 먼저 나오면 가려진 것.
describe("위에 뜬 앱의 창에 가려진 채 열리면 초점을 옮기지 않는다(0.8.5)", () => {
  // 으뜸 단추가 든 role="dialog" 상자를 바깥 틀(부모 요소) 안에 둔다 — 틀이 없으면 위에 뜬 창과 이 창을 가를 수 없다
  function FramedDialog() {
    const primary = useRef<HTMLButtonElement>(null);
    useDialogFocus(primary);
    return (
      <div id="frame">
        <div role="dialog" id="box">
          <button type="button">취소</button>
          <button type="button" ref={primary}>확인</button>
        </div>
      </div>
    );
  }

  // 상자의 사각형 — jsdom 기본 화면(window.innerWidth × innerHeight = 1024 × 768) 안에 있다
  const BOX = { left: 300, top: 200, width: 400, height: 300 };
  // 상자 사각형의 다섯 점 — 가운데, 그리고 네 귀퉁이 쪽(가로·세로 1/4·3/4)
  const POINTS: [number, number][] = [
    [500, 350],
    [400, 275],
    [600, 275],
    [400, 425],
    [600, 425],
  ];
  const boxOf = () => document.getElementById("box");
  let detail: HTMLDivElement;

  // document.elementsFromPoint 를 흉내 낸다(jsdom 에는 없다). 겹쳐 그려진 것들은 부를 때마다 pick 으로 정한다(위에서부터)
  function hitStack(pick: (x: number, y: number) => (Element | null)[]) {
    const fn = vi.fn<(x: number, y: number) => Element[]>((x, y) => pick(x, y).filter((el): el is Element => el !== null));
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, writable: true, value: fn });
    return fn;
  }

  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        ({
          left: BOX.left,
          top: BOX.top,
          width: BOX.width,
          height: BOX.height,
          right: BOX.left + BOX.width,
          bottom: BOX.top + BOX.height,
          x: BOX.left,
          y: BOX.top,
          toJSON: () => ({}),
        }) as DOMRect,
    );
    // 위에 뜬 앱의 창(상세창) — 이 창의 바깥 틀 밖에 있다
    detail = document.createElement("div");
    detail.id = "app-detail";
    document.body.append(detail);
  });

  afterEach(() => {
    detail.remove();
    delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  it("상자 다섯 점이 모두 위에 뜬 상세창에 먼저 덮였으면 열 때 초점이 으뜸 단추로 가지 않는다 — 열기 전 단추 그대로", async () => {
    // 어느 점이든 [상세창, 상자] — 가장 위가 이 창 밖의 상세창이다
    const hit = hitStack(() => [detail, boxOf()]);
    expect(focused()).toBe(opener);
    await render(<FramedDialog />);
    expect(focused()).toBe(opener);
    expect(focused()).not.toBe(buttonOf("확인"));
    // 다섯 점을 차례로 물었고 모두 덮여 가려진 것으로 보았다
    expect(hit.mock.calls).toEqual(POINTS);
  });

  it("가려진 채 열렸으면 닫을 때도 건드리지 않는다 — 초점이 body 로 떨어져 있어도 열기 전 단추를 다시 붙잡지 않는다", async () => {
    hitStack(() => [detail, boxOf()]);
    await render(<FramedDialog />);
    expect(focused()).toBe(opener);
    // 안 가려진 창은 초점이 body 로 떨어진 채 닫히면 열기 전 단추로 돌려준다(위 「닫힐 때」 시험) — 가려진 채 열린 창은 돌려주지 않는다
    opener.blur();
    expect(focused()).toBe(document.body);
    await closeAll();
    expect(focused()).toBe(document.body);
    expect(focused()).not.toBe(opener);
  });

  it("같은 조건에서 다섯 점이 안 덮였으면(상자가 먼저) 기존처럼 으뜸 단추로 옮기고 닫으면 열기 전 단추로 돌려준다", async () => {
    // 어느 점이든 [상자, 상세창] — 가장 위가 이 창이다
    const hit = hitStack(() => [boxOf(), detail]);
    expect(focused()).toBe(opener);
    await render(<FramedDialog />);
    expect(focused()).toBe(buttonOf("확인"));
    // 첫 점(가운데)에서 이미 안 덮여 거기서 멈췄다
    expect(hit.mock.calls).toEqual([POINTS[0]]);
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("한두 점만 덮이면(가운데 점만 토스트가 덮음) 가려진 것으로 보지 않고 으뜸 단추로 옮긴다", async () => {
    const [centerX, centerY] = POINTS[0];
    hitStack((x, y) => (x === centerX && y === centerY ? [detail, boxOf()] : [boxOf(), detail]));
    await render(<FramedDialog />);
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(opener);
  });

  it("elementsFromPoint 가 없는 환경(jsdom 기본)에서는 가려졌는지 판정하지 않고 기존처럼 으뜸 단추로 옮긴다", async () => {
    expect(typeof document.elementsFromPoint).toBe("undefined");
    await render(<FramedDialog />);
    expect(focused()).toBe(buttonOf("확인"));
    await closeAll();
    expect(focused()).toBe(opener);
  });
});

describe("앞 단추를 누르던 글쇠가 으뜸 단추까지 누르지 않는다 — 글을 읽기 전에 다시 걸기가 눌리면 고객에게 전화가 간다", () => {
  // 막혔으면 참(브라우저가 단추를 누르지 않는다)
  const pressed = (key: string, repeat = false) => {
    const event = new KeyboardEvent("keydown", { key, repeat, bubbles: true, cancelable: true });
    (focused() as HTMLElement).dispatchEvent(event);
    return event.defaultPrevented;
  };

  it.each(["Enter", " "])("창이 열린 직후의 「%s」는 듣지 않고, 조금 뒤에 새로 누르면 듣는다", async (key) => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    expect(focused()).toBe(buttonOf("확인"));
    now.mockReturnValue(1000 + SETTLE_MS - 1);
    expect(pressed(key)).toBe(true);
    now.mockReturnValue(1000 + SETTLE_MS);
    expect(pressed(key)).toBe(false);
  });

  it("누르고 있는 Enter(되풀이)는 시간이 지나도 듣지 않는다", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    now.mockReturnValue(60_000);
    expect(pressed("Enter", true)).toBe(true);
    expect(pressed("Enter")).toBe(false);
  });

  it("Tab·Escape 는 막지 않고, 마우스 누름도 그대로 듣는다", async () => {
    await render(<Dialog />);
    expect(pressed("Tab")).toBe(false);
    expect(pressed("Escape")).toBe(false);
    const clicked = vi.fn();
    buttonOf("확인")?.addEventListener("click", clicked);
    buttonOf("확인")?.click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("켜지 않은 창의 단추는 막지 않는다", async () => {
    await render(<Dialog enabled={false} />);
    buttonOf("확인")?.focus();
    expect(pressed("Enter")).toBe(false);
  });
});

describe("창이 닫히며 초점이 돌아간 단추에도 같은 보호(되풀이·SETTLE_MS)가 붙는다", () => {
  const pressedOn = (el: HTMLElement, key: string, repeat = false) => {
    const event = new KeyboardEvent("keydown", { key, repeat, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it.each(["Enter", " "])("창이 닫힌 직후 돌아간 단추의 「%s」는 듣지 않고, SETTLE_MS 뒤에 새로 누르면 듣는다", async (key) => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    now.mockReturnValue(2000);
    await closeAll();
    expect(focused()).toBe(opener);

    now.mockReturnValue(2000 + SETTLE_MS - 1);
    expect(pressedOn(opener, key)).toBe(true);
    now.mockReturnValue(2000 + SETTLE_MS);
    expect(pressedOn(opener, key)).toBe(false);
  });

  it("창이 닫힌 뒤에도 누르고 있는 Enter(되풀이)는 시간이 지나도 듣지 않는다", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    now.mockReturnValue(2000);
    await closeAll();
    expect(focused()).toBe(opener);

    now.mockReturnValue(60_000);
    expect(pressedOn(opener, "Enter", true)).toBe(true);
    expect(pressedOn(opener, " ", true)).toBe(true);
    expect(pressedOn(opener, "Enter", false)).toBe(false);
  });

  it("돌아간 단추에서 Tab·Escape 와 마우스 누름은 막지 않는다", async () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    await closeAll();
    expect(focused()).toBe(opener);

    expect(pressedOn(opener, "Tab")).toBe(false);
    expect(pressedOn(opener, "Escape")).toBe(false);
    const clicked = vi.fn();
    opener.addEventListener("click", clicked);
    opener.click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("돌아간 단추에서 초점이 벗어났다(blur) 다시 오면 SETTLE_MS 안이어도 Enter 를 막지 않는다", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog />);
    now.mockReturnValue(2000);
    await closeAll();
    expect(focused()).toBe(opener);

    opener.blur();
    opener.focus();
    now.mockReturnValue(2000 + 100);
    expect(pressedOn(opener, "Enter")).toBe(false);
    expect(pressedOn(opener, "Enter", true)).toBe(false);
  });

  it("알림 창 → 설정 창 → 설정 창 닫기 흐름에서도 처음 단추에 닫기 시점 기준 보호가 붙는다", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog key="alert" name="처음부터 다시 걸기" />);
    now.mockReturnValue(1500);
    await render(<Dialog key="settings" name="내 필터 저장" />);
    now.mockReturnValue(3000);
    await closeAll();
    expect(focused()).toBe(opener);

    now.mockReturnValue(3000 + SETTLE_MS - 1);
    expect(pressedOn(opener, "Enter")).toBe(true);
    now.mockReturnValue(3000 + SETTLE_MS);
    expect(pressedOn(opener, "Enter")).toBe(false);
    expect(pressedOn(opener, "Enter", true)).toBe(true);
  });

  it("StrictMode 에서 열었다 닫아도 돌아간 단추에 보호가 붙고 초점이 벗어나면 떼어진다", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(
      <StrictMode>
        <Dialog />
      </StrictMode>,
    );
    now.mockReturnValue(2000);
    await closeAll();
    expect(focused()).toBe(opener);

    now.mockReturnValue(2000 + SETTLE_MS - 1);
    expect(pressedOn(opener, "Enter")).toBe(true);
    now.mockReturnValue(2000 + SETTLE_MS);
    expect(pressedOn(opener, "Enter")).toBe(false);
    expect(pressedOn(opener, "Enter", true)).toBe(true);
  });

  it("켜지 않은 창(enabled=false)은 닫을 때 단추에 보호를 붙이지 않는다", async () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    await render(<Dialog enabled={false} />);
    await closeAll();
    expect(focused()).toBe(opener);
    expect(pressedOn(opener, "Enter")).toBe(false);
    expect(pressedOn(opener, "Enter", true)).toBe(false);
  });
});
