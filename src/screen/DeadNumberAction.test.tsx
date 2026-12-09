// @vitest-environment jsdom
// 0.9.3 「결번 — 저장하고 다음 번호」 단추의 늦은 누름 막기 — 단추가 처음 그려지거나 시도(attemptId)가 바뀌면 DEAD_NUMBER_ARM_MS(1.5초) 동안 눌러도 보내지 않는다.
// 2초 폴링으로 번호가 바뀐 직후, 앞 업체를 결번으로 저장하려던 손이 다음 업체의 새 단추를 눌러 정상 번호가 결번이 되는 일을 막는다.
// 시간은 가짜 타이머로 흘린다. 같은 인스턴스를 재사용해 attemptId 만 바꿔 다시 그려도(key 없이) 안전해야 한다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeadNumberAction } from "./DeadNumberAction";
import { DEAD_NUMBER_ARM_MS, DEAD_NUMBER_LABEL, DEAD_NUMBER_MARKED_LABEL, type DeadNumberView } from "./dead-number";

type MarkFn = (attemptId: string) => Promise<boolean>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

const view = (attemptId: string, marked = false): DeadNumberView => ({ attemptId, marked });

function render(v: DeadNumberView, onMark: MarkFn) {
  return act(async () => {
    root.render(<DeadNumberAction view={v} onMark={onMark} />);
  });
}

const button = (): HTMLButtonElement => {
  const found = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === DEAD_NUMBER_LABEL);
  if (found === undefined) throw new Error("결번 단추를 찾지 못했습니다");
  return found;
};

const press = () =>
  act(async () => {
    button().click();
  });

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("DeadNumberAction — 그린 직후 누름 막기", () => {
  it("처음 그린 직후에는 단추가 막혀 있고 눌러도 onMark 를 부르지 않는다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(true);
    await render(view("a1"), onMark);
    expect(button().disabled).toBe(true);
    await press();
    expect(onMark).not.toHaveBeenCalled();
  });

  it("DEAD_NUMBER_ARM_MS 직전까지 막히고, 시간이 되면 풀려 눌린다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(true);
    await render(view("a1"), onMark);
    await wait(DEAD_NUMBER_ARM_MS - 1);
    expect(button().disabled).toBe(true);
    await press();
    expect(onMark).not.toHaveBeenCalled();

    await wait(1);
    expect(button().disabled).toBe(false);
    await press();
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(onMark).toHaveBeenCalledWith("a1");
  });

  it("같은 인스턴스에서 attemptId 만 바꿔 다시 그리면 다시 막히고, 새 시간이 지나야 새 시도로 보낸다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(true);
    await render(view("a1"), onMark);
    await wait(DEAD_NUMBER_ARM_MS);
    expect(button().disabled).toBe(false);

    // 폴링으로 번호가 바뀐 직후 — 같은 인스턴스가 재사용돼도(key 없이) 낡은 누름이 새 시도를 저장하지 않는다
    await render(view("a2"), onMark);
    expect(button().disabled).toBe(true);
    await press();
    expect(onMark).not.toHaveBeenCalled();

    await wait(DEAD_NUMBER_ARM_MS - 1);
    expect(button().disabled).toBe(true);
    await wait(1);
    expect(button().disabled).toBe(false);
    await press();
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(onMark).toHaveBeenCalledWith("a2");
  });

  it("시도가 바뀌어도 앞 시도의 남은 시간이 새 시도를 일찍 풀지 않는다 — 시간은 바뀐 때부터 다시 센다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(true);
    await render(view("a1"), onMark);
    await wait(1000);
    await render(view("a2"), onMark);
    // a1 의 타이머가 살아 있었다면 여기서 풀린다
    await wait(DEAD_NUMBER_ARM_MS - 1000 + 1);
    expect(button().disabled).toBe(true);
    await wait(DEAD_NUMBER_ARM_MS);
    expect(button().disabled).toBe(false);
  });

  it("성공한 시도는 계속 잠기고(두 번 보내지 않음), 다음 시도로 바뀌면 새 시도 기준으로 다시 눌린다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(true);
    await render(view("a1"), onMark);
    await wait(DEAD_NUMBER_ARM_MS);
    await act(async () => {
      button().click();
      button().click();
    });
    expect(onMark).toHaveBeenCalledTimes(1);
    // 저장 성공 뒤 같은 시도는 시간이 아무리 지나도 다시 못 보낸다
    expect(button().disabled).toBe(true);
    await wait(DEAD_NUMBER_ARM_MS * 3);
    await press();
    expect(onMark).toHaveBeenCalledTimes(1);

    // 다음 시도 — 잠금·보내는 중 표시를 새 시도 기준으로 다시 맞춘다
    await render(view("a2"), onMark);
    expect(button().disabled).toBe(true);
    await wait(DEAD_NUMBER_ARM_MS);
    expect(button().disabled).toBe(false);
    await press();
    expect(onMark).toHaveBeenCalledTimes(2);
    expect(onMark).toHaveBeenLastCalledWith("a2");
  });

  it("앞 시도의 저장 답이 아직 안 온 채 시도가 바뀌어도 새 시도는 보내는 중으로 보이지 않고, 앞 시도의 늦은 답이 새 시도를 건드리지 않는다", async () => {
    let finishFirst: (saved: boolean) => void = () => undefined;
    const onMark = vi.fn<MarkFn>().mockImplementation(
      (attemptId) =>
        attemptId === "a1"
          ? new Promise<boolean>((resolve) => {
              finishFirst = resolve;
            })
          : Promise.resolve(true),
    );
    await render(view("a1"), onMark);
    await wait(DEAD_NUMBER_ARM_MS);
    await press();
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(button().disabled).toBe(true);

    await render(view("a2"), onMark);
    await wait(DEAD_NUMBER_ARM_MS);
    // a1 의 답이 아직 없어도 a2 는 풀려 있다
    expect(button().disabled).toBe(false);
    await act(async () => {
      finishFirst(true);
    });
    expect(button().disabled).toBe(false);
    await press();
    expect(onMark).toHaveBeenCalledTimes(2);
    expect(onMark).toHaveBeenLastCalledWith("a2");
  });

  it("저장에 실패하면(false) 같은 시도에서 다시 눌린다 — 이미 풀린 시간은 다시 세지 않는다", async () => {
    const onMark = vi.fn<MarkFn>().mockResolvedValue(false);
    await render(view("a1"), onMark);
    await wait(DEAD_NUMBER_ARM_MS);
    await press();
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(button().disabled).toBe(false);
    await press();
    expect(onMark).toHaveBeenCalledTimes(2);
  });

  it("이미 저장했으면(marked) 단추 대신 「결번 저장함 · 끊는 중」만 보인다", async () => {
    const onMark = vi.fn<MarkFn>();
    await render(view("a1", true), onMark);
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe(DEAD_NUMBER_MARKED_LABEL);
    await wait(DEAD_NUMBER_ARM_MS * 2);
    expect(onMark).not.toHaveBeenCalled();
  });

  it("타이머는 정리 함수로 지운다 — 풀리기 전에 사라지면 남는 타이머가 없다", async () => {
    const onMark = vi.fn<MarkFn>();
    await render(view("a1"), onMark);
    expect(vi.getTimerCount()).toBe(1);
    await render(view("a2"), onMark);
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => {
      root.unmount();
    });
    expect(vi.getTimerCount()).toBe(0);
    // afterEach 의 unmount 가 다시 불리지 않게 새 뿌리를 만든다
    root = createRoot(container);
  });
});
