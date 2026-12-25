// @vitest-environment jsdom
// NO.1090 한 바퀴 끝 알림 창 — 모두 오늘 건 번호이고 다시 걸 수 있으면(onRedial 이 있으면) 「처음부터 다시 걸기」(내일부터) 대신 다시 걸기 단추를 낸다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallRoundDialog, ROUND_DIALOG_REDIAL_LABEL, ROUND_DIALOG_REDIAL_NOTE, ROUND_DIALOG_TODAY_NOTE } from "./AutocallRoundDialog";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

const onRestart = vi.fn(() => Promise.resolve({ ok: true as const, data: { started: true } }));

async function show(onRedial?: () => void) {
  await act(async () => {
    root.render(
      <AutocallRoundDialog
        caption="1차 DB 탭"
        chips={[]}
        round={{ done: true, called: 17, allToday: true }}
        busy={false}
        onRestart={onRestart}
        onNewFilter={vi.fn()}
        onClose={vi.fn()}
        onRedial={onRedial}
      />,
    );
  });
}

const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("한 바퀴 끝 알림 창 — 오늘 건 번호 다시 걸기(NO.1090)", () => {
  it("다시 걸 수 있으면 다시 걸기 단추가 있고 누르면 onRedial 만 부른다", async () => {
    const onRedial = vi.fn();
    await show(onRedial);
    expect(button("처음부터 다시 걸기")).toBeUndefined();
    expect(container.textContent).toContain(ROUND_DIALOG_REDIAL_NOTE);
    expect(container.textContent).not.toContain(ROUND_DIALOG_TODAY_NOTE);
    await act(async () => {
      button(ROUND_DIALOG_REDIAL_LABEL)?.click();
    });
    expect(onRedial).toHaveBeenCalledTimes(1);
    expect(onRestart).not.toHaveBeenCalled();
  });

  it("다시 걸 수 없으면(옛 서버·횟수 소진) 원래 글과 「처음부터 다시 걸기」 그대로", async () => {
    await show();
    expect(button("처음부터 다시 걸기")?.disabled).toBe(false);
    expect(button(ROUND_DIALOG_REDIAL_LABEL)).toBeUndefined();
    expect(container.textContent).toContain(ROUND_DIALOG_TODAY_NOTE);
  });
});
