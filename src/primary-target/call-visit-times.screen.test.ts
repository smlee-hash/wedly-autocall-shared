// NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 화면이 같은 검사 통로·같은 안내 목록으로 통화 창에 이어 주는지 소스 계약으로 잠근다.
// 화면 전체를 띄우지 않고 연결 모양을 소스 글자로 본다. 훅의 경합·닫힘·판 바뀜 동작은 use-call-visit-times.dom.test.tsx 가 실제로 띄워 본다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as entry from "./index";

const screen = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
const noticeModal = readFileSync(new URL("./SlackTimeNoticeModal.tsx", import.meta.url), "utf8");
const resultModal = readFileSync(new URL("./PrimaryResultModal.tsx", import.meta.url), "utf8");
const hook = readFileSync(new URL("./use-time-notice.ts", import.meta.url), "utf8");

/** 화면 소스에서 `<PrimaryResultModal` 로 시작해 처음 나오는 `/>` 까지 — 모달 하나의 속성 덩어리. */
function modalBlocks(src: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = src.indexOf("<PrimaryResultModal", from);
    if (start < 0) return out;
    const end = src.indexOf("/>", start);
    out.push(src.slice(start, end < 0 ? undefined : end + 2));
    from = start + 1;
  }
}

describe("PrimaryAutocallScreen — 통화 창에 「고객 지역」·「방문 가능 시간」 잇기(NO.998)", () => {
  it("업체가 열린 통화 창의 주소로 같은 검사 통로(endpoints.scheduleCheck)를 묻고, 안내 목록 판(version)이 바뀌면 다시 묻는다", () => {
    expect(screen).toMatch(
      /useCallVisitTimes\(\s*Boolean\(windowTarget && windowRow\),\s*windowRow\?\.businessAddress \?\? "",\s*timeNoticeView\.schedule\?\.version \?\? null,\s*endpoints\.scheduleCheck,?\s*\)/,
    );
  });

  it("통화 창(attempt)에는 visitTimes 를 넘기고, 같은 안내 목록(timeNoticeView.schedule)에서 요청을 찾는다", () => {
    const attempts = modalBlocks(screen).filter((b) => b.includes('mode="attempt"'));
    expect(attempts.length).toBe(1);
    const attemptBlock = attempts[0] ?? "";
    expect(attemptBlock).toContain("visitTimes={");
    expect(attemptBlock).toContain("buildCallVisitTimesView(");
    expect(attemptBlock).toContain("answer: visitTimesAnswer");
    expect(attemptBlock).toContain("schedule: timeNoticeView.schedule");
    expect(attemptBlock).toMatch(/detailFailed:\s*windowLoadFailedId === windowTarget\.id && !windowRow/);
  });

  it("직접 방문접수 창(direct-visit)에는 넘기지 않는다", () => {
    const directs = modalBlocks(screen).filter((b) => b.includes('mode="direct-visit"'));
    expect(directs.length).toBe(1);
    const directBlock = directs[0] ?? "";
    expect(directBlock).not.toContain("visitTimes");
  });

  it("기존 안내 창 「지금 통화 업체」 표시(useMatchedNoticeItemIds)는 그대로 남아 있다", () => {
    expect(screen).toContain("useMatchedNoticeItemIds(");
    expect(screen).toContain("<SlackTimeNoticeModal");
  });

  it("안내 창과 통화 창이 같은 칩 부품(NoticeTimeChips)을 쓴다 — 칩 모양이 갈라지지 않는다", () => {
    expect(noticeModal).toContain("<NoticeTimeChips");
    expect(resultModal).toContain("<NoticeTimeChips");
    // 안내 창 안에 칩 클래스를 다시 적어 두지 않는다(한 곳에서만 고친다).
    expect(noticeModal).not.toContain("시간 제한 없음");
  });

  it("다시 묻기는 창이 닫히거나 업체가 바뀌면 멈춘다(cancelled) — 실패 뒤 한 번만", () => {
    expect(hook).toMatch(/export function useCallVisitTimes\(/);
    expect(hook).toContain("fetchCustomerVisitTimesWithRetry(");
    expect(hook).toMatch(/shouldRetry:\s*\(\)\s*=>\s*!cancelled/);
  });
});

describe("공용 꾸러미 입구 — 앱이 같은 부품을 가져다 쓸 수 있다", () => {
  it("통화 창 방문 가능 시간 부품을 내보낸다", () => {
    expect(typeof entry.useCallVisitTimes).toBe("function");
    expect(typeof entry.buildCallVisitTimesView).toBe("function");
    expect(typeof entry.NoticeTimeChips).toBe("function");
    expect(entry.CALL_VISIT_TIMES_TEXT.title).toBe("방문 가능 시간");
  });
});
