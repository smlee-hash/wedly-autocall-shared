// NO.874 1차 DB 오토콜 화면(앱) — 시간 안내·저장 전 경고·내 필터 칩·한 바퀴 끝 알림 창이 화면에 이어졌는지 본다.
// 이 저장소의 시험은 node 환경뿐이라(브라우저 흉내 없음) 단추를 실제로 누르지는 못한다. 그래서
//  · 안내 창·경고 창·시간 안내 단추는 정적 렌더로 그려 보고,
//  · 열림·닫힘·시작 보류는 화면이 쓰는 같은 저장소(createTimeNoticeStore)와 가짜 통신으로 돌리고,
//  · 화면 코드가 그 부품들을 같은 모양으로 쓰는지는 소스 계약으로 잠근다.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import HistoryMismatchModal from "./HistoryMismatchModal";
import PrimaryFilterSummaryCard from "./PrimaryFilterSummaryCard";
import SlackTimeNoticeModal, { orderNoticeItems } from "./SlackTimeNoticeModal";
import TimeNoticeControls from "./TimeNoticeControls";
import * as entry from "./index";
import {
  NOTICE_SEEN_STORAGE_KEY,
  buildFilterChips,
  controlBarAction,
  filterChipClass,
  filterChipDotClass,
} from "./primary-autocall-view";
import { createRoundDoneWatch, holdRound, judgeRoundDoneStop } from "./round-done";
import { createTimeNoticeStore } from "./slack-time-notice";
import type {
  ExternalPrimaryFilterSummary,
  ScheduleMismatch,
  SlackScheduleNotice,
  SlackScheduleNoticeItem,
  SlackTimeConstraint,
} from "./types";

const CONSTRAINT: SlackTimeConstraint = {
  dates: ["2026-12-15"],
  dateLabel: "12월 15일(화)",
  minMinute: 600,
  maxMinute: 1020,
  allowLabel: "10:00 ~ 17:00",
  exclusions: [{ startMinute: 720, endMinute: 780, label: "12:00 ~ 13:00 제외" }],
  structured: true,
};

function item(id: string, label: string, withTime = true): SlackScheduleNoticeItem {
  return {
    id,
    regions: [label],
    label,
    source: "slack",
    receivedAt: "2026-12-09T01:00:00.000Z",
    rawSummary: "화요일 오전만 가능",
    constraint: withTime ? CONSTRAINT : null,
  };
}

function schedule(version: number, items: SlackScheduleNoticeItem[]): SlackScheduleNotice {
  return { version, updatedAt: "2026-12-09T01:00:00.000Z", items };
}

/** 확인 뒤 할 일을 바로 돌린다(실제 화면은 setTimeout 0) */
function makeStore() {
  return createTimeNoticeStore({ defer: (fn) => fn() });
}

function noticeMarkup(store: ReturnType<typeof makeStore>, matchedItemIds: string[] = []): string {
  const view = store.getView();
  return renderToStaticMarkup(
    <SlackTimeNoticeModal
      open={view.modalOpen}
      items={view.schedule?.items ?? []}
      changes={view.changes}
      matchedItemIds={matchedItemIds}
      updatedAt={view.schedule?.updatedAt ?? null}
      onConfirm={() => store.confirm()}
    />,
  );
}

const MISMATCH: ScheduleMismatch = {
  matchedItem: item("slack-1", "화성"),
  detectedLabel: "12월 16일(수) 14:00",
  reasons: ["요청 날짜(12월 15일)와 다릅니다"],
  highlights: ["12월 16일"],
  rawText: "12월 16일 14시 방문",
};

const client = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
const resultModal = readFileSync(new URL("./PrimaryResultModal.tsx", import.meta.url), "utf8");
// 통화 결과 창의 상태·검사·저장은 훅에 있다(창과 ERP 가운데 칸이 같이 쓴다).
const resultForm = readFileSync(new URL("./use-result-form.ts", import.meta.url), "utf8");
const drawer = readFileSync(new URL("./PrimaryDetailDrawer.tsx", import.meta.url), "utf8");

/** 컴포넌트 안 `  const name = ` 선언 하나의 글 — 한 줄이면 그 줄, 여러 줄이면 같은 들여쓰기의 닫는 줄까지 */
function declaration(source: string, name: string): string {
  const start = source.indexOf(`\n  const ${name} = `);
  expect(start, `${name} 선언을 찾지 못했습니다`).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start + 1);
  const firstLine = rest.slice(0, rest.indexOf("\n"));
  if (firstLine.endsWith(";")) return firstLine;
  const end = rest.search(/\n {2}(\};|\}\);|\}, \[[^\]]*\]\);|\);)\n/);
  expect(end, `${name} 선언의 끝을 찾지 못했습니다`).toBeGreaterThan(0);
  return rest.slice(0, end);
}

describe("지역·시간 안내 창 — 서버 값이 오면 뜨고 확인으로만 닫힌다", () => {
  it("안내가 도착하면 창이 뜨고(시간 조건 없는 지역까지 포함·확인 단추만 있다), 확인을 누르면 창이 사라진다", () => {
    const store = makeStore();
    expect(noticeMarkup(store)).toBe("");

    store.receive(schedule(3, [item("a", "화성"), item("b", "수원", false)]));
    expect(store.getView().modalOpen).toBe(true);
    const open = noticeMarkup(store);
    expect(open).toContain('role="alertdialog"');
    expect(open).toContain("max-w-[760px]");
    expect(open).toContain("섭외 지역·시간 변경 안내");
    expect(open).toContain("실시간 · 2건"); // 시간 조건 없는 지역까지 전부 센다
    expect(open).toContain("화성");
    expect(open).toContain("수원");
    expect(open).toContain("시간 제한 없음");
    expect(open).toContain("확인");
    expect(open).not.toContain('aria-label="닫기"'); // 닫기 ×·최소화가 없다

    store.confirm();
    expect(store.getView().modalOpen).toBe(false);
    expect(noticeMarkup(store)).toBe("");
  });

  it("같은 판을 다시 받아도 다시 뜨지 않고, 「지역·시간 안내」 단추로만 다시 연다", () => {
    const store = makeStore();
    store.receive(schedule(3, [item("a", "화성")]));
    store.confirm();
    store.receive(schedule(3, [item("a", "화성")]));
    expect(store.getView().modalOpen).toBe(false);
    store.reopen();
    expect(store.getView().modalOpen).toBe(true);
    expect(noticeMarkup(store)).toContain("섭외 지역·시간 변경 안내");
  });

  it("지금 통화 업체가 들어가는 요청은 「지금 통화 업체」 딱지와 함께 맨 앞에 나온다", () => {
    const store = makeStore();
    store.receive(schedule(3, [item("a", "화성"), item("b", "수원")]));
    const markup = noticeMarkup(store, ["b"]);
    expect(markup).toContain("지금 통화 업체");
    expect(markup.indexOf("수원")).toBeLessThan(markup.indexOf("화성"));
  });

  it("신규·변경됨 배지와 요약 줄을 그리고, changes 가 없으면 배지·요약을 그리지 않는다", () => {
    const items = [item("a", "화성"), item("b", "수원"), item("c", "평택", false)];
    const withChanges = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={items}
        changes={{ newIds: ["a"], changedIds: ["b"], removed: [] }}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(withChanges).toContain("신규");
    expect(withChanges).toContain("변경됨");
    expect(withChanges).toContain("신규 1 · 변경 1");

    const withoutChanges = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={items}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(withoutChanges).not.toContain("신규");
    expect(withoutChanges).not.toContain("변경됨");
    expect(withoutChanges).not.toContain("변경 1");
    expect(withoutChanges).not.toContain("마감 1");
  });

  it("정렬 — 배지 항목이 지금 통화 업체보다, 지금 통화 업체가 나머지보다 먼저 나오고 orderNoticeItems 는 입력 배열을 바꾸지 않는다", () => {
    const rest1 = item("rest-1", "안산", false);
    const matched = item("matched-1", "수원");
    const changed = item("changed-1", "평택");
    const rest2 = item("rest-2", "오산", false);
    const added = item("new-1", "화성", false);
    const input = [rest1, matched, changed, rest2, added];
    const snapshot = [...input];
    const changes = { newIds: ["new-1"], changedIds: ["changed-1"], removed: [] };

    const ordered = orderNoticeItems(input, changes, ["matched-1"]);
    // 입력 배열은 그대로이고, 1순위(변경·신규 받은 순서) → 2순위(matched) → 3순위(나머지 받은 순서)
    expect(input).toEqual(snapshot);
    expect(ordered.map((it) => it.id)).toEqual(["changed-1", "new-1", "matched-1", "rest-1", "rest-2"]);

    const markup = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={input}
        changes={changes}
        matchedItemIds={["matched-1"]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(markup.indexOf("평택")).toBeLessThan(markup.indexOf("화성"));
    expect(markup.indexOf("화성")).toBeLessThan(markup.indexOf("수원"));
    expect(markup.indexOf("수원")).toBeLessThan(markup.indexOf("안산"));
    expect(markup.indexOf("안산")).toBeLessThan(markup.indexOf("오산"));
  });

  it("빈 시간(gap)과 제외 구간을 모두 뺀 실제 가능한 시간 칩만 그린다", () => {
    const withGap: SlackScheduleNoticeItem = {
      ...item("gap-1", "화성"),
      constraint: {
        ...CONSTRAINT,
        allowLabel: "10:00 ~ 12:00, 14:00 ~ 17:00",
        exclusions: [
          { startMinute: 721, endMinute: 839, label: "12:01 ~ 13:59 빈 시간", gap: true },
          { startMinute: 900, endMinute: 960, label: "15:00 ~ 16:00 제외" },
        ],
      },
    };
    const markup = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[withGap]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(markup).not.toContain("12:01 ~ 13:59 빈 시간");
    expect(markup).not.toContain("✕");
    expect(markup).toContain("가능 · 10:00 ~ 12:00");
    expect(markup).toContain("가능 · 14:00 ~ 15:00");
    expect(markup).toContain("가능 · 16:00 ~ 17:00");
  });

  it("항목이 0개여도 open 이면 빈 안내를 그리고, open=false 면 아무것도 그리지 않는다", () => {
    const emptyOpen = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[]}
        matchedItemIds={[]}
        updatedAt={null}
        onConfirm={() => {}}
      />,
    );
    expect(emptyOpen).toContain("지금 걸 수 있는 섭외 지역이 없습니다.");
    expect(emptyOpen).toContain("실시간 · 0건");

    const closed = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open={false}
        items={[item("a", "화성")]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(closed).toBe("");
  });

  it("마감·제외된 지역이 있으면 목록 아래에 「마감·제외된 지역」과 지역 이름을 그린다", () => {
    const markup = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[]}
        changes={{ newIds: [], changedIds: [], removed: ["용인", "평택"] }}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(markup).toContain("마감·제외된 지역");
    expect(markup).toContain("용인 · 평택");
    expect(markup).toContain("line-through");
    expect(markup).toContain("마감 2");
  });

  it("dialAfterConfirm 이면 확인 직후 바로 발신 안내를 보이고, 없으면 보이지 않는다", () => {
    const withDial = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[item("a", "화성")]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        dialAfterConfirm
        onConfirm={() => {}}
      />,
    );
    expect(withDial).toContain("확인을 누르면 바로 다음 번호로 전화를 겁니다.");

    const withoutDial = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[item("a", "화성")]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(withoutDial).not.toContain("확인을 누르면 바로 다음 번호로 전화를 겁니다.");
  });

  it("관리자가 직접 넣은(manual) 항목이 있으면 설명에 「관리자가 직접 넣은」이 보이고, 없으면 보이지 않는다", () => {
    const manualItem: SlackScheduleNoticeItem = { ...item("m1", "천안", false), source: "manual" };
    const withManual = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[item("a", "화성"), manualItem]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(withManual).toContain("관리자가 직접 넣은");

    const slackOnly = renderToStaticMarkup(
      <SlackTimeNoticeModal
        open
        items={[item("a", "화성")]}
        matchedItemIds={[]}
        updatedAt="2026-12-09T01:00:00.000Z"
        onConfirm={() => {}}
      />,
    );
    expect(slackOnly).not.toContain("관리자가 직접 넣은");
  });

  it("막대의 「지역·시간 안내」 단추 — 건수가 보이고, 0건이어도 눌리며, 통화 중 변경은 표식이 붙는다", () => {
    const withTwo = renderToStaticMarkup(<TimeNoticeControls count={2} deferred={false} onOpen={() => {}} />);
    expect(withTwo).toContain("지역·시간 안내");
    expect(withTwo).toContain(">2<");
    expect(withTwo).not.toContain("disabled");
    expect(withTwo).not.toContain("통화 종료 후 안내");

    const none = renderToStaticMarkup(<TimeNoticeControls count={0} deferred={false} onOpen={() => {}} />);
    expect(none).toContain("지역·시간 안내");
    expect(none).toContain(">0<");
    expect(none).not.toContain("disabled");

    const deferred = renderToStaticMarkup(<TimeNoticeControls count={1} deferred onOpen={() => {}} />);
    expect(deferred).toContain("지역·시간 변경 · 통화 종료 후 안내");
  });

  it("index.ts 가 SlackTimeNoticeModal·orderNoticeItems·NOTICE_SEEN_STORAGE_KEY 를 각 파일과 같은 값으로 내보낸다", () => {
    expect(entry.SlackTimeNoticeModal).toBe(SlackTimeNoticeModal);
    expect(entry.orderNoticeItems).toBe(orderNoticeItems);
    expect(entry.NOTICE_SEEN_STORAGE_KEY).toBe(NOTICE_SEEN_STORAGE_KEY);
  });
});

describe("오토콜 시작 — 안내를 확인하기 전에는 시작 요청을 보내지 않는다", () => {
  // 화면의 startAutocallByHand 와 같은 모양(아래 소스 계약이 같은 줄을 잠근다)
  function pressStart(store: ReturnType<typeof makeStore>, start: () => Promise<void>) {
    if (store.promptIfNeeded(() => void start())) return;
    void start();
  }

  it("안내가 있으면 시작 요청 0건 → 확인 뒤 1건", async () => {
    const store = makeStore();
    store.receive(schedule(3, [item("a", "화성")]));
    store.confirm(); // 처음 도착한 안내는 이미 확인해 둔 상태
    expect(store.getView().modalOpen).toBe(false);
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    const start = async () => {
      await fetchImpl("/api/primary-autocall/autocall/runs", { method: "POST" });
    };

    // 시작 단추는 확인해 둔 안내라도 시간 조건이 있으면 안내부터 띄우고, 시작 요청은 아직 보내지 않는다
    pressStart(store, start);
    expect(store.getView().modalOpen).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(0);

    // 안내 창이 떠 있는 동안 시작 단추를 한 번 더 눌러도 요청은 0건
    pressStart(store, start);
    expect(fetchImpl).toHaveBeenCalledTimes(0);

    store.confirm();
    await Promise.resolve();
    expect(store.getView().modalOpen).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // 같은 확인으로 두 번 시작하지 않는다
    store.confirm();
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("안내가 없으면 바로 시작 요청 1건 — 안내 창은 뜨지 않는다", async () => {
    const store = makeStore();
    store.receive(schedule(3, [item("a", "화성", false)]));
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    pressStart(store, async () => {
      await fetchImpl("/api/primary-autocall/autocall/runs", { method: "POST" });
    });
    expect(store.getView().modalOpen).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("화면 코드: 안내를 거치는 곳은 시작·한 바퀴 다시 걸기·askNoticeThenDial 세 곳뿐이고 3초 세기가 없다", () => {
    const byHand = declaration(client, "startAutocallByHand");
    expect(byHand).toContain("if (timeNotice.promptIfNeeded(() => void handleStartAutocall())) return;");
    expect(byHand).toContain("void handleStartAutocall();");
    // 막대의 시작 단추는 반드시 이 함수로 간다
    expect(client).toContain("onClick={startAutocallByHand}");
    expect(client).not.toMatch(/onClick=\{(\(\) => )?(void )?handleStartAutocall/);
    // 안내를 거치는 곳은 사람이 누른 시작·한 바퀴 다시 걸기·askNoticeThenDial 정확히 세 곳
    expect(client.match(/timeNotice\.promptIfNeeded\(/g)?.length).toBe(3);
    const ask = declaration(client, "askNoticeThenDial");
    expect(ask).toContain("{ changesOnly: true }");
    const next = declaration(client, "dialNext");
    expect(next).not.toContain("promptIfNeeded");
    // 3초 세기 흔적은 화면 코드에서 모두 제거한다
    expect(client).not.toContain("AUTO_NEXT_SECONDS");
    expect(client).not.toContain("countdownSec");
    expect(client).not.toContain("scheduleNextCall");
    expect(client).not.toContain("3초");
  });

  it("화면 코드: 통화 중(결과 창 포함, 실행 열림 제외)이면 안내를 미루고, 상태를 읽은 직후에도 받기 전에 통화 중을 먼저 알린다", () => {
    // 렌더 값 — 거는 통화·결과 대기·결과 창만 통화 중(실행이 열려 있다는 것만으로는 통화 중이 아니다)
    expect(client).toMatch(
      /const noticeCallActive =\s*Boolean\(engine\?\.current\) \|\| Boolean\(engine\?\.pendingResult\) \|\| windowPhase === "result";/,
    );
    expect(client).not.toMatch(/const noticeCallActive =[^;]*barAction/);
    expect(client).toContain("noticeCallActiveRef.current = noticeCallActive;");
    expect(client).toContain("timeNotice.reportCallState(noticeCallActive, noticeCallSig);");
    // 상태를 읽은 곳 — 받기(receive) 바로 앞에서 방금 읽은 상태로 통화 중을 알린다(실행 열림 next.run 은 뺀다)
    const reportAt = client.indexOf("timeNotice.reportCallState(\n        noticeCallActiveRef.current ||");
    const receiveCall = "timeNotice.receive(next.primary?.slackSchedule, next.primary?.slackNoticeAck);";
    const receiveAt = client.indexOf(receiveCall);
    expect(reportAt).toBeGreaterThan(0);
    expect(receiveAt).toBeGreaterThan(reportAt);
    expect(client.slice(reportAt, receiveAt)).toContain("Boolean(next.pendingResult)");
    expect(client.slice(reportAt, receiveAt)).not.toContain("next.run");
  });

  it("화면 코드: 시작 성공 뒤 사람 멈춤 검사 다음에서 arm 을 부르고, useTimeNotice 에 저장 키와 서버 확인 주소를 넘긴다", () => {
    const startDecl = declaration(client, "handleStartAutocall");
    const lastStopAfterStart = startDecl.lastIndexOf("stopRightAfterStart();");
    const armAt = startDecl.indexOf("timeNotice.arm();");
    expect(lastStopAfterStart).toBeGreaterThan(0);
    expect(armAt).toBeGreaterThan(lastStopAfterStart);

    const useNoticeStart = client.indexOf("useTimeNotice(");
    const useNoticeEnd = client.indexOf("});", useNoticeStart);
    expect(useNoticeStart).toBeGreaterThan(0);
    expect(useNoticeEnd).toBeGreaterThan(useNoticeStart);
    const useNoticeCall = client.slice(useNoticeStart, useNoticeEnd);
    expect(useNoticeCall).toContain("NOTICE_SEEN_STORAGE_KEY");
    expect(useNoticeCall).toContain("engineNoticeAck");
  });

  it("화면 코드: dialNow 는 다시 읽은 상태로 nextCallStep 을 보고 cancel 이면 걸지 않고, wait 이면 dialNextRef 로 기다림에 넘긴다", () => {
    const dialDecl = declaration(client, "dialNow");
    const fetchAt = dialDecl.indexOf("fetchEngineState()");
    const stepAt = dialDecl.indexOf("nextCallStep(latest ?? engineRef.current)");
    const noticeAt = dialDecl.indexOf("timeNotice.hasUnconfirmedChange()");
    const startAt = dialDecl.indexOf("handleStartAutocall(");
    expect(fetchAt).toBeGreaterThan(0);
    expect(stepAt).toBeGreaterThan(fetchAt);
    expect(noticeAt).toBeGreaterThan(stepAt);
    expect(startAt).toBeGreaterThan(noticeAt);

    const guard = dialDecl.slice(stepAt, startAt);
    expect(guard).toMatch(/step === "cancel"[\s\S]*?return;/);
    expect(guard).toMatch(/step === "wait"[\s\S]*?dialNextRef\.current\([\s\S]*?return;/);
    expect(client).toContain("dialNextRef.current = dialNext;");
  });
});

describe("저장 전 경고 창 — 입력 수정하기 / 그대로 저장", () => {
  it("경고 창이 어긋난 내용과 두 단추를 그린다", () => {
    const markup = renderToStaticMarkup(
      <HistoryMismatchModal
        open
        mismatch={MISMATCH}
        companyName="마루전기"
        sourceLabel="오토콜 결과 메모"
        onEdit={() => {}}
        onForceSave={() => {}}
      />,
    );
    expect(markup).toContain('role="alertdialog"');
    expect(markup).toContain("마루전기");
    expect(markup).toContain("오토콜 결과 메모");
    expect(markup).toContain("12월 16일(수) 14:00");
    expect(markup).toContain("입력 수정하기");
    expect(markup).toContain("조건 확인함 · 그대로 저장");
  });

  it("닫혀 있거나 어긋남이 없으면 아무것도 그리지 않는다", () => {
    const base = { companyName: "", sourceLabel: "", onEdit: () => {}, onForceSave: () => {} };
    expect(renderToStaticMarkup(<HistoryMismatchModal {...base} open={false} mismatch={MISMATCH} />)).toBe("");
    expect(renderToStaticMarkup(<HistoryMismatchModal {...base} open mismatch={null} />)).toBe("");
  });

  it("화면 코드: 세 저장 자리(통화 창·직접 방문·상세 메모)가 같은 검사기를 받고, 경고 창이 두 결정에 이어져 있다", () => {
    expect(client).toContain("validateBeforeSave={validatorFor(windowTarget.companyName)}");
    expect(client).toContain("validateBeforeSave={validatorFor(directVisitRow.companyName)}");
    expect(client).toContain("validateMemo={validatorFor(");
    expect(client).toContain("onEdit={onScheduleEdit}");
    expect(client).toContain("onForceSave={onScheduleForceSave}");
    // 경고 창이 떠 있는 동안 안내 창은 그 아래(안 겹치게 닫아 둔다)
    expect(client).toContain("open={timeNoticeView.modalOpen && scheduleWarning === null}");
  });

  it("화면 코드: 저장은 관문(checkBeforeSave)을 지난 뒤에만 부르고, 「입력 수정하기」면 그 자리에서 끝낸다", () => {
    const save = resultForm.slice(resultForm.indexOf("const handleSave = async"));
    const gate = save.indexOf("await checkBeforeSave(");
    const submit = save.indexOf("await onSubmit({");
    expect(gate).toBeGreaterThan(0);
    expect(submit).toBeGreaterThan(gate);
    expect(save.slice(gate, submit)).toMatch(/gate === "edit"[\s\S]*?return;/);
    // 창은 저장 요청을 직접 부르지 않고 훅의 저장만 쓴다 — 옮긴 뒤 창에 관문을 건너뛰는 옛 길이 남지 않게.
    expect(resultModal).not.toMatch(/await onSubmit\(|checkBeforeSave\(|const handleSave\b/);

    const memo = drawer.slice(drawer.indexOf("const handleAddMemo = async"));
    const memoGate = memo.indexOf("await checkBeforeSave(");
    const memoSave = memo.indexOf("await onAddComment(");
    expect(memoGate).toBeGreaterThan(0);
    expect(memoSave).toBeGreaterThan(memoGate);
    expect(memo.slice(memoGate, memoSave)).toMatch(/gate === "edit"[\s\S]*?return;/);
  });
});

describe("내 필터 칩 — ERP 적용 필터 띠", () => {
  const BASE_FILTER: ExternalPrimaryFilterSummary = {
    enabled: true,
    autoContinue: true,
    tabId: "t1",
    tabLabel: "상담조회",
    targetFilterLabels: ["지역 포함 경기·서울"],
    staffFilterLabels: ["진행상태 가망·재통화"],
    excludeStatuses: ["제외", "삭제", "중복"],
    slackAutoEnabled: true,
    slackRegions: ["경기", "서울"],
    hours: { start: "09:00", end: "19:00" },
    ringTimeoutSec: 20,
    retryMax: 2,
    retryGapDays: 1,
  };

  it("「내 필터 · …」 칩이 파란 알약(점 없음)으로 그려진다", () => {
    const mine = buildFilterChips(BASE_FILTER).find((chip) => chip.text === "내 필터 · 진행상태 가망·재통화");
    expect(mine?.tone).toBe("blue");
    const dot = filterChipDotClass(mine!.tone);
    const markup = renderToStaticMarkup(
      <span className={filterChipClass(mine!.tone)}>
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
        {mine!.text}
      </span>,
    );
    expect(markup).toContain("내 필터 · 진행상태 가망·재통화");
    expect(markup).toContain("bg-wedly-bg-blue");
    expect(markup).not.toContain("h-1.5 w-1.5");
  });

  it("화면 코드: ERP 적용 필터 카드는 PrimaryFilterSummaryCard 로 그리고 제목은 「ERP 적용 필터」다", () => {
    expect(client).toContain("<PrimaryFilterSummaryCard filterSummary={filterSummary} />");
    const markup = renderToStaticMarkup(<PrimaryFilterSummaryCard filterSummary={BASE_FILTER} />);
    expect(markup).toContain(">ERP 적용 필터</span>");
    expect(markup).not.toContain("ERP 적용 필터 (관리자 설정)");
    expect(markup).toContain("내 필터 · 진행상태 가망·재통화");
    expect(markup).toContain("bg-wedly-bg-blue");
  });
});

describe("한 바퀴 끝 — 알림 창", () => {
  const IDLE = {
    isRunning: false,
    stopping: false,
    nextPending: false,
    autoContinuing: false,
    awaitingResult: false,
    inCall: false,
    roundDone: false,
  };

  it("한 바퀴가 끝나면 막대 단추가 「처음부터 다시 걸기」(restart)로 바뀐다", () => {
    expect(controlBarAction(IDLE)).toBe("start");
    expect(controlBarAction({ ...IDLE, roundDone: true })).toBe("restart");
  });

  it("끝으로 멈추면 저절로 한 번 열리고, 같은 멈춤으로는 다시 열리지 않는다", () => {
    const watch = createRoundDoneWatch();
    const stamp = {};
    const base = {
      lastStop: null,
      roundDone: true,
      rowsStamp: stamp as object | null,
      busy: false,
      startBlocked: false,
    };
    expect(judgeRoundDoneStop(watch, base)).toBe("none"); // 첫 읽기
    const stopped = { ...base, lastStop: { stopReason: "round-done", endedAt: "2026-12-09T05:00:00.000Z" } };
    expect(judgeRoundDoneStop(watch, stopped)).toBe("refresh"); // 멈추기 전 목록은 믿지 않는다
    expect(judgeRoundDoneStop(watch, { ...stopped, rowsStamp: {} })).toBe("open");
    expect(judgeRoundDoneStop(watch, { ...stopped, rowsStamp: {} })).toBe("none");
    expect(holdRound({ done: true, called: 12, allToday: false })).toEqual({ done: true, called: 12, allToday: false });
    expect(holdRound(undefined)).toBeNull();
  });

  it("화면 코드: 다시 걸기 단추와 저절로 열기가 같은 알림 창으로 이어진다", () => {
    // restart 단추 → 창 열기
    const restartBranch = client.slice(client.indexOf('barAction === "restart" ? ('));
    expect(restartBranch.slice(0, 400)).toContain("onClick={openRoundDialog}");
    expect(declaration(client, "openRoundDialog")).toContain("setRoundSnap(holdRound(rowsData?.round))");
    // 저절로 열기
    expect(client).toContain("judgeRoundDoneStop(roundWatchRef.current");
    expect(client).toContain('else if (verdict === "open") setRoundSnap(holdRound(rowsData?.round));');
    // 창: 공용 알림 창, 다시 걸기·새 필터 설정·닫기가 연결돼 있다
    expect(client).toContain("<AutocallRoundDialog");
    expect(client).toContain("onRestart={restartRoundFromDialog}");
    expect(client).toContain("onNewFilter={openNewFilterFromDialog}");
    expect(client).toContain("onClose={() => setRoundSnap(null)}");
  });

  it("화면 코드: 한 바퀴 끝 창이 Esc 에서 맨 위로 뽑히면 화면의 Esc 처리기는 아무것도 닫지 않고 preventDefault 도 하지 않는다(창이 스스로 닫는다)", () => {
    expect(client).toContain("const roundDialogOpen = roundSnap !== null;");
    expect(client).toContain("roundDone: roundDialogOpen,");
    const start = client.indexOf("const layer = pickEscapeLayer({");
    const end = client.indexOf("document.addEventListener(\"keydown\", onKeyDown);", start);
    const handler = client.slice(start, end);
    const skipAt = handler.indexOf('if (layer === "roundDone") return;');
    const preventAt = handler.indexOf("e.preventDefault();");
    expect(skipAt).toBeGreaterThan(-1);
    expect(preventAt).toBeGreaterThan(skipAt);
    // 효과가 이 값이 바뀔 때 다시 붙는다
    expect(client).toContain("drawerOpen, roundDialogOpen]);");
  });

  it("화면 코드: 다시 걸기가 성공하면 창을 닫고 「빠지는 번호」 접기도 닫는다", () => {
    const run = declaration(client, "runRestartRound");
    expect(run).toContain("setRestartSeq((seq) => seq + 1);");
    expect(run).toContain("setRoundSnap(null);");
    expect(run).toContain("endpoints.engineRound");
  });
});

describe("「빠지는 번호 N개」 접기 — 화면 연결", () => {
  it("화면 코드: 도는 동안은 숨기고, 펼친 줄은 공용 차례·모양 함수로 그린다", () => {
    expect(client).toContain("buildSkipFold(rowsData?.counts.skipped, isRunning)");
    expect(client).toContain("aria-expanded={skipOpen}");
    expect(client).toContain("{skipButtonLabel(skipFold.total)}");
    expect(client).toContain("className={skipRowClass(item.key)}");
    expect(client).toContain("{NO_SKIP_TEXT}");
  });
});
