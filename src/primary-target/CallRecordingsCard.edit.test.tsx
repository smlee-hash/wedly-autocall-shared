// @vitest-environment jsdom
// 「통화 녹음」 카드 결과 고치기(NO.975, 0.9.14) — 「수정」 단추가 보이는 조건, 고르기 칸·저장·취소, PATCH 주소·본문,
// 성공 뒤 목록 다시 읽기, 실패 글, 15초 다시 읽기 중에도 고치던 칸이 남는지 본다.
// 저장 성공 알림(콜 통계·오늘 합계가 받는 창 이벤트)과 접힌 카드는 다시 읽지 않는지도 본다.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CallRecordingsCard, RECORDINGS_OPEN_KEY, RECORDINGS_POLL_MS } from "./CallRecordingsCard";
import { APP_CALL_RECORDING_ENDPOINTS, ERP_CALL_RECORDING_ENDPOINTS, type CallRecordingEndpoints } from "./endpoints";
import type { CallRecordingList, CallRecordingRow } from "../rules/recordings";
import { AUTOCALL_RESULT_EDITED_EVENT, type AutocallResultEditedDetail } from "../screen/result-edited";

let container: HTMLDivElement;
let root: Root;

function recRow(over: Partial<CallRecordingRow>): CallRecordingRow {
  return {
    attemptId: "att/1",
    at: "2026-12-11T01:42:00.000Z",
    companyName: "가나상사",
    phoneLast4: "1234",
    userId: "illua:u1",
    userName: "김리플",
    result: "가망",
    talkSec: 75,
    state: "ready",
    fileName: "a.m4a",
    size: 1000,
    editable: true,
    ...over,
  };
}

/** 줄 셋 — 1번(가망·고칠 수 있음), 2번(수신거부·고칠 수 없음), 3번(보류·고칠 수 있음) */
function makeList(rows?: CallRecordingRow[]): CallRecordingList {
  return {
    date: "2026-12-11",
    rows: rows ?? [
      recRow({}),
      recRow({ attemptId: "att-2", companyName: "다라상사", phoneLast4: "5678", userId: "illua:u2", userName: "박리플", result: "수신거부", editable: false }),
      recRow({ attemptId: "att-3", companyName: "마바상사", phoneLast4: "9012", userId: "illua:u1", result: "보류" }),
    ],
    users: [
      { userId: "illua:u1", userName: "김리플", count: 2 },
      { userId: "illua:u2", userName: "박리플", count: 1 },
    ],
    results: ["가망", "보류", "수신거부"],
    truncated: false,
    search: null,
    from: null,
  };
}

interface Call {
  url: string;
  method: string;
  body: string | null;
  contentType: string | null;
}

interface Net {
  calls: Call[];
  /** 목록 읽기(GET)만 */
  gets: () => string[];
  patches: () => Call[];
}

/** 목록은 `list.current`, 고치기(PATCH)는 `patch` 가 답한다. */
function installNet(list: { current: CallRecordingList }, patch: (call: Call) => Promise<Response>): Net {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const call: Call = {
        url: String(input),
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : null,
        contentType: headers.get("Content-Type"),
      };
      calls.push(call);
      if (call.method === "PATCH") return patch(call);
      return new Response(JSON.stringify({ success: true, data: list.current }), { status: 200 });
    }),
  );
  return {
    calls,
    gets: () => calls.filter((c) => c.method === "GET").map((c) => c.url),
    patches: () => calls.filter((c) => c.method === "PATCH"),
  };
}

const okPatch = (result: string) => async () =>
  new Response(JSON.stringify({ success: true, data: { attemptId: "att/1", result, previous: "가망", changed: true } }), { status: 200 });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.removeItem(RECORDINGS_OPEN_KEY);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await React.act(async () => root.unmount());
  container.remove();
  window.localStorage.removeItem(RECORDINGS_OPEN_KEY);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

async function flush() {
  await React.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

const buttonsByText = (text: string) => [...container.querySelectorAll("button")].filter((b) => b.textContent === text);
const buttonByText = (text: string) => buttonsByText(text)[0];
const editSelect = () => container.querySelector<HTMLSelectElement>('select[aria-label="결과 고르기"]');

async function mountOpen(endpoints: CallRecordingEndpoints) {
  await React.act(async () => root.render(<CallRecordingsCard endpoints={endpoints} />));
  await flush();
  await React.act(async () => buttonByText("펼치기")?.click());
  await flush();
}

async function pickEditValue(value: string) {
  const select = editSelect();
  expect(select?.tagName).toBe("SELECT");
  await React.act(async () => {
    if (!select) return;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("통화 녹음 카드 — 「수정」 단추가 보이는 조건", () => {
  it("줄이 고칠 수 있고(editable) 앱이 주소(result)를 넘겼을 때만 보인다", async () => {
    installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    // 1번·3번만 — 2번(수신거부)은 서버가 고칠 수 없다고 한 줄
    expect(buttonsByText("수정")).toHaveLength(2);
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("수정");
    expect(rows[1].textContent).not.toContain("수정");
    expect(rows[2].textContent).toContain("수정");
  });

  it("앱이 result 주소를 안 넘기면(옛 앱) 고칠 수 있는 줄이어도 보이지 않는다", async () => {
    const { result: _result, ...withoutResult } = APP_CALL_RECORDING_ENDPOINTS;
    void _result;
    installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(withoutResult);
    expect(container.textContent).toContain("가나상사");
    expect(buttonsByText("수정")).toHaveLength(0);
  });

  it("옛 서버 응답(줄에 editable 칸 없음)이면 단추가 없다", async () => {
    const rows = makeList().rows.map((r) => {
      const { editable: _editable, ...rest } = r;
      void _editable;
      return rest as CallRecordingRow;
    });
    installNet({ current: makeList(rows) }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    expect(container.textContent).toContain("가나상사");
    expect(buttonsByText("수정")).toHaveLength(0);
  });
});

describe("통화 녹음 카드 — 결과 고르기 칸", () => {
  it("수정을 누르면 그 줄 결과 칸이 고르기 칸으로 바뀐다 — 처음 값은 지금 결과, 고를 수 있는 건 다섯 가지", async () => {
    installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);

    await React.act(async () => buttonsByText("수정")[0].click());
    const select = editSelect();
    expect(select?.tagName).toBe("SELECT");
    expect(select?.value).toBe("가망");
    expect([...(select?.options ?? [])].map((o) => o.textContent)).toEqual(["가망", "재통화", "보류", "관심 없음", "기계 응답"]);
    // 숨긴 이름표가 같은 칸을 가리킨다
    const label = [...container.querySelectorAll("label")].find((l) => l.textContent === "결과 고르기");
    expect(label?.htmlFor).toBe(select?.id);
    expect(buttonByText("저장")?.textContent).toBe("저장");
    expect(buttonByText("취소")?.textContent).toBe("취소");
    // 고치는 줄의 수정 단추는 없어지고 다른 줄은 그대로
    expect(buttonsByText("수정")).toHaveLength(1);
  });

  it("한 번에 한 줄만 — 다른 줄의 수정을 누르면 앞 줄 고르기 칸은 닫힌다", async () => {
    installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);

    await React.act(async () => buttonsByText("수정")[0].click());
    await React.act(async () => buttonsByText("수정")[0].click()); // 남은 수정 단추는 3번 줄
    expect(container.querySelectorAll('select[aria-label="결과 고르기"]')).toHaveLength(1);
    expect(editSelect()?.value).toBe("보류");
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows[0].querySelector("select")).toBeNull();
    expect(rows[2].querySelector("select")?.getAttribute("aria-label")).toBe("결과 고르기");
  });

  it("취소하면 요청 없이 닫고 옛 결과 그대로", async () => {
    const net = installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    await React.act(async () => buttonByText("취소")?.click());
    expect(editSelect()).toBeNull();
    expect(net.patches()).toHaveLength(0);
    expect(container.querySelector("tbody tr")?.textContent).toContain("가망");
  });

  it("같은 값으로 저장하면 요청 없이 닫는다", async () => {
    const net = installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    const getsBefore = net.gets().length;
    await React.act(async () => buttonsByText("수정")[0].click());
    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(editSelect()).toBeNull();
    expect(net.patches()).toHaveLength(0);
    expect(net.gets()).toHaveLength(getsBefore); // 다시 읽지도 않는다
  });
});

describe("통화 녹음 카드 — 저장", () => {
  it("PATCH 주소·본문 — 일루아 통로, 번호는 주소용으로 바꾸고 본문은 {result}", async () => {
    const net = installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    await React.act(async () => buttonByText("저장")?.click());
    await flush();

    expect(net.patches()).toHaveLength(1);
    const patch = net.patches()[0];
    expect(patch.url).toBe("/api/primary-autocall/recordings/att%2F1");
    expect(patch.method).toBe("PATCH");
    expect(patch.contentType).toBe("application/json");
    expect(JSON.parse(patch.body ?? "null")).toEqual({ result: "재통화" });
  });

  it("ERP 는 안쪽 주소로 보낸다", async () => {
    const net = installNet({ current: makeList() }, okPatch("기계 응답"));
    await mountOpen(ERP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("기계 응답");
    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(net.patches()[0].url).toBe("/api/autocall/recordings/att%2F1");
    expect(JSON.parse(net.patches()[0].body ?? "null")).toEqual({ result: "기계 응답" });
  });

  it("성공하면 고르기 칸을 닫고 지금 거르기 조건 그대로 목록을 다시 읽어 새 결과를 보인다", async () => {
    const list = { current: makeList() };
    const net = installNet(list, async () => {
      // 서버가 고친 결과를 다음 목록 읽기에 담는다
      list.current = makeList([recRow({ result: "재통화" }), ...makeList().rows.slice(1)]);
      return okPatch("재통화")();
    });
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);

    // 담당을 고른 상태에서 고친다 — 다시 읽을 때 같은 담당 조건이 따라가야 한다
    const userSelect = container.querySelector<HTMLSelectElement>('select[aria-label="담당"]');
    await React.act(async () => {
      if (!userSelect) return;
      userSelect.value = "illua:u1";
      userSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(net.gets().at(-1)).toBe("/api/primary-autocall/recordings?userId=illua%3Au1");

    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    const getsBefore = net.gets().length;
    await React.act(async () => buttonByText("저장")?.click());
    await flush();

    expect(editSelect()).toBeNull();
    expect(net.gets().length).toBe(getsBefore + 1);
    expect(net.gets().at(-1)).toBe("/api/primary-autocall/recordings?userId=illua%3Au1");
    expect(container.querySelector("tbody tr")?.textContent).toContain("재통화");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("저장하는 동안은 저장·취소·고르기 칸·다른 줄 수정이 막히고, 두 번 눌러도 요청은 한 번", async () => {
    let finish: (res: Response) => void = () => {};
    const net = installNet({ current: makeList() }, () => new Promise<Response>((resolve) => (finish = resolve)));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    await React.act(async () => buttonByText("저장")?.click());

    expect(net.patches()).toHaveLength(1);
    expect(buttonByText("저장")?.disabled).toBe(true);
    expect(buttonByText("저장")?.getAttribute("aria-busy")).toBe("true");
    expect(buttonByText("취소")?.disabled).toBe(true);
    expect(editSelect()?.disabled).toBe(true);
    expect(buttonByText("수정")?.disabled).toBe(true);

    await React.act(async () => buttonByText("저장")?.click());
    await React.act(async () => buttonByText("취소")?.click());
    expect(net.patches()).toHaveLength(1);
    expect(editSelect()?.value).toBe("재통화"); // 취소도 눌리지 않았다

    await React.act(async () => finish(await okPatch("재통화")()));
    await flush();
    expect(editSelect()).toBeNull();
  });
});

describe("통화 녹음 카드 — 저장 알림(통계·오늘 합계 다시 읽기)", () => {
  /** 창 이벤트를 모은다 — 돌려준 함수로 그만 받는다 */
  function collectEdited() {
    const got: AutocallResultEditedDetail[] = [];
    const listener = (e: Event) => got.push((e as CustomEvent<AutocallResultEditedDetail>).detail);
    window.addEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener);
    return { got, stop: () => window.removeEventListener(AUTOCALL_RESULT_EDITED_EVENT, listener) };
  }

  it("저장에 성공하면 고친 통화 번호·새 결과로 한 번 알린다", async () => {
    installNet({ current: makeList() }, okPatch("재통화"));
    const edited = collectEdited();
    try {
      await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
      await React.act(async () => buttonsByText("수정")[0].click());
      await pickEditValue("재통화");
      await React.act(async () => buttonByText("저장")?.click());
      await flush();
      expect(edited.got).toEqual([{ attemptId: "att/1", result: "재통화" }]);
    } finally {
      edited.stop();
    }
  });

  it("저장에 실패하거나 같은 값이면 알리지 않는다", async () => {
    installNet({ current: makeList() }, async () => new Response(JSON.stringify({ success: false, error: { message: "안 됩니다." } }), { status: 400 }));
    const edited = collectEdited();
    try {
      await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
      await React.act(async () => buttonsByText("수정")[0].click());
      await pickEditValue("재통화");
      await React.act(async () => buttonByText("저장")?.click());
      await flush();
      expect(container.querySelector('tbody tr [role="alert"]')?.textContent).toBe("안 됩니다.");

      await pickEditValue("가망"); // 지금 값과 같다 — 요청 없이 닫힌다
      await React.act(async () => buttonByText("저장")?.click());
      await flush();
      expect(edited.got).toEqual([]);
    } finally {
      edited.stop();
    }
  });

  it("저장하는 동안 카드를 접으면 성공해도 목록은 다시 읽지 않고 알림만 보낸다", async () => {
    let finish: (res: Response) => void = () => {};
    const net = installNet({ current: makeList() }, () => new Promise<Response>((resolve) => (finish = resolve)));
    const edited = collectEdited();
    try {
      await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
      await React.act(async () => buttonsByText("수정")[0].click());
      await pickEditValue("재통화");
      await React.act(async () => buttonByText("저장")?.click());
      await React.act(async () => buttonByText("접기")?.click());
      const getsBefore = net.gets().length;

      await React.act(async () => finish(await okPatch("재통화")()));
      await flush();
      expect(net.gets()).toHaveLength(getsBefore);
      expect(edited.got).toEqual([{ attemptId: "att/1", result: "재통화" }]);
    } finally {
      edited.stop();
    }
  });
});

describe("통화 녹음 카드 — 저장 실패", () => {
  it("서버가 준 message 를 그 칸 아래에 작은 빨간 글로 보이고, 고르던 칸은 그대로 남아 다시 저장할 수 있다", async () => {
    let calls = 0;
    const net = installNet({ current: makeList() }, async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ success: false, error: { code: "NOT_EDITABLE", message: "이 결과는 고칠 수 없습니다." } }), { status: 400 });
      }
      return okPatch("재통화")();
    });
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    const getsBefore = net.gets().length;
    await React.act(async () => buttonByText("저장")?.click());
    await flush();

    const alert = container.querySelector('tbody tr [role="alert"]');
    expect(alert?.textContent).toBe("이 결과는 고칠 수 없습니다.");
    expect(alert?.className).toContain("text-wedly-hint");
    expect(alert?.className).toContain("text-wedly-red-ink");
    expect(editSelect()?.value).toBe("재통화"); // 고른 값 그대로
    expect(buttonByText("저장")?.disabled).toBe(false);
    expect(net.gets()).toHaveLength(getsBefore); // 실패하면 목록을 다시 읽지 않는다

    // 다시 저장하면 글이 지워지고 닫힌다
    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(net.patches()).toHaveLength(2);
    expect(editSelect()).toBeNull();
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("서버가 글을 안 주거나 통신이 끊기면 기본 안내를 보인다", async () => {
    let step = 0;
    installNet({ current: makeList() }, async () => {
      step += 1;
      if (step === 1) return new Response("not json", { status: 502 });
      throw new TypeError("network down");
    });
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");

    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(container.querySelector('tbody tr [role="alert"]')?.textContent).toBe("결과를 고치지 못했습니다. 잠시 뒤에 다시 해 주세요.");

    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(container.querySelector('tbody tr [role="alert"]')?.textContent).toBe("결과를 고치지 못했습니다. 잠시 뒤에 다시 해 주세요.");
    expect(editSelect()?.value).toBe("재통화");
  });

  it("취소하면 실패 글도 함께 걷힌다", async () => {
    installNet({ current: makeList() }, async () => new Response(JSON.stringify({ success: false, error: { message: "안 됩니다." } }), { status: 400 }));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("재통화");
    await React.act(async () => buttonByText("저장")?.click());
    await flush();
    expect(container.querySelector('tbody tr [role="alert"]')?.textContent).toBe("안 됩니다.");
    await React.act(async () => buttonByText("취소")?.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("통화 녹음 카드 — 15초 다시 읽기와 고치기", () => {
  it("다시 읽어도 고르던 칸과 고른 값이 사라지지 않는다", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const net = installNet({ current: makeList() }, okPatch("재통화"));
    await mountOpen(APP_CALL_RECORDING_ENDPOINTS);
    expect(document.visibilityState).toBe("visible");

    await React.act(async () => buttonsByText("수정")[0].click());
    await pickEditValue("기계 응답");
    const getsBefore = net.gets().length;

    await React.act(async () => {
      vi.advanceTimersByTime(RECORDINGS_POLL_MS);
    });
    await flush();
    expect(net.gets().length).toBe(getsBefore + 1); // 실제로 다시 읽었다
    expect(editSelect()?.tagName).toBe("SELECT");
    expect(editSelect()?.value).toBe("기계 응답");
    expect(buttonByText("저장")?.textContent).toBe("저장");
  });
});
