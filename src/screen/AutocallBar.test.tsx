// @vitest-environment jsdom
// 막대(AutocallBar)를 서버 없이 직접 그려 본다 — 빠지는 번호 접기(0개 줄 숨김·합 0 글·진한 줄), 다시 걸기 뒤 접기 닫힘, 오른쪽 묶음 반응형 클래스, 시작/멈춤 단추 요소.
// 서버와 이어진 흐름(다시 걸기 → 접기 닫힘)은 AutocallWorkspace.round-done.test.tsx 가 본다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutocallBar, type AutocallBarView } from "./AutocallBar";
import type { AutocallPreview, AutocallScreenState } from "./autocall-view";

const RUN = { id: "r1", listId: "", listLabel: "경정청구", filterCount: 2, status: "running", startedAt: "2026-12-03T00:50:00.000Z" };

function makeState(over: Partial<AutocallScreenState> = {}): AutocallScreenState {
  return {
    device: { model: "SM-M536S", appVersion: "1.3.0", dialerRole: true, lastSeenAt: "2026-12-03T00:59:57.000Z", online: true },
    run: null,
    current: null,
    pendingResult: null,
    today: { totals: { calls: 0, connected: 0, noAnswer: 0, spentSec: 0 }, rows: [] },
    settings: { ringTimeoutSec: 25, retryMax: 2, retryGapDays: 1, hours: { start: "09:00", end: "19:00" }, excludeStatuses: [], targetFilters: [] },
    withinHours: true,
    lists: [],
    lastStop: null,
    serverNow: "2026-12-03T01:00:00.000Z",
    canEditSettings: false,
    statusOptions: [],
    myFilter: { filters: [], updatedAt: null, updatedByName: "" },
    ...over,
  };
}

type BarProps = Parameters<typeof AutocallBar>[0];

// 막대에 주는 값 — 시험이 필요한 칸만 바꾼다
function barProps(over: Partial<BarProps> = {}): BarProps {
  return {
    state: makeState(),
    loadError: "",
    tabLabel: "경정청구",
    filterCount: 2,
    targetCount: 0,
    targetEmpty: false,
    tabOk: true,
    callable: 30,
    skipped: {} as AutocallPreview["skipped"],
    busy: { start: false, stop: false },
    onStart: () => Promise.resolve({ ok: true, data: null }),
    onStop: () => Promise.resolve({ ok: true, data: null }),
    onOpenDialog: vi.fn(),
    ...over,
  };
}

let container: HTMLDivElement;
let root: Root;

const draw = (props: BarProps) =>
  act(async () => {
    root.render(<AutocallBar {...props} />);
  });
const click = (el: Element | undefined | null) =>
  act(async () => {
    (el as HTMLElement).click();
  });
const findButton = (text: string): HTMLButtonElement | undefined =>
  Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === text || b.textContent?.trim().startsWith(text));
const skipList = () => container.querySelector("ul");
const skipItems = () => Array.from(container.querySelectorAll("ul li"));
const skipTextOf = () => skipItems().map((li) => li.textContent);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe("빠지는 번호 접기 — 0개 줄은 숨기고 합이 0 이면 글 한 줄", () => {
  it("미리 세기 길: 걸린 번호가 있는 줄만 보인다", async () => {
    await draw(barProps({ skipped: { refused: 2, status: 0, "dead-number": 0, duplicate: 0, "round-called": 0 } as AutocallPreview["skipped"] }));
    await click(findButton("빠지는 번호 2개"));
    expect(skipTextOf()).toEqual(["수신거부2"]);
  });

  it("미리 세기 길: 합이 0 이면 barView 가 없어도 「빠지는 번호가 없습니다」 한 줄", async () => {
    await draw(barProps({ skipped: {} as AutocallPreview["skipped"] }));
    await click(findButton("빠지는 번호 0개"));
    expect(skipTextOf()).toEqual(["빠지는 번호가 없습니다"]);
  });

  it("barView 길: 합이 0 이면 같은 글 한 줄", async () => {
    const barView: AutocallBarView = { callable: 5, skipRows: [{ key: "refused", label: "수신거부", count: 0 }] };
    await draw(barProps({ barView }));
    await click(findButton("빠지는 번호 0개"));
    expect(skipTextOf()).toEqual(["빠지는 번호가 없습니다"]);
  });

  it("미리 세기 길: 이번 바퀴에 이미 건 번호 줄은 진한 남색, 다른 줄은 보통 회색이다", async () => {
    await draw(barProps({ skipped: { "round-called": 5, refused: 2 } as AutocallPreview["skipped"] }));
    await click(findButton("빠지는 번호 7개"));
    const [round, refused] = skipItems();
    expect(round.textContent).toContain("이번 바퀴에 이미 건 번호");
    expect(round.className).toContain("text-wedly-navy");
    expect(round.className).not.toContain("text-wedly-t2");
    expect(refused.textContent).toContain("수신거부");
    expect(refused.className).toContain("text-wedly-t2");
    expect(refused.className).not.toContain("text-wedly-navy");
  });

  it("barView 길: 열쇠가 round-called 인 줄만 진한 남색이다", async () => {
    const barView: AutocallBarView = {
      callable: 5,
      skipRows: [
        { key: "round-called", label: "이번 바퀴에 이미 건 번호", count: 3 },
        { key: "region", label: "지역이 달라 빠짐", count: 4 },
      ],
    };
    await draw(barProps({ barView }));
    await click(findButton("빠지는 번호 7개"));
    const [round, region] = skipItems();
    expect(round.className).toContain("text-wedly-navy");
    expect(region.className).toContain("text-wedly-t2");
    expect(region.className).not.toContain("text-wedly-navy");
  });
});

describe("다시 걸기 번호(restartSeq)가 바뀌면 빠지는 번호 접기가 닫힌다", () => {
  const withRows = (over: Partial<BarProps> = {}) => barProps({ skipped: { refused: 2 } as AutocallPreview["skipped"], ...over });

  it("번호가 바뀌면 열려 있던 접기가 닫히고, 다시 눌러 열 수 있다", async () => {
    await draw(withRows({ restartSeq: 0 }));
    await click(findButton("빠지는 번호 2개"));
    expect(skipList()?.tagName).toBe("UL");

    await draw(withRows({ restartSeq: 1 }));
    expect(skipList()).toBeNull();
    expect(findButton("빠지는 번호 2개")?.getAttribute("aria-expanded")).toBe("false");

    await click(findButton("빠지는 번호 2개"));
    expect(skipList()?.tagName).toBe("UL");
  });

  it("번호가 그대로면 다시 그려도 열린 채다", async () => {
    await draw(withRows({ restartSeq: 3 }));
    await click(findButton("빠지는 번호 2개"));
    await draw(withRows({ restartSeq: 3 }));
    expect(skipList()?.tagName).toBe("UL");
  });

  it("번호를 안 주는 화면은 늘 0 으로 보고 닫지 않는다", async () => {
    await draw(withRows());
    await click(findButton("빠지는 번호 2개"));
    await draw(withRows());
    expect(skipList()?.tagName).toBe("UL");
  });

  it("막대가 잠깐 비어 있는 사이(상태 읽는 중)에 번호가 바뀌어도 다시 나타날 때 닫혀 있다", async () => {
    await draw(withRows({ restartSeq: 0 }));
    await click(findButton("빠지는 번호 2개"));
    expect(skipList()?.tagName).toBe("UL");

    await draw(withRows({ state: null, restartSeq: 1 }));
    expect(container.querySelector('[role="region"]')).toBeNull();
    await draw(withRows({ restartSeq: 1 }));
    expect(skipList()).toBeNull();
  });
});

describe("오른쪽 묶음·시작/멈춤 단추", () => {
  it("오른쪽 묶음은 넓으면 오른쪽 끝(ml-auto), 641px 미만이면 왼쪽부터(ml-0·justify-start)", async () => {
    await draw(barProps());
    const group = container.querySelector(".ml-auto");
    const classes = group?.className.split(/\s+/) ?? [];
    expect(classes).toEqual(expect.arrayContaining(["ml-auto", "flex", "flex-wrap", "items-center", "justify-end", "gap-2.5", "max-[641px]:ml-0", "max-[641px]:justify-start"]));
    // 「오토콜 시작」은 이 묶음 안에 있다
    expect(group?.textContent).toContain("오토콜 시작");
  });

  it("도는 동안의 「멈춤」은 「오토콜 시작」과 다른 요소다 — 창이 닫히며 초점을 돌려줄 때 같은 요소가 멈춤으로 바뀌어 초점을 받지 않게", async () => {
    await draw(barProps());
    const start = findButton("오토콜 시작");
    expect(start?.textContent).toContain("오토콜 시작");

    await draw(barProps({ state: makeState({ run: RUN }) }));
    const stop = findButton("■ 멈춤");
    expect(stop?.textContent).toContain("멈춤");
    expect(stop).not.toBe(start);
    // 옛 시작 단추 요소는 화면에서 빠졌다
    expect(start?.isConnected).toBe(false);

    // 멈추면 새 시작 단추로 돌아온다
    await draw(barProps());
    expect(findButton("오토콜 시작")).not.toBe(stop);
  });

  it("안내 글이 비어 있을 때도 aria-live=\"polite\" 칸을 유지하고, 안내 글·오류가 생기면 같은 요소의 글만 바뀐다", async () => {
    await draw(barProps({ callable: 30 }));
    const live = container.querySelector('[aria-live="polite"]');
    expect(live?.tagName).toBe("SPAN");
    expect(live?.getAttribute("aria-live")).toBe("polite");
    expect(live?.textContent).toBe("");
    // 빈 상태에서는 화면 공간을 차지하지 않도록 숨김(sr-only — display:none 이 아니라 화면 낭독기가 변화를 감지한다)
    expect(live?.className).toContain("sr-only");
    expect(live?.className).not.toContain("hidden");

    // 걸 수 있는 번호 0개 안내로 바뀐다 — 같은 DOM 요소 유지
    await draw(barProps({ callable: 0 }));
    const liveWithNote = container.querySelector('[aria-live="polite"]');
    expect(liveWithNote).toBe(live);
    expect(liveWithNote?.textContent).toBe("이 목록에는 지금 걸 수 있는 번호가 없습니다");
    expect(liveWithNote?.className).toContain("text-wedly-t2");
    expect(liveWithNote?.className).not.toContain("sr-only");

    // 시작 실패 오류가 뜬다 — 같은 DOM 요소에 빨간 글
    await draw(barProps({ callable: 30, onStart: () => Promise.resolve({ ok: false, message: "서버 오류입니다." }) }));
    await click(findButton("오토콜 시작"));
    const liveWithError = container.querySelector('[aria-live="polite"]');
    expect(liveWithError).toBe(live);
    expect(liveWithError?.textContent).toBe("서버 오류입니다.");
    expect(liveWithError?.className).toContain("text-wedly-red-ink");
    expect(liveWithError?.className).not.toContain("sr-only");

    // 다시 빈 상태로 돌아오면 같은 DOM 요소가 빈 sr-only 로 유지된다
    await draw(barProps({ callable: 30, onStart: () => Promise.resolve({ ok: true, data: null }) }));
    await click(findButton("오토콜 시작"));
    const liveEmptyAgain = container.querySelector('[aria-live="polite"]');
    expect(liveEmptyAgain).toBe(live);
    expect(liveEmptyAgain?.textContent).toBe("");
    expect(liveEmptyAgain?.className).toContain("sr-only");
  });
});
