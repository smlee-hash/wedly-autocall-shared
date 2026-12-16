// @vitest-environment jsdom
// NO.998 useCallVisitTimes — 훅을 실제로 띄워 경합·창 닫힘·판 바뀜·다시 열기를 본다(소스 글자 대조로는 못 잡는 동작).
//  · 주소가 바뀐 뒤 늦게 온 옛 주소 답은 새 주소에 쓰지 않는다.
//  · 실패 뒤 3초 쉬는 사이 창이 닫히면 다시 묻지 않는다.
//  · 판이 바뀐 뒤 다시 묻기가 두 번 실패하면 이전 답을 두되 「오래됨」 표시를 붙인다.
//  · 실패를 보인 뒤 창을 닫았다 다시 열면, 다시 묻는 동안 「실패」가 아니라 「불러오는 중」이다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VISIT_TIMES_RETRY_MS } from "./schedule-validation";
import { useCallVisitTimes } from "./use-time-notice";

const CHECK_URL = "/api/primary-db/autocall-target/schedule-check";
const ICHEON = "경기 이천시 부발읍 1";
const ANSEONG = "경기 안성시 공도읍 1";

type Reply = { ids: string[]; region: string | null } | "fail";

interface PendingCall {
  address: string;
  reply: (r: Reply) => void;
}

let pending: PendingCall[];
let seen: unknown;
let container: HTMLDivElement;
let root: Root;

function Probe(props: { active: boolean; address: string; version: number | null }) {
  seen = useCallVisitTimes(props.active, props.address, props.version, CHECK_URL);
  return null;
}

/** 요청마다 시험이 손으로 답을 정하는 가짜 fetch — 검사 통로가 읽는 ok·json 만 흉내 낸다. */
function installFetch() {
  pending = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: { body?: unknown }) => {
      const body = JSON.parse(String(init.body)) as { businessAddress: string };
      return new Promise((resolve) => {
        pending.push({
          address: body.businessAddress,
          reply: (r) =>
            resolve(
              r === "fail"
                ? { ok: false, json: async () => null }
                : { ok: true, json: async () => ({ success: true, data: { matchedItemIds: r.ids, region: r.region } }) },
            ),
        });
      });
    }),
  );
}

const callCount = () => (globalThis.fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;

async function flush() {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

async function show(props: { active: boolean; address: string; version: number | null }) {
  await act(async () => {
    root.render(<Probe {...props} />);
    await flush();
  });
}

/** address 로 들어온 가장 오래된 요청에 답한다. */
async function reply(address: string, r: Reply) {
  const index = pending.findIndex((p) => p.address === address);
  expect(index).toBeGreaterThanOrEqual(0);
  const [call] = pending.splice(index, 1);
  await act(async () => {
    call?.reply(r);
    await flush();
  });
}

async function waitRetry() {
  await act(async () => {
    vi.advanceTimersByTime(VISIT_TIMES_RETRY_MS);
    await flush();
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  installFetch();
  seen = "not-rendered";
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
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe("useCallVisitTimes — 실제로 띄워 본 동작(NO.998)", () => {
  it("창이 닫혀 있으면 묻지 않고 undefined", async () => {
    await show({ active: false, address: ICHEON, version: 1 });
    expect(callCount()).toBe(0);
    expect(seen).toBeUndefined();
  });

  it("같은 주소·같은 판으로 다시 그려도(상태 폴링) 다시 묻지 않는다", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, { ids: ["a"], region: "경기 이천시" });
    await show({ active: true, address: ICHEON, version: 1 });
    await show({ active: true, address: ` ${ICHEON} `, version: 1 });
    expect(callCount()).toBe(1);
    expect(seen).toEqual({ matchedItemIds: ["a"], region: "경기 이천시" });
  });

  it("주소가 바뀐 뒤 늦게 온 옛 주소 답은 새 주소에 쓰지 않는다", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await show({ active: true, address: ANSEONG, version: 1 });
    expect(callCount()).toBe(2);
    expect(seen).toBeUndefined();
    await reply(ANSEONG, { ids: ["b"], region: "경기 안성시" });
    expect(seen).toEqual({ matchedItemIds: ["b"], region: "경기 안성시" });
    await reply(ICHEON, { ids: ["a"], region: "경기 이천시" });
    expect(seen).toEqual({ matchedItemIds: ["b"], region: "경기 안성시" });
  });

  it("실패 뒤 3초 쉬는 사이 창이 닫히면 다시 묻지 않는다", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, "fail");
    await show({ active: false, address: ICHEON, version: 1 });
    await waitRetry();
    expect(callCount()).toBe(1);
    expect(seen).toBeUndefined();
  });

  it("실패하면 3초 뒤 한 번만 다시 묻고, 두 번째도 실패하면 null(불러오지 못함)", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, "fail");
    expect(seen).toBeUndefined();
    await waitRetry();
    expect(callCount()).toBe(2);
    await reply(ICHEON, "fail");
    expect(seen).toBeNull();
    await waitRetry();
    expect(callCount()).toBe(2);
  });

  it("판이 바뀐 뒤 다시 묻기가 두 번 실패하면 이전 답을 두되 오래됨(stale) 표시 — 다음 판에서 성공하면 표시가 사라진다", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, { ids: ["a"], region: "경기 이천시" });
    await show({ active: true, address: ICHEON, version: 2 });
    expect(callCount()).toBe(2);
    // 다시 묻는 동안은 이전 답 그대로(표시 없음)
    expect(seen).toEqual({ matchedItemIds: ["a"], region: "경기 이천시" });
    await reply(ICHEON, "fail");
    await waitRetry();
    await reply(ICHEON, "fail");
    expect(seen).toEqual({ matchedItemIds: ["a"], region: "경기 이천시", stale: true });
    await show({ active: true, address: ICHEON, version: 3 });
    await reply(ICHEON, { ids: ["a", "b"], region: "경기 이천시" });
    expect(seen).toEqual({ matchedItemIds: ["a", "b"], region: "경기 이천시" });
  });

  it("실패를 보인 뒤 창을 닫았다 다시 열면, 다시 묻는 동안 「실패」가 아니라 「불러오는 중」(undefined)", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, "fail");
    await waitRetry();
    await reply(ICHEON, "fail");
    expect(seen).toBeNull();
    await show({ active: false, address: ICHEON, version: 1 });
    expect(seen).toBeUndefined();
    await show({ active: true, address: ICHEON, version: 1 });
    expect(callCount()).toBe(3);
    expect(seen).toBeUndefined();
    await reply(ICHEON, { ids: [], region: "경기 이천시" });
    expect(seen).toEqual({ matchedItemIds: [], region: "경기 이천시" });
  });

  it("실패를 보인 뒤 판이 바뀌면, 다시 묻는 동안 「불러오는 중」", async () => {
    await show({ active: true, address: ICHEON, version: 1 });
    await reply(ICHEON, "fail");
    await waitRetry();
    await reply(ICHEON, "fail");
    expect(seen).toBeNull();
    await show({ active: true, address: ICHEON, version: 2 });
    expect(callCount()).toBe(3);
    expect(seen).toBeUndefined();
  });
});
