// @vitest-environment jsdom
// NO.1014 오토콜 응대 코칭 — 공용 화면 부품 시험(유형별 응대 · 내 통화 코칭 · 듣기 · 관리자 설정 · 불러오기/실패/다시 시도).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byText, click, FakeSelect, mount, settle, type Mounted } from "../performance/perf-test-utils";
import ClipPlayButton from "./ClipPlayButton";
import CoachExampleCard from "./CoachExampleCard";
import CoachingSettingsTab from "./CoachingSettingsTab";
import type { ObjectionLibraryByKindProps } from "./ObjectionLibraryByKind";
import ObjectionLibraryTab from "./ObjectionLibraryTab";
import type {
  CoachCall,
  CoachConfig,
  CoachExample,
  CoachingEndpoints,
  CoachingSettingsData,
  MyCoachCalls,
  ObjectionLibrary,
  StaffCounts,
} from "./types";

const ENDPOINTS: CoachingEndpoints = {
  library: "/api/test/coaching/library",
  myCalls: "/api/test/coaching/my-calls",
  feedback: "/api/test/coaching/feedback",
  settings: "/api/test/coaching/settings",
  clip: (id) => `/api/test/coaching/clip/${id}`,
};

function okJson(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function errJson(message: string, status = 500): Response {
  return new Response(JSON.stringify({ success: false, error: { code: "ERR", message } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function exampleOf(id: string, over: Partial<CoachExample> = {}): CoachExample {
  return {
    id,
    kind: "price",
    customerQuote: "수수료가 얼마예요?",
    replyText: "조회는 비용이 전혀 없으시고요, 무료로 먼저 봐 드릴게요.",
    highlights: ["비용이 전혀 없으시고요", "무료로 먼저"],
    staffUserId: "u-1",
    staffName: "직원 A",
    staffRank: 1,
    visitRate: 0.21,
    lookupRate: 0.78,
    outcomes: ["방문접수", "조회완료"],
    clipSec: 12,
    ...over,
  };
}

const SAMPLE_LIBRARY: ObjectionLibrary = {
  builtAt: "2026-12-17T00:00:00.000Z",
  kinds: [
    {
      kind: "price",
      count30d: 142,
      quote: "수수료가 얼마예요? 비싸면 안 할래요.",
      examples: [
        exampleOf("ex-me", { staffUserId: "viewer", staffName: "본인", staffRank: 1, replyText: "내 문구입니다" }),
        exampleOf("ex-a", { staffUserId: "u-a", staffName: "직원 A", staffRank: 2 }),
        exampleOf("ex-b", {
          staffUserId: "u-b",
          staffName: "직원 B",
          staffRank: 3,
          outcomes: ["방문접수"],
          clipSec: 9,
          replyText: "금액은 확인 뒤 말씀드려요.",
          highlights: ["확인 뒤"],
        }),
        exampleOf("ex-c", {
          staffUserId: "u-c",
          staffName: "직원 C",
          staffRank: 4,
          replyText: "부담 없이 들어보세요.",
          highlights: [],
        }),
        exampleOf("ex-d", {
          staffUserId: "u-d",
          staffName: "직원 D",
          staffRank: 5,
          replyText: "4번째라 잘려야 합니다.",
          highlights: [],
        }),
      ],
    },
    {
      kind: "trust",
      count30d: 118,
      quote: "이 번호 어디서 알았어요?",
      examples: [
        exampleOf("ex-t1", {
          kind: "trust",
          staffUserId: "u-a",
          staffName: "직원 A",
          staffRank: 1,
          replyText: "공개된 사업자 정보로 연락드렸어요.",
          highlights: ["사업자 정보로"],
          clipSec: null,
        }),
      ],
    },
    {
      kind: "fit",
      count30d: 181,
      quote: "우리는 해당되는 게 없을 거예요.",
      examples: [],
    },
  ],
};

const SAMPLE_CALLS: MyCoachCalls = {
  calls: [
    {
      attemptId: "att-1",
      companyLabel: "한빛○○상사",
      talkSec: 42,
      savedAt: "2026-12-17T05:32:00.000Z", // KST 12/17 14:32
      outcomeLabel: "관심 없음",
      feedback: {},
      objections: [
        {
          kind: "price",
          quote: "수수료가 얼마예요?",
          atSec: 18,
          context: "첫 안내 직후",
          myReply: "조금 있긴 한데요",
          gapLine: "상위자는 조회는 무료를 먼저 말합니다.",
          examples: [exampleOf("ex-a"), exampleOf("ex-b")],
        },
        {
          kind: "trust",
          quote: "번호 어디서 알았어요?",
          atSec: 100,
          context: "인사 직후",
          myReply: "",
          gapLine: "",
          examples: [exampleOf("ex-t1", { kind: "trust" })],
        },
      ],
    },
    {
      attemptId: "att-2",
      companyLabel: "",
      talkSec: 114,
      savedAt: "2026-12-16T07:20:00.000Z", // KST 12/16 16:20
      outcomeLabel: null,
      feedback: {},
      objections: [
        {
          kind: "fit",
          quote: "우리는 해당 없어요.",
          atSec: 31,
          context: "",
          myReply: "한번 보시면 있어요.",
          gapLine: "구체적인 예를 듭니다.",
          examples: [],
        },
      ],
    },
  ],
};

function staffOf(userId: string, name: string, app: "erp" | "illua", connected: number, visits: number, lookups: number): StaffCounts {
  return { userId, name, app, connected, visits, lookups };
}

function settingsOf(over: Partial<CoachingSettingsData> = {}): CoachingSettingsData {
  const s30: StaffCounts[] = [
    staffOf("s1", "직원 A", "erp", 400, 84, 66), // v=21%, l=79%
    staffOf("s2", "직원 B", "illua", 380, 72, 53), // v=19%, l=74%
    staffOf("s3", "직원 C", "erp", 300, 51, 41), // v=17%, l=80%
    staffOf("s4", "직원 D", "illua", 450, 68, 42), // v=15%, l=62%
    staffOf("s5", "직원 F", "illua", 24, 7, 6), // 통화 부족
  ];
  const s14: StaffCounts[] = [
    staffOf("s2", "직원 B", "illua", 180, 40, 32), // v=22%, l=80%
    staffOf("s1", "직원 A", "erp", 190, 38, 29), // v=20%, l=76%
    staffOf("s5", "직원 F", "illua", 11, 3, 3),
  ];
  return {
    config: { visitWeight: 50, periodDays: 30, minCalls: 30, scope: "together" },
    stats: { "14": s14, "30": s30, "90": s30 },
    budget: { periodKey: "2026-12", capUsd: 20, spentUsd: 7.4, paused: false },
    ...over,
  };
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error("input value setter 없음");
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function setSelectValue(select: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  if (!setter) throw new Error("select value setter 없음");
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const fetchMock = vi.fn();
let mounted: Mounted | null = null;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function requireEl<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`요소를 찾지 못했습니다: ${selector}`);
  return el;
}

describe("CoachExampleCard 강조 조각", () => {
  it("highlights 를 <mark> 로 안전하게 나누고 겹침·대소문자·빈 문자열·HTML 문자를 처리한다", () => {
    const ex = exampleOf("ex-h", {
      replyText: "It is <b>Free</b> and 무료로 먼저 봐 드릴게요.",
      highlights: ["", "free", "무료로 먼저", "먼저 봐", "없는문구"],
      outcomes: ["재통화", "방문접수"],
      clipSec: null,
    });
    mounted = mount(<CoachExampleCard example={ex} clipSrc="/clip/ex-h" top />);

    const marks = [...mounted.container.querySelectorAll("mark")].map((m) => m.textContent);
    expect(marks).toEqual(["Free", "무료로 먼저 봐"]);
    expect(mounted.container.querySelectorAll("b")).toHaveLength(0);
    expect(mounted.container.textContent).toContain("<b>Free</b>");
    expect(mounted.container.textContent).toContain("→");
    expect(mounted.container.querySelector("button")).toBeNull();
  });
});

describe("ClipPlayButton", () => {
  it("재생 전환·동시 1개 제한·ended 복귀·언마운트 정지를 지킨다", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);

    mounted = mount(
      <div>
        <ClipPlayButton src="/clip/1" clipSec={12} />
        <ClipPlayButton src="/clip/2" clipSec={8} />
        <ClipPlayButton src="/clip/3" clipSec={null} />
      </div>,
    );

    const buttons = [...mounted.container.querySelectorAll("button")];
    const audios = [...mounted.container.querySelectorAll("audio")];
    expect(buttons).toHaveLength(2);
    expect(audios).toHaveLength(2);
    expect(buttons[0].textContent).toBe("▶ 12초 듣기");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");

    click(buttons[0]);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(buttons[0].textContent).toBe("❚❚ 재생 중");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");

    // 다른 단추를 누르면 앞의 것이 멈춘다
    click(buttons[1]);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).toHaveBeenCalledTimes(2);
    expect(buttons[0].textContent).toBe("▶ 12초 듣기");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
    expect(buttons[1].textContent).toBe("❚❚ 재생 중");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");

    // ended 뒤 처음 글자 복귀
    act(() => {
      audios[1].dispatchEvent(new Event("ended"));
    });
    expect(buttons[1].textContent).toBe("▶ 8초 듣기");
    expect(buttons[1].getAttribute("aria-pressed")).toBe("false");

    // 재생 중 언마운트하면 pause 호출
    click(buttons[0]);
    mounted.unmount();
    mounted = null;
    expect(pauseSpy).toHaveBeenCalledTimes(2);
  });
});

describe("ObjectionLibraryTab — 유형별 응대 & 로딩/실패", () => {
  it("유형 고르기·검색 거르기·지우기·빈 결과·본인 응대 빼기·자주 나온 순을 확인한다", async () => {
    fetchMock.mockResolvedValue(okJson(SAMPLE_LIBRARY));
    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" />);
    expect(mounted.container.textContent).toContain("반론 응대 모음을 불러오는 중입니다…");
    await settle();

    // 내 통화 코칭은 아직 누르지 않았으므로 호출하지 않는다
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINTS.library);

    // 왼쪽 유형 목록이 자주 나온 순(fit 181 -> price 142 -> trust 118)
    const navButtons = [...mounted.container.querySelectorAll("nav button")].map((b) => b.textContent);
    expect(navButtons).toEqual(["전체441", "적합성 · 우리는 해당 없음181", "비용 · 수수료142", "신뢰 · 번호 출처118"]);

    // 본인 응대(ex-me) 제외 + 최대 3개(ex-a, ex-b, ex-c)만 표시, ex-d 제외
    const text = mounted.container.textContent ?? "";
    expect(text).not.toContain("내 문구입니다");
    expect(text).toContain("직원 A");
    expect(text).toContain("직원 C");
    expect(text).not.toContain("4번째라 잘려야 합니다.");

    // 강조 조각 렌더링
    const marks = [...mounted.container.querySelectorAll("mark")].map((m) => m.textContent);
    expect(marks).toContain("비용이 전혀 없으시고요");
    expect(marks).toContain("무료로 먼저");

    // 유형 고르기
    click(byText(mounted.container, "nav button", "신뢰 · 번호 출처118"));
    expect(mounted.container.querySelectorAll("article")).toHaveLength(1);
    expect(mounted.container.textContent).toContain("이 번호 어디서 알았어요?");

    // 전체로 돌아온 뒤 검색 + 지우기
    click(byText(mounted.container, "nav button", "전체441"));
    expect(mounted.container.querySelectorAll("article")).toHaveLength(3);

    const search = requireEl<HTMLInputElement>(mounted.container, 'input[type="search"]');
    expect(mounted.container.textContent).not.toContain("지우기");
    setInputValue(search, "비싸요");
    expect(mounted.container.querySelectorAll("article")).toHaveLength(1);
    expect(mounted.container.textContent).toContain("비용 · 수수료");

    click(byText(mounted.container, "button", "지우기"));
    expect(search.value).toBe("");
    expect(mounted.container.querySelectorAll("article")).toHaveLength(3);

    // 빈 결과
    setInputValue(search, "절대없는검색어xyz");
    expect(mounted.container.querySelectorAll("article")).toHaveLength(0);
    expect(mounted.container.textContent).toContain("맞는 반론이 아직 없습니다");
    expect(mounted.container.textContent).toContain("다른 낱말로 찾아보세요.");
  });

  it("불러오기 실패 시 다시 시도로 복구한다", async () => {
    fetchMock.mockResolvedValueOnce(errJson("서버 오류")).mockResolvedValueOnce(okJson(SAMPLE_LIBRARY));
    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" />);
    await settle();

    expect(mounted.container.textContent).toContain("반론 응대 모음을 불러오지 못했습니다");
    click(byText(mounted.container, "button", "다시 시도"));
    await settle();

    expect(mounted.container.querySelectorAll("article")).toHaveLength(3);
  });
});

describe("ObjectionLibraryTab — 앱이 갈아 끼우는 유형별 응대(TypeView)", () => {
  it("TypeView 를 주면 유형별 응대만 그 부품으로 그리고, 자료·본인·듣기 주소를 그대로 넘긴다", async () => {
    fetchMock.mockResolvedValue(okJson(SAMPLE_LIBRARY));
    const seen: ObjectionLibraryByKindProps[] = [];
    function Custom(props: ObjectionLibraryByKindProps) {
      seen.push(props);
      return <div data-testid="custom-type">{props.library.kinds.length}</div>;
    }
    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" TypeView={Custom} />);
    expect(mounted.container.textContent).toContain("반론 응대 모음을 불러오는 중입니다…");
    await settle();

    expect(mounted.container.querySelector('[data-testid="custom-type"]')?.textContent).toBe("3");
    expect(mounted.container.querySelector("nav")).toBeNull();
    const last = seen.at(-1)!;
    expect(last.viewerUserId).toBe("viewer");
    expect(last.selectedKind).toBe("all");
    expect(last.query).toBe("");
    expect(last.clipUrl("ex-a")).toBe(ENDPOINTS.clip("ex-a"));
    // 「내 통화 코칭」 전환은 그대로 있다
    expect(byText(mounted.container, "button", "내 통화 코칭").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("ObjectionLibraryTab — 내 통화 코칭", () => {
  it("처음엔 접힘·한 줄만 펼침·반론 전환·도움 표시·이 유형 모음 보기를 확인한다", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === ENDPOINTS.library) return Promise.resolve(okJson(SAMPLE_LIBRARY));
      if (url === ENDPOINTS.myCalls) return Promise.resolve(okJson(SAMPLE_CALLS));
      if (url === ENDPOINTS.feedback) return Promise.resolve(okJson({ ok: true }));
      return Promise.resolve(errJson("unknown", 404));
    });

    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" />);
    await settle();

    // 검색어를 미리 넣어 두어 「이 유형 모음 보기」가 검색어를 비우는지 확인
    setInputValue(requireEl<HTMLInputElement>(mounted.container, 'input[type="search"]'), "비싸요");

    click(byText(mounted.container, "button", "내 통화 코칭"));
    await settle();

    expect(mounted.container.textContent).toContain("최근 30일 · 반론이 나온 내 통화만 · 최근 순");
    const rowButtons = [...mounted.container.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")];
    expect(rowButtons).toHaveLength(2);
    expect(rowButtons[0].getAttribute("aria-expanded")).toBe("false");
    expect(rowButtons[1].getAttribute("aria-expanded")).toBe("false");
    expect(rowButtons[0].textContent).toContain("12/17 14:32");
    expect(rowButtons[0].textContent).toContain("42초");
    expect(rowButtons[1].textContent).toContain("상호 모름");
    expect(rowButtons[1].textContent).toContain("1분 54초");
    expect(rowButtons[1].textContent).toContain("–");

    // 첫 줄 펼침
    click(rowButtons[0]);
    expect(rowButtons[0].getAttribute("aria-expanded")).toBe("true");
    expect(mounted.container.textContent).toContain("통화 18초 · 첫 안내 직후");
    expect(mounted.container.textContent).toContain("조금 있긴 한데요");
    expect(mounted.container.textContent).toContain("상위자는 조회는 무료를 먼저 말합니다.");

    // 도움 됐어요 클릭 -> 첫 응대 ex-a 로 POST 및 aria-pressed="true"
    const helpfulBtn = byText<HTMLButtonElement>(mounted.container, "button", "도움 됐어요");
    expect(helpfulBtn.getAttribute("aria-pressed")).toBe("false");
    click(helpfulBtn);
    await settle();
    expect(helpfulBtn.getAttribute("aria-pressed")).toBe("true");
    const feedbackCall = fetchMock.mock.calls.find((c) => c[0] === ENDPOINTS.feedback);
    expect(feedbackCall !== undefined).toBe(true);
    expect(JSON.parse(String((feedbackCall?.[1] as RequestInit).body))).toEqual({
      attemptId: "att-1",
      exampleId: "ex-a",
      vote: "helpful",
    });

    // 둘째 반론 전환 -> myReply/gapLine 비어 있어 숨김
    click(byText(mounted.container, "button", "2. 신뢰 · 번호 출처"));
    expect(mounted.container.textContent).toContain("번호 어디서 알았어요?");
    expect(mounted.container.textContent).not.toContain("내 응대");
    expect(mounted.container.textContent).not.toContain("차이 한 줄");

    // 둘째 줄 펼침 -> 첫 줄 접힘, 응대 없어 투표 단추 숨김
    click(rowButtons[1]);
    expect(rowButtons[0].getAttribute("aria-expanded")).toBe("false");
    expect(rowButtons[1].getAttribute("aria-expanded")).toBe("true");
    expect(mounted.container.textContent).not.toContain("도움 됐어요");
    expect(mounted.container.textContent).not.toContain("안 맞아요");

    // 이 유형 모음 보기 -> 유형별 응대로 이동, fit 선택, 검색어 비워짐
    click(byText(mounted.container, "button", "이 유형 모음 보기"));
    expect(byText(mounted.container, "button", "유형별 응대").getAttribute("aria-pressed")).toBe("true");
    expect(byText(mounted.container, "nav button", "적합성 · 우리는 해당 없음181").getAttribute("aria-pressed")).toBe("true");
    expect(requireEl<HTMLInputElement>(mounted.container, 'input[type="search"]').value).toBe("");
  });

  it("빈 목록 안내를 보여 준다", async () => {
    const empty: CoachCall[] = [];
    fetchMock.mockImplementation((url: string) => {
      if (url === ENDPOINTS.library) return Promise.resolve(okJson(SAMPLE_LIBRARY));
      if (url === ENDPOINTS.myCalls) return Promise.resolve(okJson({ calls: empty }));
      return Promise.resolve(errJson("unknown", 404));
    });

    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" />);
    await settle();
    click(byText(mounted.container, "button", "내 통화 코칭"));
    await settle();

    expect(mounted.container.textContent).toContain("반론이 나온 내 통화가 아직 없습니다");
    expect(mounted.container.textContent).toContain("통화가 끝나면 서버가 뒤에서 분석하니 따로 하실 일은 없습니다.");
  });
});

describe("CoachingSettingsTab", () => {
  it("저장 버튼 상태·순위 즉시 재계산·앱별 알약·저장 성공/실패·paused 안내를 확인한다", async () => {
    const initial = settingsOf();
    const updatedConfig: CoachConfig = { visitWeight: 80, periodDays: 14, minCalls: 30, scope: "per-app" };
    fetchMock
      .mockResolvedValueOnce(okJson(initial))
      .mockResolvedValueOnce(errJson("권한이 없습니다", 403))
      .mockResolvedValueOnce(okJson(settingsOf({ config: updatedConfig })));

    mounted = mount(<CoachingSettingsTab endpoint="/api/test/coaching/settings" Select={FakeSelect} />);
    expect(mounted.container.textContent).toContain("응대 코칭 설정을 불러오는 중입니다…");
    await settle();

    // 처음: 저장 꺼짐, 기본 안내, 예시 값 표식 없음, 7.40달러 / 20달러
    const saveBtn = byText<HTMLButtonElement>(mounted.container, "button", "저장");
    expect(saveBtn.disabled).toBe(true);
    expect(mounted.container.textContent).toContain("바꾸면 오른쪽 순위가 바로 다시 계산됩니다. 저장해야 적용됩니다.");
    expect(mounted.container.textContent).not.toContain("예시 값");
    expect(mounted.container.textContent).not.toContain("예시: 한도에 닿았을 때 보기");
    expect(mounted.container.textContent).toContain("7.40달러 / 20달러");
    expect(mounted.container.textContent).toContain("직원 F");
    expect(mounted.container.textContent).toContain("통화 부족");
    expect(mounted.container.textContent).toContain("순위 제외");

    // 밀대 변경 -> 저장 켜짐 + 안내 바뀜
    const ranges = [...mounted.container.querySelectorAll<HTMLInputElement>('input[type="range"]')];
    setInputValue(ranges[0], "80");
    expect(saveBtn.disabled).toBe(false);
    expect(mounted.container.textContent).toContain("방문접수 80 : 조회 20");
    expect(mounted.container.textContent).toContain("저장하지 않은 변경이 있습니다.");

    // 기간 변경(최근 14일) -> 직원 B가 1위로 올라옴
    click(requireEl(mounted.container, 'button[aria-label="기간"]'));
    click(byText(mounted.container, 'li[role="option"]', "최근 14일"));
    const firstRowTogether = requireEl(mounted.container, "tbody tr");
    expect(firstRowTogether.textContent).toContain("직원 B");

    // 함께 볼 직원 -> 앱별로 따로 -> 앱 알약 표시 & ERP 먼저(직원 A 1위) 다음 컨설턴트 앱(직원 B 1위)
    click(requireEl(mounted.container, 'button[aria-label="함께 볼 직원"]'));
    click(byText(mounted.container, 'li[role="option"]', "앱별로 따로"));
    const rowsPerApp = [...mounted.container.querySelectorAll("tbody tr")];
    expect(rowsPerApp[0].textContent).toContain("직원 A");
    expect(rowsPerApp[0].textContent).toContain("ERP");
    expect(rowsPerApp[0].textContent?.startsWith("1")).toBe(true);
    expect(rowsPerApp[1].textContent).toContain("직원 B");
    expect(rowsPerApp[1].textContent).toContain("컨설턴트 앱");
    expect(rowsPerApp[1].textContent?.startsWith("1")).toBe(true);

    // 저장 실패 -> 오류 문구 표시, 버튼은 다시 누를 수 있음
    click(saveBtn);
    await settle();
    expect(mounted.container.textContent).toContain("권한이 없습니다");
    expect(saveBtn.disabled).toBe(false);

    // 저장 성공 -> 성공 문구 표시, 버튼 다시 꺼짐
    click(saveBtn);
    await settle();
    expect(mounted.container.textContent).toContain("저장했습니다. 내일 새로 고를 때부터 반영됩니다.");
    expect(saveBtn.disabled).toBe(true);
  });

  it("Select prop 이 없을 때 기본 <select> 폴백과 paused 안내, 실패 다시 시도를 확인한다", async () => {
    const pausedData = settingsOf({
      budget: { periodKey: "2026-12", capUsd: 20, spentUsd: 20, paused: true },
    });
    fetchMock.mockResolvedValueOnce(errJson("오류")).mockResolvedValueOnce(okJson(pausedData));

    mounted = mount(<CoachingSettingsTab endpoint="/api/test/coaching/settings" />);
    await settle();

    expect(mounted.container.textContent).toContain("응대 코칭 설정을 불러오지 못했습니다");
    click(byText(mounted.container, "button", "다시 시도"));
    await settle();

    expect(mounted.container.textContent).toContain("이번 달 분석 한도에 닿아 새 분석을 멈췄습니다. 다음 달 1일에 다시 시작합니다.");
    expect(mounted.container.textContent).toContain("20.00달러 / 20달러");

    const selects = [...mounted.container.querySelectorAll<HTMLSelectElement>("select")];
    expect(selects).toHaveLength(2);
    setSelectValue(selects[1], "per-app");
    expect(byText<HTMLButtonElement>(mounted.container, "button", "저장").disabled).toBe(false);
  });

  it("리뷰 회귀(P1): 내 통화 코칭은 열기 전 refreshKey 에선 읽지 않고, 연 뒤 refreshKey 가 오르면 로딩 없이 새로 읽는다", async () => {
    const myCallUrls = () => fetchMock.mock.calls.filter(([url]) => String(url) === ENDPOINTS.myCalls);
    fetchMock.mockImplementation(async (url) => {
      if (String(url) === ENDPOINTS.library) return okJson(SAMPLE_LIBRARY);
      if (String(url) === ENDPOINTS.myCalls) {
        return myCallUrls().length === 1
          ? okJson({ calls: [] } satisfies MyCoachCalls)
          : okJson({
              calls: [
                {
                  attemptId: "att-new",
                  companyLabel: "새○○상사",
                  talkSec: 45,
                  savedAt: "2026-12-18T01:00:00.000Z",
                  outcomeLabel: "방문접수",
                  feedback: {},
                  objections: [],
                },
              ],
            } satisfies MyCoachCalls);
      }
      return errJson("not found", 404);
    });

    mounted = mount(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" refreshKey={1} />);
    await settle();
    expect(myCallUrls()).toHaveLength(0);

    // 열기 전 refreshKey 증가 -> 지연 로드 유지
    mounted.render(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" refreshKey={2} />);
    await settle();
    expect(myCallUrls()).toHaveLength(0);

    // 내 통화 코칭 열기 -> 1회 조회 (빈 목록)
    click(byText(mounted.container, "button", "내 통화 코칭"));
    await settle();
    expect(myCallUrls()).toHaveLength(1);
    expect(mounted.container.textContent).toContain("반론이 나온 내 통화가 아직 없습니다");

    // 탭 재진입(refreshKey 증가) -> 재조회되어 새 통화 반영
    mounted.render(<ObjectionLibraryTab endpoints={ENDPOINTS} viewerUserId="viewer" refreshKey={3} />);
    await settle();
    expect(myCallUrls()).toHaveLength(2);
    expect(mounted.container.textContent).toContain("새○○상사");
  });

  it("리뷰 회귀(P2): ClipPlayButton 이전 play() 지연 거절이 새 재생을 끄지 못한다", async () => {
    let rejectFirst!: (err: Error) => void;
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementationOnce(() => new Promise<void>((_, rej) => { rejectFirst = rej; }))
      .mockResolvedValueOnce(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);

    mounted = mount(<ClipPlayButton src="/clip/1" clipSec={10} />);
    const btn = mounted.container.querySelector("button")!;
    click(btn); // p1 시작
    click(btn); // 정지
    click(btn); // p2 시작 (성공)
    expect(btn.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      rejectFirst(new Error("AbortError"));
      await Promise.resolve();
    });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.textContent).toBe("❚❚ 재생 중");
    playSpy.mockRestore();
    pauseSpy.mockRestore();
  });

  it("리뷰 회귀(P2): ClipPlayButton clipSec 이 null ↔ 숫자 전환될 때 정지·정리가 누락되지 않는다", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);

    mounted = mount(<ClipPlayButton src="/clip/2" clipSec={null} />);
    expect(mounted.container.querySelector("button")).toBeNull();

    mounted.render(<ClipPlayButton src="/clip/2" clipSec={12} />);
    click(mounted.container.querySelector("button")!);
    expect(pauseSpy).toHaveBeenCalledTimes(0);

    // 숫자 -> null 전환 시 pause 호출
    mounted.render(<ClipPlayButton src="/clip/2" clipSec={null} />);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(mounted.container.querySelector("button")).toBeNull();

    // 다시 숫자 -> 재생 -> 언마운트 시 pause 호출
    mounted.render(<ClipPlayButton src="/clip/2" clipSec={12} />);
    click(mounted.container.querySelector("button")!);
    mounted.unmount();
    mounted = null;
    expect(pauseSpy).toHaveBeenCalledTimes(2);
    playSpy.mockRestore();
    pauseSpy.mockRestore();
  });

  it("리뷰 회귀(P2): CoachingSettingsTab 저장 중 입력 비활성화 및 non-2xx 응답 거절", async () => {
    let resolvePut!: (res: Response) => void;
    fetchMock
      .mockResolvedValueOnce(okJson(settingsOf()))
      .mockImplementationOnce(() => new Promise<Response>((res) => { resolvePut = res; }));

    mounted = mount(<CoachingSettingsTab endpoint="/api/test/coaching/settings" />);
    await settle();

    const ranges = [...mounted.container.querySelectorAll<HTMLInputElement>('input[type="range"]')];
    const selects = [...mounted.container.querySelectorAll<HTMLSelectElement>("select")];
    setSelectValue(selects[1], "per-app");
    click(byText(mounted.container, "button", "저장"));

    expect(ranges.every((r) => r.disabled)).toBe(true);
    expect(selects.every((s) => s.disabled)).toBe(true);

    // non-2xx 지만 success:true 인 비정상 응답은 실패로 처리
    await act(async () => {
      resolvePut(new Response(JSON.stringify({ success: true, data: settingsOf({ config: { visitWeight: 50, periodDays: 30, minCalls: 30, scope: "per-app" } }) }), { status: 500 }));
    });
    await settle();
    expect(mounted.container.textContent).toContain("설정을 저장하지 못했습니다");
    expect(ranges.every((r) => !r.disabled)).toBe(true);
  });
});
