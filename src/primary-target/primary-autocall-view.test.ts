import { existsSync, readdirSync, readFileSync } from "node:fs";
import { twMerge } from "tailwind-merge";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { AUTOCALL_STAFF_RESULTS } from "../rules";
import {
  assignedDbSignature,
  PRIMARY_DISABLED_START_MESSAGE,
  PRIMARY_DISABLED_STOP_MESSAGE,
  PRIMARY_STAFF_RESULT_CHOICES,
  applyStatsDateChange,
  autoContinueFromState,
  awaitingResult,
  clearBusyIfMine,
  stoppedForAttempt,
  userStopMarker,
  buildAttemptResultToast,
  buildCallingCompanyFields,
  buildRegionBadge,
  callWindowStatus,
  callWindowTarget,
  callingCompanyTarget,
  CALL_DRAFT_LIMIT,
  forgetSavedCallDraft,
  recordCallDraft,
  rememberCallDraft,
  SAVED_ATTEMPT_LIMIT,
  buildDetailInfoItems,
  primaryDateColumn,
  buildDirectVisitToast,
  buildFilterChips,
  buildLiveBannerCopy,
  buildSummarySubtitles,
  controlBarAction,
  filterChipClass,
  filterChipDotClass,
  formatCallSpan,
  formatHistoryAt,
  formatMissingVisitFieldsError,
  formatPageRange,
  formatTodayCallLine,
  formatVisitDate,
  isBlankCallDraft,
  isPrimaryDisabled,
  isSlackRegionOn,
  listFooterNote,
  mergeStaffOptions,
  nextCallStep,
  orderSkipLabel,
  shouldDialNext,
  shouldSubmitOnEnter,
  visibleVisitFields,
  visitAtSubmitValue,
  VISIT_AT_PARTIAL_ERROR,
  pickChangedPrimaryFields,
  pickEscapeLayer,
  progressStatusDotClass,
  regionSignature,
  regionSignatureChanged,
  SHEET_FIRST_AT_UNKNOWN,
  sheetFirstAtLabel,
  shouldHoldResultAutoOpen,
  shouldNotifyPrimaryDisabled,
  sidebarNoticeInfo,
  startFailureMessage,
  stopReasonText,
  todayVisitCount,
} from "./primary-autocall-view";
import type { EngineState, ExternalPrimaryFilterSummary, ExternalPrimaryRowsData } from "./types";

const BASE_FILTER: ExternalPrimaryFilterSummary = {
  enabled: true,
  autoContinue: true,
  tabId: "t1",
  tabLabel: "상담조회",
  targetFilterLabels: ["지역 포함 경기·서울"],
  staffFilterLabels: [],
  excludeStatuses: ["제외", "삭제", "중복"],
  slackAutoEnabled: true,
  slackRegions: ["경기", "서울"],
  hours: { start: "09:00", end: "19:00" },
  ringTimeoutSec: 20,
  retryMax: 2,
  retryGapDays: 1,
};

const BASE_ENGINE: EngineState = {
  device: { model: "Galaxy", appVersion: "1.0", dialerRole: true, lastSeenAt: null, online: true },
  run: null,
  current: null,
  pendingResult: null,
  today: { totals: { calls: 10, connected: 4, noAnswer: 6, spentSec: 300 }, rows: [] },
  withinHours: true,
  lastStop: null,
  primary: { enabled: true, autoContinue: true },
  serverNow: "2026-12-07T04:00:00.000Z",
};

describe("primary-autocall-view", () => {
  it("결과 단추 목록은 공용 AUTOCALL_STAFF_RESULTS 와 같고 방문접수가 맨 앞이다", () => {
    expect(PRIMARY_STAFF_RESULT_CHOICES[0]).toBe("방문접수");
    expect([...PRIMARY_STAFF_RESULT_CHOICES].sort()).toEqual([...AUTOCALL_STAFF_RESULTS].sort());
    expect(PRIMARY_STAFF_RESULT_CHOICES).toHaveLength(AUTOCALL_STAFF_RESULTS.length);
  });

  it("멈춤 사유에 권한 회수·연결 해제·기기 변경 문구가 있다", () => {
    expect(stopReasonText("auth-revoked")).toContain("권한");
    expect(stopReasonText("unpaired")).toContain("연결");
    expect(stopReasonText("device-changed")).toContain("다른 업무폰");
  });

  it("쪽 범위 문구를 0건과 일반 페이지로 나눠 만든다", () => {
    expect(formatPageRange({ number: 1, size: 50, total: 0 })).toBe("전체 0건");
    expect(formatPageRange({ number: 1, size: 50, total: 110 })).toBe("전체 110건 중 1–50");
    expect(formatPageRange({ number: 3, size: 50, total: 110 })).toBe("전체 110건 중 101–110");
  });

  it("바뀐 칸만 골라내고 변화가 없으면 빈 객체를 돌려준다", () => {
    const row = {
      companyName: "가람테크",
      phone: "010-1234-5678",
      businessAddress: "서울 강남구",
      businessType: "법인",
    };
    expect(pickChangedPrimaryFields(row, { ...row })).toEqual({});
    expect(
      pickChangedPrimaryFields(row, {
        companyName: " 가람테크 ",
        phone: "010-9999-8888",
        businessAddress: "경기 성남시",
        businessType: "법인",
      }),
    ).toEqual({
      "04연락처": "010-9999-8888",
      businessAddress: "경기 성남시",
    });
  });

  it("직접 방문접수 알림은 handoff.status 마다 다르고 skipped 는 등록됐다고 말하지 않는다", () => {
    const created = buildDirectVisitToast("새벽정밀", { status: "created" });
    expect(created).toContain("자동 등록됐습니다");
    expect(created).toContain("#협업-하이브 알림도 함께 나갑니다");
    expect(created).not.toContain("전송됐습니다");

    const linked = buildDirectVisitToast("새벽정밀", { status: "linked" });
    expect(linked).toContain("이미 등록된 업체");
    expect(linked).toContain("#협업-하이브 알림도 함께 나갑니다");

    const synced = buildDirectVisitToast("새벽정밀", { status: "synced" });
    expect(synced).not.toContain("#협업-하이브");

    const skipped = buildDirectVisitToast("새벽정밀", { status: "skipped" });
    expect(skipped).not.toContain("등록됐습니다");
    expect(skipped).not.toContain("#협업-하이브");
  });

  it("통화 결과 저장 알림은 다음 자동 발신이 꺼져 있으면 시작 안내를 붙인다", () => {
    const visitOn = buildAttemptResultToast("새벽정밀", "방문접수", true);
    expect(visitOn).toBe("새벽정밀 방문접수를 저장했습니다. 통합 DB 관리 등록과 #협업-하이브 알림이 이어서 처리됩니다.");

    const otherOff = buildAttemptResultToast("아람로지스", "가망", false);
    expect(otherOff).toBe("아람로지스 통화 결과(가망)를 저장했습니다. 다음 업체는 「오토콜 시작」을 눌러 걸어 주세요.");
  });

  it("빠진 필수 칸 오류 문구를 시안대로 만든다", () => {
    expect(formatMissingVisitFieldsError(["주소지", "사업자유형"])).toBe(
      "통합 DB 관리 등록을 위해 빠진 필수 칸(주소지·사업자유형)을 채워 주세요.",
    );
  });

  it("지표 아래 글은 연동 켜짐·꺼짐·한 바퀴 완료에 따라 달라진다", () => {
    const rowsData: ExternalPrimaryRowsData = {
      filterSummary: BASE_FILTER,
      counts: { total: 280, filtered: 110, callable: 85, skipped: {} },
      next: { id: "r1", companyName: "마루전기" },
      page: { number: 1, size: 50, total: 110, pages: 3, query: "" },
      rows: [],
      serverNow: "2026-12-07T04:00:00.000Z",
    };
    const sub = buildSummarySubtitles(rowsData, BASE_ENGINE);
    expect(sub.filtered).toBe("전체 280건 중 필터 외 170건 차단");
    expect(sub.callable).toBe("통화 완료·제외 25건");
    expect(sub.attempts).toBe("연결 4 · 부재 자동 처리 6건");
    expect(sub.visits).toBe("통합 DB 관리 자동 등록");

    const disabled = buildSummarySubtitles(
      { ...rowsData, filterSummary: { ...BASE_FILTER, enabled: false } },
      BASE_ENGINE,
    );
    expect(disabled.filtered).toBe("ERP에서 연동이 꺼져 있습니다");
  });

  it("오늘 결과 안내는 기계 응답이 있을 때만 「· 기계 응답 N건」을 붙인다(NO.975)", () => {
    const withTotals = (machine: number | undefined): EngineState => ({
      ...BASE_ENGINE,
      today: {
        ...BASE_ENGINE.today,
        totals: { ...BASE_ENGINE.today.totals, ...(machine === undefined ? {} : { machine }) },
      },
    });
    expect(buildSummarySubtitles(null, withTotals(undefined)).attempts).toBe("연결 4 · 부재 자동 처리 6건");
    expect(buildSummarySubtitles(null, withTotals(0)).attempts).toBe("연결 4 · 부재 자동 처리 6건");
    expect(buildSummarySubtitles(null, withTotals(3)).attempts).toBe("연결 4 · 부재 자동 처리 6건 · 기계 응답 3건");
    expect(buildSummarySubtitles(null, withTotals(1200)).attempts).toBe("연결 4 · 부재 자동 처리 6건 · 기계 응답 1,200건");
    expect(buildSummarySubtitles(null, null).attempts).toBe("연결 0 · 부재 자동 처리 0건");
  });

  it("오늘 총 발신 시간·미연결 내역은 서버가 칸을 실을 때만 attemptsDetail 로 만들고 attempts 글은 그대로 둔다(NO.989)", () => {
    const withTotals = (extra: Partial<EngineState["today"]["totals"]>): EngineState => ({
      ...BASE_ENGINE,
      today: {
        ...BASE_ENGINE.today,
        totals: { ...BASE_ENGINE.today.totals, ...extra },
      },
    });

    const both = buildSummarySubtitles(
      null,
      withTotals({ dialSec: 1850, notConnectedByReason: { "no-answer": 18, rejected: 7 } }),
    );
    expect(both.attemptsDetail).toBe("총 발신 시간 30분 50초 · 미연결 부재 18 · 거절 7");
    expect(both.attempts).toBe("연결 4 · 부재 자동 처리 6건");

    const dialOnly = buildSummarySubtitles(null, withTotals({ dialSec: 1850 }));
    expect(dialOnly.attemptsDetail).toBe("총 발신 시간 30분 50초");
    expect(dialOnly.attempts).toBe("연결 4 · 부재 자동 처리 6건");

    const reasonOnly = buildSummarySubtitles(null, withTotals({ notConnectedByReason: { "no-answer": 18, rejected: 7 } }));
    expect(reasonOnly.attemptsDetail).toBe("미연결 부재 18 · 거절 7");
    expect(reasonOnly.attempts).toBe("연결 4 · 부재 자동 처리 6건");

    // 1시간이 넘으면 콜 통계 탭과 같은 「N시간 M분」(같은 화면 두 탭이 같은 숫자를 같은 꼴로)
    const dialLong = buildSummarySubtitles(null, withTotals({ dialSec: 7325, notConnectedByReason: { "no-answer": 1200 } }));
    expect(dialLong.attemptsDetail).toBe("총 발신 시간 2시간 2분 · 미연결 부재 1,200");

    const dialZero = buildSummarySubtitles(null, withTotals({ dialSec: 0 }));
    expect(dialZero.attemptsDetail).toBe("총 발신 시간 0초");
    expect(dialZero.attempts).toBe("연결 4 · 부재 자동 처리 6건");

    const legacy = buildSummarySubtitles(null, BASE_ENGINE);
    expect(legacy.attemptsDetail).toBe(undefined);
    expect("attemptsDetail" in legacy).toBe(false);
    expect(legacy.attempts).toBe("연결 4 · 부재 자동 처리 6건");

    const emptyReason = buildSummarySubtitles(null, withTotals({ notConnectedByReason: {} }));
    expect(emptyReason.attemptsDetail).toBe(undefined);
    expect("attemptsDetail" in emptyReason).toBe(false);

    const noEngine = buildSummarySubtitles(null, null);
    expect(noEngine.attemptsDetail).toBe(undefined);
    expect(noEngine.attempts).toBe("연결 0 · 부재 자동 처리 0건");
  });

  it("필터 칩에 기준 탭·지역·슬랙 연동·제외 상태·발신 시간을 담는다", () => {
    const chips = buildFilterChips(BASE_FILTER).map((c) => c.text);
    expect(chips).toContain("기준 탭: 상담조회");
    expect(chips).toContain("지역 포함 경기·서울");
    expect(chips).toContain("슬랙 지역 자동 연동 ON (경기·서울)");
    expect(chips).toContain("제외 상태: 제외·삭제·중복");
    expect(chips).toContain("발신 시간: 평일 09:00~19:00");

    const nation = buildFilterChips({
      ...BASE_FILTER,
      targetFilterLabels: [],
      slackAutoEnabled: false,
      excludeStatuses: [],
    }).map((c) => c.text);
    expect(nation).toContain("지역: 전국");
    expect(nation.some((t) => t.startsWith("제외 상태"))).toBe(false);
  });

  it("내 오토콜 필터는 「내 필터 · …」 파란 칩으로 관리자 대상 조건 칩 바로 뒤에 붙는다", () => {
    const chips = buildFilterChips({
      ...BASE_FILTER,
      staffFilterLabels: ["진행상태 가망·재통화", "업종 제조업"],
    });
    const texts = chips.map((c) => c.text);
    expect(texts).toContain("내 필터 · 진행상태 가망·재통화");
    expect(texts).toContain("내 필터 · 업종 제조업");
    // 차례: 기준 탭 → 관리자 대상 조건 → 내 필터 → (나머지)
    expect(texts.indexOf("기준 탭: 상담조회")).toBeLessThan(texts.indexOf("지역 포함 경기·서울"));
    expect(texts.indexOf("지역 포함 경기·서울")).toBeLessThan(texts.indexOf("내 필터 · 진행상태 가망·재통화"));
    expect(texts.indexOf("내 필터 · 업종 제조업")).toBeLessThan(texts.indexOf("발신 시간: 평일 09:00~19:00"));
    const mine = chips.filter((c) => c.text.startsWith("내 필터 · "));
    expect(mine.map((c) => c.tone)).toEqual(["blue", "blue"]);
    expect(new Set(chips.map((c) => c.key)).size).toBe(chips.length);
  });

  it("내 필터가 비었거나 칸이 없으면(옛 ERP) 내 필터 칩이 없다", () => {
    expect(buildFilterChips(BASE_FILTER).some((c) => c.text.startsWith("내 필터"))).toBe(false);
    const old = { ...BASE_FILTER } as Partial<ExternalPrimaryFilterSummary>;
    delete old.staffFilterLabels;
    expect(buildFilterChips(old as ExternalPrimaryFilterSummary).some((c) => c.text.startsWith("내 필터"))).toBe(false);
  });

  it("내 필터가 지역을 좁혔으면 「지역: 전국」 칩을 붙이지 않는다", () => {
    const narrowed = buildFilterChips({
      ...BASE_FILTER,
      targetFilterLabels: [],
      slackAutoEnabled: false,
      staffFilterLabels: ["지역 포함 화성"],
    }).map((c) => c.text);
    expect(narrowed).toContain("내 필터 · 지역 포함 화성");
    expect(narrowed).not.toContain("지역: 전국");
  });

  it("파란 칩은 점 없는 파란 알약, 나머지는 흰 알약 + 색 점", () => {
    expect(filterChipClass("blue")).toContain("border-wedly-bd-blue bg-wedly-bg-blue");
    expect(filterChipClass("blue")).toContain("text-wedly-accent-ink");
    expect(filterChipDotClass("blue")).toBeNull();
    expect(filterChipClass("accent")).toContain("bg-white");
    expect(filterChipDotClass("accent")).toBe("bg-wedly-accent");
    expect(filterChipDotClass("green")).toBe("bg-wedly-green");
    expect(filterChipDotClass("gold")).toBe("bg-wedly-gold-ink");
    expect(filterChipDotClass("muted")).toBe("bg-wedly-muted");
  });

  it("라이브 띠 문구에는 이어걸기·초 뒤 말이 없고, 다음 번호 대기·업무폰 보류·부재 갈래를 규칙대로 만든다", () => {
    const target = { id: "r2", companyName: "아람로지스" };
    const call: NonNullable<EngineState["current"]> = {
      id: "a1",
      entryId: "e1",
      companyName: "마루전기",
      phoneMasked: "010-****-2222",
      status: "active",
      startedAt: "2026-12-07T04:00:00Z",
      answeredAt: "2026-12-07T04:00:10Z",
    };
    const runningRun: NonNullable<EngineState["run"]> = {
      id: "run1",
      listId: "t1",
      listLabel: "상담조회",
      filterCount: 10,
      status: "running",
      startedAt: "2026-12-07T04:00:00Z",
    };

    const callWait = buildLiveBannerCopy({ ...BASE_ENGINE, current: call }, "call", target);
    expect(callWait).toEqual({
      kind: "next",
      dotTone: "green",
      title: "통화 중 · 마루전기 (010-****-2222)",
      description: "결과를 저장했습니다. 통화가 끝나면 바로 다음 번호로 전화를 겁니다.",
      pillText: "통화가 끝나면 바로 발신",
    });

    const callWaitEnded = buildLiveBannerCopy(BASE_ENGINE, "call", target);
    expect(callWaitEnded).toEqual({
      kind: "next",
      dotTone: "accent",
      title: "다음 업체 · 아람로지스",
      description: "결과를 저장했습니다. 바로 다음 번호로 전화를 겁니다.",
      pillText: "바로 발신",
    });

    const noticeWait = buildLiveBannerCopy(BASE_ENGINE, "notice", target);
    expect(noticeWait).toEqual({
      kind: "next",
      dotTone: "accent",
      title: "다음 업체 · 아람로지스",
      description: "섭외 지역·시간 변경 안내를 확인하면 바로 다음 번호로 전화를 겁니다.",
      pillText: "안내 확인 후 발신",
    });

    const dialWait = buildLiveBannerCopy(BASE_ENGINE, "dial", target);
    expect(dialWait).toEqual({
      kind: "next",
      dotTone: "accent",
      title: "다음 업체 · 아람로지스",
      description: "결과를 저장했습니다. 바로 다음 번호로 전화를 겁니다.",
      pillText: "바로 발신",
    });

    const holdingEngine: EngineState = {
      ...BASE_ENGINE,
      run: runningRun,
      primary: { enabled: true, autoContinue: true, slackNoticeAck: { sig: null, holding: true } },
    };
    const holding = buildLiveBannerCopy(holdingEngine, null, null);
    expect(holding).toEqual({
      kind: "holding",
      dotTone: "accent",
      title: "섭외 지역·시간 변경 확인 필요",
      description: "섭외 지역·시간이 바뀌어 다음 번호를 잠시 멈췄습니다. 안내를 확인하면 이어서 겁니다.",
      pillText: "안내 확인 후 발신",
    });

    // holding 이어도 current 가 있으면 connected / dialing 이 먼저다
    expect(buildLiveBannerCopy({ ...holdingEngine, current: call }, null, null)?.kind).toBe("connected");
    expect(
      buildLiveBannerCopy({ ...holdingEngine, current: { ...call, status: "dialing", answeredAt: null } }, null, null)?.kind,
    ).toBe("dialing");

    // 실행이 닫혔으면 holding 이어도 null
    expect(buildLiveBannerCopy({ ...holdingEngine, run: null }, null, null)).toBeNull();
    expect(buildLiveBannerCopy({ ...holdingEngine, run: { ...runningRun, status: "stopped" } }, null, null)).toBeNull();

    const noAnswer = buildLiveBannerCopy(
      {
        ...BASE_ENGINE,
        run: runningRun,
        today: {
          totals: { calls: 2, connected: 1, noAnswer: 1, spentSec: 60 },
          rows: [
            { id: "a1", at: "2026-12-07T04:01:00Z", companyName: "옛업체", phoneMasked: "010-****-1111", result: "가망", ringSec: 5, talkSec: 30, connected: true },
            { id: "a2", at: "2026-12-07T04:03:00Z", companyName: "마루전기", phoneMasked: "010-****-2222", result: "부재", ringSec: 20, talkSec: 0, connected: false },
          ],
        },
      },
      null,
      null,
    );
    expect(noAnswer?.title).toBe("부재 자동 기록 완료 · 마루전기 → 다음 업체 자동 발신");
    expect(noAnswer?.description).toBe("기다림 없이 다음 번호로 자동으로 넘어갑니다.");

    const preparing = buildLiveBannerCopy({ ...BASE_ENGINE, run: runningRun }, null, null);
    expect(preparing?.kind).toBe("preparing");

    const allCopies = [callWait, callWaitEnded, noticeWait, dialWait, holding, noAnswer, preparing];
    for (const copy of allCopies) {
      const text = `${copy?.title ?? ""} ${copy?.description ?? ""} ${copy?.pillText ?? ""}`;
      expect(text).not.toContain("이어걸기");
      expect(text).not.toContain("초 뒤");
    }
  });

  it("진행상태 점 색과 사이드바 안내 상자를 규칙대로 고른다", () => {
    expect(progressStatusDotClass("방문접수", true)).toBe("bg-wedly-accent");
    expect(progressStatusDotClass("가망", false)).toBe("bg-wedly-green");
    // 시안: 부재·재통화 = 금색 글자색(--gold-ink), 그 밖 = 보라
    expect(progressStatusDotClass("부재", false)).toBe("bg-wedly-gold-ink");
    expect(progressStatusDotClass("재통화", false)).toBe("bg-wedly-gold-ink");
    expect(progressStatusDotClass("수신거부", false)).toBe("bg-wedly-red");
    expect(progressStatusDotClass("결번", false)).toBe("bg-wedly-red");
    expect(progressStatusDotClass("거절", false)).toBe("bg-wedly-red");
    expect(progressStatusDotClass("상담조회", false)).toBe("bg-wedly-purple");
    expect(progressStatusDotClass("보류", false)).toBe("bg-wedly-purple");
    expect(progressStatusDotClass("", false)).toBe("bg-wedly-purple");

    expect(sidebarNoticeInfo(true, "리플로", false, "/primary-autocall")?.title).toBe("리플로 전용 권한 적용됨");
    expect(sidebarNoticeInfo(true, "리플로", false, "/primary-autocall")?.body).toBe(
      "다른 메뉴와 전체 1차 DB는 보이지 않습니다.",
    );
    expect(sidebarNoticeInfo(true, "", false, "/primary-autocall")?.title).toBe("전용 권한 적용됨");
    expect(sidebarNoticeInfo(false, "", true, "/primary-autocall")?.title).toBe("최고 관리자 보기");
    expect(sidebarNoticeInfo(false, "", true, "/primary-autocall")?.body).toBe(
      "이 탭의 「접근 권한 설정」에서 허용 계정과 소속을 정합니다.",
    );
    expect(sidebarNoticeInfo(false, "", true, "/")).toBeNull();
  });
});

describe("시안 동작 — 창 열림·연동 꺼짐·날짜 칸·표기", () => {
  it("통화 결과 창은 목록 화면일 때만 저절로 연다 — 콜 통계 화면에서 새 결과 대기가 생기면 닫아 두고 띠 단추로 연다", () => {
    expect(shouldHoldResultAutoOpen(null, "att1", "stats")).toBe(true);
    expect(shouldHoldResultAutoOpen(null, "att1", "list")).toBe(false);
    // 이미 본 결과 대기는 화면을 옮겨도 다시 판단하지 않는다(띠 단추로 연 창을 닫아 버리지 않게)
    expect(shouldHoldResultAutoOpen("att1", "att1", "stats")).toBe(false);
    expect(shouldHoldResultAutoOpen("att1", null, "stats")).toBe(false);
    expect(shouldHoldResultAutoOpen("att1", "att2", "stats")).toBe(true);
  });

  it("오토콜이 도는 중에 ERP 연동이 켜짐→꺼짐으로 바뀐 순간에만 멈춤 알림을 띄운다", () => {
    expect(shouldNotifyPrimaryDisabled(true, false, true)).toBe(true);
    expect(shouldNotifyPrimaryDisabled(true, false, false)).toBe(false);
    expect(shouldNotifyPrimaryDisabled(false, false, true)).toBe(false);
    expect(shouldNotifyPrimaryDisabled(null, false, true)).toBe(false);
    expect(shouldNotifyPrimaryDisabled(true, true, true)).toBe(false);
    expect(PRIMARY_DISABLED_STOP_MESSAGE).toBe("ERP에서 연동을 꺼 오토콜을 멈췄습니다.");
  });

  it("연동이 꺼진 채 시작하면 시작하지 않고 시안 문구를 낸다 — 서버 409 EXTERNAL_PRIMARY_DISABLED 도 같은 문구", () => {
    expect(isPrimaryDisabled({ ...BASE_ENGINE, primary: { enabled: false, autoContinue: true } }, true)).toBe(true);
    expect(isPrimaryDisabled(BASE_ENGINE, false)).toBe(true);
    expect(isPrimaryDisabled(BASE_ENGINE, true)).toBe(false);
    expect(isPrimaryDisabled(null, undefined)).toBe(false);
    expect(PRIMARY_DISABLED_START_MESSAGE).toBe("ERP에서 연동이 꺼져 있어 오토콜을 시작할 수 없습니다.");

    expect(startFailureMessage("EXTERNAL_PRIMARY_DISABLED", "컨설턴트 앱 1차 DB 오토콜 연동이 꺼져 있습니다.", false)).toBe(
      PRIMARY_DISABLED_START_MESSAGE,
    );
    // 결과 저장 뒤 자동으로 다음 번호를 걸다 막힌 것은 「멈췄습니다」로 알린다(시안 next())
    expect(startFailureMessage("EXTERNAL_PRIMARY_DISABLED", "x", true)).toBe(PRIMARY_DISABLED_STOP_MESSAGE);
    expect(startFailureMessage("NO_DEVICE", "업무폰이 없습니다.", false)).toBe("업무폰이 없습니다.");
    expect(startFailureMessage(undefined, undefined, false)).toBe("오토콜을 시작하지 못했습니다.");
  });

  it("콜 통계 날짜 칸 — 빈 값은 무시, 오늘 뒤는 오늘로, 시작일이 종료일보다 늦으면 맞춰 준다", () => {
    const TODAY = "2026-12-08";
    const cur = { from: "2026-12-01", to: "2026-12-05" };
    expect(applyStatsDateChange(cur, "from", "", TODAY)).toBeNull();
    expect(applyStatsDateChange(cur, "from", "2026-12-03", TODAY)).toEqual({ from: "2026-12-03", to: "2026-12-05" });
    expect(applyStatsDateChange(cur, "from", "2026-12-07", TODAY)).toEqual({ from: "2026-12-07", to: "2026-12-07" });
    expect(applyStatsDateChange(cur, "to", "2026-11-20", TODAY)).toEqual({ from: "2026-11-20", to: "2026-11-20" });
    expect(applyStatsDateChange(cur, "to", "2026-12-31", TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
  });

  it("시간 표기는 콜 통계와 같은 「N시간 M분」「M분 S초」「S초」, 값이 없으면 「-」", () => {
    expect(formatCallSpan(null)).toBe("-");
    expect(formatCallSpan(Number.NaN)).toBe("-");
    expect(formatCallSpan(0)).toBe("0초");
    expect(formatCallSpan(25)).toBe("25초");
    expect(formatCallSpan(63)).toBe("1분 3초");
    expect(formatCallSpan(3725)).toBe("1시간 2분");
  });

  it("오늘 통화 내역 한 줄은 「번호 · 시각 · 울림 ○ · 통화 ○」이고 통화 0초는 「-」", () => {
    expect(formatTodayCallLine({ phoneMasked: "010-****-2222", time: "13:05", ringSec: 25, talkSec: 0 })).toBe(
      "010-****-2222 · 13:05 · 울림 25초 · 통화 -",
    );
    expect(formatTodayCallLine({ phoneMasked: "010-****-1111", time: "09:12", ringSec: 8, talkSec: 75 })).toBe(
      "010-****-1111 · 09:12 · 울림 8초 · 통화 1분 15초",
    );
  });

  it("상세 「업체 기본 정보」는 시안 순서 열 칸 + 「구글 시트 첫 등록일」(사업자번호 다음)이고 빈 값은 「—」", () => {
    const items = buildDetailInfoItems({
      companyName: "마루전기",
      ceoName: "",
      phone: "010-1234-5678",
      businessAddress: "",
      businessType: "법인",
      progressStatus: "",
      bizno: "123-45-67890",
      sheetFirstAt: "2025-08-01",
      mainBusiness: "제조업",
      lastYearRevenue: "3억",
      employeeCount: "",
      customerMessage: "",
    });
    expect(items.map((i) => i.label)).toEqual([
      "상호명",
      "대표자명",
      "연락처",
      "사업장 주소",
      "사업자유형",
      "진행상태",
      "사업자번호",
      "구글 시트 첫 등록일",
      "주업종",
      "규모",
      "고객 메시지",
    ]);
    expect(items.map((i) => i.value)).toEqual([
      "마루전기",
      "—",
      "010-1234-5678",
      "—",
      "법인",
      "—",
      "123-45-67890",
      "2025-08-01",
      "제조업",
      "매출 3억",
      "—",
    ]);
  });

  it("Esc 는 위에 뜬 창 하나만 닫는다 — 보이는 맨 위 창부터(접근 권한 → 오늘 통화 → 업무폰 → 페어링 → 한 바퀴 끝 → 방문접수 → 통화 창 → 상세 패널)", () => {
    const none = {
      redial: false, roundDone: false, result: false, calling: false, directVisit: false, pairing: false, device: false, today: false, access: false, drawer: false,
    };
    expect(pickEscapeLayer(none)).toBeNull();
    // 작은 창은 같은 z-50 이어도 화면 코드에서 통화 창 뒤에 그려져 그 위에 보인다 — 오늘 통화 창과 통화 결과 창이 같이 열리면 오늘 통화 창부터 닫는다
    expect(pickEscapeLayer({ ...none, today: true, result: true })).toBe("today");
    expect(pickEscapeLayer({ ...none, today: true, calling: true })).toBe("today");
    expect(pickEscapeLayer({ ...none, device: true, result: true })).toBe("device");
    expect(pickEscapeLayer({ ...none, pairing: true, result: true })).toBe("pairing");
    expect(pickEscapeLayer({ ...none, directVisit: true, result: true })).toBe("directVisit");
    expect(pickEscapeLayer({ ...none, directVisit: true, calling: true })).toBe("directVisit");
    expect(pickEscapeLayer({ ...none, access: true, result: true })).toBe("access");
    // 작은 창끼리는 나중에 그려진 것이 위 — 접근 권한 > 오늘 통화 > 업무폰 > 페어링 > 방문접수
    expect(pickEscapeLayer({ ...none, access: true, today: true })).toBe("access");
    expect(pickEscapeLayer({ ...none, today: true, device: true })).toBe("today");
    expect(pickEscapeLayer({ ...none, device: true, pairing: true })).toBe("device");
    expect(pickEscapeLayer({ ...none, pairing: true, directVisit: true })).toBe("pairing");
    // 통화 창(결과·통화 단계)은 작은 창 아래, 상세 패널 위
    expect(pickEscapeLayer({ ...none, drawer: true, result: true })).toBe("result");
    expect(pickEscapeLayer({ ...none, drawer: true, calling: true })).toBe("calling");
    expect(pickEscapeLayer({ ...none, calling: true, result: true })).toBe("result");
    expect(pickEscapeLayer({ ...none, drawer: true, directVisit: true })).toBe("directVisit");
    expect(pickEscapeLayer({ ...none, drawer: true, today: true })).toBe("today");
    expect(pickEscapeLayer({ ...none, drawer: true })).toBe("drawer");
    expect(pickEscapeLayer({ ...none, access: true })).toBe("access");
  });

  it("Esc — 둘씩 짝지어 열면 항상 위 차례의 것이 먼저 뽑힌다(순서 표 전체)", () => {
    const none = {
      redial: false, roundDone: false, result: false, calling: false, directVisit: false, pairing: false, device: false, today: false, access: false, drawer: false,
    };
    const topToBottom = ["access", "today", "device", "pairing", "roundDone", "directVisit", "result", "calling", "drawer"] as const;
    for (let i = 0; i < topToBottom.length; i += 1) {
      for (let j = i + 1; j < topToBottom.length; j += 1) {
        expect(pickEscapeLayer({ ...none, [topToBottom[i]]: true, [topToBottom[j]]: true })).toBe(topToBottom[i]);
      }
      // 모두 열려 있으면 맨 위 하나, 위에서부터 하나씩 닫으면 차례대로 나온다
      const open = { ...none };
      for (const layer of topToBottom.slice(i)) open[layer] = true;
      expect(pickEscapeLayer(open)).toBe(topToBottom[i]);
    }
  });

  it("Esc — 「한 바퀴 끝 창」은 상세 패널·방문접수·통화 창 위, 페어링·업무폰·오늘 통화·접근 권한 아래다(화면 처리기는 아무것도 닫지 않는다)", () => {
    const none = {
      redial: false, roundDone: false, result: false, calling: false, directVisit: false, pairing: false, device: false, today: false, access: false, drawer: false,
    };
    // 한 바퀴 끝 창(z-50)은 상세 패널(z-40) 위에 뜬다 — 첫 Esc 가 아래 상세 패널을 닫으면 안 된다
    expect(pickEscapeLayer({ ...none, drawer: true, roundDone: true })).toBe("roundDone");
    expect(pickEscapeLayer({ ...none, roundDone: true })).toBe("roundDone");
    // 그림 순서상 이 창 아래에 깔리는 통화 창·방문접수 창도 마찬가지
    expect(pickEscapeLayer({ ...none, drawer: true, directVisit: true, roundDone: true })).toBe("roundDone");
    expect(pickEscapeLayer({ ...none, result: true, roundDone: true })).toBe("roundDone");
    expect(pickEscapeLayer({ ...none, calling: true, roundDone: true })).toBe("roundDone");
    // 이 창보다 나중에 그려져 위에 덮이는 페어링·업무폰·오늘 통화·접근 권한 창이 같이 떠 있으면 그 창이 먼저 뽑히고 한 바퀴 끝 창은 그대로 남는다(0.9.4)
    for (const above of ["pairing", "device", "today", "access"] as const) {
      expect(pickEscapeLayer({ ...none, drawer: true, roundDone: true, [above]: true }), `${above} 위 · roundDone 아래`).toBe(above);
    }
    // 한 바퀴 끝 창이 닫히면 상세 패널은 그대로 남아 다음 Esc 가 그것을 닫는다
    expect(pickEscapeLayer({ ...none, drawer: true })).toBe("drawer");
  });

  it("히스토리 시각 — 1분 안은 「방금」, 한국 시간 오늘은 「오늘 시:분」, 그 밖은 월.일 시:분", () => {
    const now = Date.parse("2026-12-08T05:00:30Z");
    expect(formatHistoryAt("2026-12-08T05:00:00Z", now)).toBe("방금");
    expect(formatHistoryAt("2026-12-08T05:00:35Z", now)).toBe("방금");
    expect(formatHistoryAt("2026-12-08T04:59:00Z", now)).toBe("오늘 13:59");
    // 한국 시간 자정 직후(전날 15:00Z)는 오늘, 그 앞은 어제 날짜
    expect(formatHistoryAt("2026-12-07T15:00:00Z", now)).toBe("오늘 00:00");
    expect(formatHistoryAt("2026-12-07T14:59:00Z", now)).toBe("12. 07. 23:59");
    expect(formatHistoryAt("2026-12-05T05:20:00Z", now)).toBe("12. 05. 14:20");
    expect(formatHistoryAt("", now)).toBe("");
    expect(formatHistoryAt("잘못된 값", now)).toBe("잘못된 값");
  });

  it("방문접수 등록일은 한국 날짜만 「2026. 12. 07」 꼴로 적는다", () => {
    expect(formatVisitDate("2026-12-07T04:00:00Z")).toBe("2026. 12. 07");
    expect(formatVisitDate("2026-12-07T15:30:00Z")).toBe("2026. 12. 08");
    expect(formatVisitDate("")).toBe("—");
    expect(formatVisitDate("잘못된 값")).toBe("—");
  });

  it("통화 중에는 결과 대기로 보지 않고, 통화가 끝나야 결과 창·「통화 결과 입력」을 연다", () => {
    const pending = { id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", status: "active", talkSec: 0 };
    const talking = {
      id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222",
      status: "active", startedAt: "2026-12-07T04:00:00Z", answeredAt: "2026-12-07T04:00:10Z",
    };
    expect(awaitingResult(null)).toBeNull();
    expect(awaitingResult({ ...BASE_ENGINE, pendingResult: null })).toBeNull();
    expect(awaitingResult({ ...BASE_ENGINE, current: talking, pendingResult: pending })).toBeNull();
    expect(awaitingResult({ ...BASE_ENGINE, current: null, pendingResult: pending })).toBeNull();
    const ended = { ...pending, status: "ended", talkSec: 42 };
    expect(awaitingResult({ ...BASE_ENGINE, current: null, pendingResult: ended })).toEqual(ended);
    expect(awaitingResult({ ...BASE_ENGINE, current: { ...talking, status: "active" }, pendingResult: ended })).toBeNull();
  });
});

describe("결과를 저장한 뒤 다음 번호로 넘어가기", () => {
  const CALL: NonNullable<EngineState["current"]> = {
    id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222",
    status: "active", startedAt: "2026-12-07T04:00:00Z", answeredAt: "2026-12-07T04:00:10Z",
  };
  const RUN: NonNullable<EngineState["run"]> = {
    id: "r1", listId: "t1", listLabel: "상담조회", filterCount: 1, status: "running", startedAt: "2026-12-07T04:00:00Z",
  };

  it("통화가 이어지면 기다리고, 끊기면 바로 걸고, 이미 돌고 있으면 또 시작하지 않는다", () => {
    expect(nextCallStep({ run: null, current: CALL })).toBe("wait");
    expect(nextCallStep({ run: null, current: null })).toBe("dial");
    expect(nextCallStep(null)).toBe("dial");
    expect(nextCallStep({ run: RUN, current: CALL })).toBe("cancel");
    expect(nextCallStep({ run: { ...RUN, status: "stopped" }, current: null })).toBe("dial");
  });

  it("다음 번호를 걸기 직전에 ERP 에서 자동 이어 걸기가 꺼져 있으면 알림 없이 걸지 않는다", () => {
    expect(shouldDialNext({ ...BASE_ENGINE, primary: { enabled: true, autoContinue: false } })).toBe(false);
    expect(shouldDialNext({ ...BASE_ENGINE, primary: { enabled: true, autoContinue: true } })).toBe(true);
    // 연동 자체가 꺼진 경우는 시작 함수가 「멈췄습니다」 알림을 띄우도록 넘긴다
    expect(shouldDialNext({ ...BASE_ENGINE, primary: { enabled: false, autoContinue: true } })).toBe(true);
    // 설정을 읽지 못하면 예전처럼 건다(서버가 다시 판단)
    expect(shouldDialNext(null)).toBe(true);
    expect(shouldDialNext({ ...BASE_ENGINE, primary: undefined })).toBe(true);
  });

  it("통화가 이어지는 동안에는 「몇 초 뒤」라고 말하지 않는다", () => {
    const copy = buildLiveBannerCopy({ ...BASE_ENGINE, current: CALL }, "call", { id: "r2", companyName: "아람로지스" });
    expect(copy?.title).toContain("마루전기");
    expect(copy?.pillText).toBe("통화가 끝나면 바로 발신");
    expect(`${copy?.title ?? ""} ${copy?.description ?? ""} ${copy?.pillText ?? ""}`).not.toContain("초 뒤");
  });
});

describe("제어 막대 단추 고르기", () => {
  const IDLE = {
    isRunning: false,
    stopping: false,
    nextPending: false,
    autoContinuing: false,
    awaitingResult: false,
    inCall: false,
    roundDone: false,
  };

  it("통화 중(talking)은 이어 걸기가 켜져 있으면 한 바퀴를 다 돌았어도 「멈춤」, 사람이 멈췄으면 「시작」", () => {
    expect(controlBarAction({ ...IDLE, autoContinuing: true, inCall: true })).toBe("stop");
    expect(controlBarAction({ ...IDLE, autoContinuing: true, inCall: true, roundDone: true })).toBe("stop");
    expect(controlBarAction({ ...IDLE, autoContinuing: false, inCall: true })).toBe("start");
  });

  it("걸지 않으면 「시작」, 거는 중이면 「멈춤」", () => {
    expect(controlBarAction(IDLE)).toBe("start");
    expect(controlBarAction({ ...IDLE, isRunning: true })).toBe("stop");
  });

  it("결과 대기는 이어 걸기가 켜져 있으면 「멈춤」, 사람이 멈췄으면 「시작」", () => {
    expect(controlBarAction({ ...IDLE, autoContinuing: true, awaitingResult: true })).toBe("stop");
    expect(controlBarAction({ ...IDLE, autoContinuing: false, awaitingResult: true })).toBe("start");
  });

  it("다음 번호 대기 중에는 한 바퀴를 다 돌았어도 「멈춤」", () => {
    expect(controlBarAction({ ...IDLE, nextPending: true })).toBe("stop");
    expect(controlBarAction({ ...IDLE, nextPending: true, roundDone: true })).toBe("stop");
  });

  it("걸지 않고 한 바퀴를 다 돌았으면 「다시 걸기」", () => {
    expect(controlBarAction({ ...IDLE, roundDone: true })).toBe("restart");
    expect(controlBarAction({ ...IDLE, awaitingResult: true, roundDone: true })).toBe("restart");
  });

  it("이어 걸기만 켜져 있고 결과 대기도 다음 번호 대기도 아니면 「시작」", () => {
    expect(controlBarAction({ ...IDLE, autoContinuing: true })).toBe("start");
  });

  it("멈춤 요청이 끝날 때까지는 「멈춤」 — 두 번 눌러도 바로 걸리지 않게", () => {
    expect(controlBarAction({ ...IDLE, stopping: true })).toBe("stop");
    expect(controlBarAction({ ...IDLE, stopping: true, roundDone: true })).toBe("stop");
  });
});

describe("sheetFirstAtLabel — 구글 시트 첫 등록일", () => {
  it("YYYY-MM-DD 는 그대로 보인다", () => {
    expect(sheetFirstAtLabel("2025-08-01")).toBe("2025-08-01");
    expect(sheetFirstAtLabel(" 2024-01-26 ")).toBe("2024-01-26");
  });

  it("비었거나 칸이 없거나(옛 ERP) 다른 꼴이면 「확인 안 됨」 — 등록일·시각으로 대신 채우지 않는다", () => {
    expect(SHEET_FIRST_AT_UNKNOWN).toBe("확인 안 됨");
    for (const v of ["", "  ", undefined, "2025-08-01T00:00:00.000Z", "2025.08.01", "8월 1, 2025"]) {
      expect(sheetFirstAtLabel(v)).toBe(SHEET_FIRST_AT_UNKNOWN);
    }
  });

  it("날짜 칸은 도우미만 쓴다 — 1차 DB 는 sheetFirstAt, 지정 DB 는 uploadedAt 이고 등록일(registeredAt)로 대신 채우지 않는다", () => {
    const row = { sheetFirstAt: "", uploadedAt: "", registeredAt: "2026-12-01" };
    expect(primaryDateColumn(false).label).toBe("구글 시트 첫 등록일");
    expect(primaryDateColumn(false).value({ ...row, uploadedAt: "2026-12-20" })).toBe(SHEET_FIRST_AT_UNKNOWN);
    expect(primaryDateColumn(false).value({ ...row, sheetFirstAt: "2024-09-03" })).toBe("2024-09-03");
    expect(primaryDateColumn(true).label).toBe("DB 올린 날");
    expect(primaryDateColumn(true).value({ ...row, sheetFirstAt: "2024-09-03" })).toBe(SHEET_FIRST_AT_UNKNOWN);
    expect(primaryDateColumn(true).value({ ...row, uploadedAt: "2026-12-20" })).toBe("2026-12-20");
    for (const file of ["./PrimaryAutocallScreen.tsx", "./BlockedNumbersPanel.tsx"]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(source, file).toContain("dateColumn.value(row)");
      expect(source, file).not.toMatch(/registeredAt|sheetFirstAt|uploadedAt/);
    }
  });

  it("상세 패널은 sheetFirstAt 만 보고 날짜를 그린다 — 비었으면 「확인 안 됨」, ERP 등록일이 있어도 쓰지 않는다", () => {
    const base = {
      companyName: "마루전기",
      ceoName: "",
      phone: "",
      businessAddress: "",
      businessType: "",
      progressStatus: "",
      bizno: "",
      mainBusiness: "",
      lastYearRevenue: "",
      employeeCount: "",
      customerMessage: "",
    };
    const registeredOnly = { ...base, registeredAt: "2026-12-01" };
    const dateOf = (row: Parameters<typeof buildDetailInfoItems>[0]) =>
      buildDetailInfoItems(row).find((i) => i.label === "구글 시트 첫 등록일")?.value;
    expect(dateOf({ ...base, sheetFirstAt: "2024-09-03" })).toBe("2024-09-03");
    expect(dateOf(registeredOnly)).toBe(SHEET_FIRST_AT_UNKNOWN);
    expect(dateOf({ ...base, sheetFirstAt: "" })).toBe(SHEET_FIRST_AT_UNKNOWN);
    // 상세 패널은 목록 함수로만 그린다 — 따로 날짜 칸을 만들지 않는다
    const drawer = readFileSync(new URL("./PrimaryDetailDrawer.tsx", import.meta.url), "utf8");
    expect(drawer).toContain("buildDetailInfoItems(row)");
    expect(drawer).not.toMatch(/sheetFirstAt|registeredAt/);
  });

  it("목록 칸 순서: 차례 다음 맨 앞이 날짜 칸, 이어서 상호명·대표자명·연락처 — 머리칸과 줄 칸이 같은 자리", () => {
    const source = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
    const headers = [...source.matchAll(/<th className="[^"]*">([^<]+)<\/th>/g)].map((m) => m[1].trim());
    expect(headers.slice(0, 5)).toEqual(["차례", "{dateColumn.label}", "상호명", "대표자명", "연락처"]);
    // 줄 칸: 날짜 칸이 상호명 단추 칸보다 먼저 나온다
    const body = source.slice(source.indexOf("rows.map((row) =>"));
    const dateCell = body.indexOf("dateColumn.value(row)");
    const nameCell = body.indexOf("onClick={() => setDrawerRowId(row.id)}");
    const ceoCell = body.indexOf("{row.ceoName ||");
    expect(dateCell).toBeGreaterThan(0);
    expect(dateCell).toBeLessThan(nameCell);
    expect(nameCell).toBeLessThan(ceoCell);
  });

  it("목록 칸 폭: 머리칸은 꺾이지 않고, 상호명 칸은 날짜 칸이 앞에 들어와도 한 글자씩 세로로 꺾이지 않게 최소 폭을 둔다", () => {
    const source = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
    const ths = [...source.matchAll(/<th className="([^"]*)">([^<]+)<\/th>/g)];
    expect(ths.length).toBe(10);
    for (const [, cls, label] of ths) {
      expect(cls, label).toContain("whitespace-nowrap");
    }
    const nameTh = ths.find(([, , label]) => label.trim() === "상호명");
    expect(nameTh?.[1]).toMatch(/(^|\s)(w-40|min-w-\[160px\])(\s|$)/);
    // 줄 칸의 상호명 칸(상세 여는 단추가 든 첫 칸)도 같은 최소 폭
    const body = source.slice(source.indexOf("rows.map((row) =>"));
    const nameCellStart = body.lastIndexOf("<td", body.indexOf("onClick={() => setDrawerRowId(row.id)}"));
    expect(body.slice(nameCellStart, nameCellStart + 60)).toContain("min-w-[160px]");
  });
});

describe("시안 4회차 — 메모 입력·결과 바꾸기·담당자 고르기", () => {
  it("한글을 조합하는 중의 Enter·Shift+Enter 로는 메모를 저장하지 않는다", () => {
    expect(shouldSubmitOnEnter({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 13 })).toBe(true);
    expect(shouldSubmitOnEnter({ key: "Enter", shiftKey: false, isComposing: true, keyCode: 13 })).toBe(false);
    // 사파리는 조합을 끝내는 Enter 를 isComposing=false·keyCode 229 로 보낸다 — 이것도 저장하지 않는다
    expect(shouldSubmitOnEnter({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 229 })).toBe(false);
    expect(shouldSubmitOnEnter({ key: "Enter", shiftKey: true, isComposing: false, keyCode: 13 })).toBe(false);
    expect(shouldSubmitOnEnter({ key: "a", shiftKey: false, isComposing: false, keyCode: 65 })).toBe(false);
  });

  it("필수 칸 상자는 「방문접수」를 고른 동안만 보이고, 다른 결과로 바꿨다가 돌아오면 같은 칸이 다시 나온다", () => {
    const asked = ["주소지", "사업자유형"] as const;
    expect(visibleVisitFields("방문접수", asked)).toEqual(["주소지", "사업자유형"]);
    expect(visibleVisitFields("부재", asked)).toEqual([]);
    expect(visibleVisitFields(null, asked)).toEqual([]);
    expect(visibleVisitFields("방문접수", [])).toEqual([]);
  });

  it("담당자 고르기는 한 번 받은 담당자를 계속 보여 준다 — 담당자를 고른 뒤 받은 목록이 그 사람뿐이어도", () => {
    const all = [
      { userId: "u1", name: "김가" },
      { userId: "u2", name: "이나" },
    ];
    expect(mergeStaffOptions([], all)).toEqual(all);
    expect(mergeStaffOptions(all, [{ userId: "u2", name: "이나" }])).toEqual(all);
    expect(mergeStaffOptions(all, [{ userId: "u3", name: "가다" }, { userId: "u2", name: "이나 새 이름" }])).toEqual([
      { userId: "u3", name: "가다" },
      { userId: "u1", name: "김가" },
      { userId: "u2", name: "이나 새 이름" },
    ]);
  });
});

describe("목록 「순서」 칸 — 이번 순서에서 빠진 줄의 까닭", () => {
  it("방문접수한 업체는 「방문접수 완료」, 오늘 건 번호는 「오늘 통화 완료」, 그 밖은 ERP 까닭 그대로", () => {
    // 시안 skipReason(): 방문접수가 먼저, 그다음 오늘 통화
    expect(orderSkipLabel({ visited: true, skipReason: "called-today", skipReasonLabel: "오늘 이미 건 번호" })).toBe(
      "방문접수 완료",
    );
    expect(orderSkipLabel({ visited: true, skipReason: "status", skipReasonLabel: "진행상태로 빠짐" })).toBe(
      "방문접수 완료",
    );
    expect(orderSkipLabel({ visited: false, skipReason: "called-today", skipReasonLabel: "오늘 이미 건 번호" })).toBe(
      "오늘 통화 완료",
    );
    expect(orderSkipLabel({ visited: false, skipReason: "refused", skipReasonLabel: "수신거부" })).toBe("수신거부");
    expect(orderSkipLabel({ visited: false, skipReason: "round-called", skipReasonLabel: "이번 바퀴에 이미 건 번호" })).toBe(
      "이번 바퀴에 이미 건 번호",
    );
    expect(orderSkipLabel({ visited: false, skipReason: null, skipReasonLabel: "" })).toBe("제외");
  });
});

describe("사람이 누른 「오토콜 멈춤」은 새로 고침·다른 탭에서도 이어 걸기를 되살리지 않는다", () => {
  const pending = { id: "att-1" };
  const connectedStop = { stopReason: "connected" };

  it("통화 중·결과 대기에서 멈춘 뒤 새로 뜬 화면은 같은 통화의 결과 대기를 보고도 이어 걸기를 켜지 않는다", () => {
    const marker = userStopMarker("att-1");
    expect(marker).toBe(JSON.stringify({ attemptId: "att-1" }));
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, false, marker)).toBe("stop");
  });

  it("멈춘 기록이 없으면 통화가 끝나 결과 대기가 된 실행은 이어 걸기를 켠다(옛 동작 그대로)", () => {
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, false, null)).toBe("revive");
    expect(autoContinueFromState({ run: { status: "running" }, pendingResult: null, lastStop: null }, false, null)).toBe("revive");
  });

  it("다른 통화를 멈춘 기록·깨진 기록은 무시한다", () => {
    expect(
      autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, false, userStopMarker("att-0")),
    ).toBe("revive");
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, false, "{깨짐")).toBe("revive");
  });

  it("쓰는 DB 가 바뀌어 멈춘 실행(NO.1062)은 이어 걸기를 끈다 — 다시 시작한 실행이 있으면 켠다", () => {
    const changed = { stopReason: "list-changed" };
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: changed }, false, null)).toBe("stop");
    expect(autoContinueFromState({ run: null, pendingResult: null, lastStop: changed }, false, null)).toBe("stop");
    expect(autoContinueFromState({ run: { status: "running" }, pendingResult: null, lastStop: changed }, false, null)).toBe("revive");
    expect(autoContinueFromState({ run: null, pendingResult: null, lastStop: { stopReason: "empty" } }, false, null)).toBe("keep");
  });

  it("이 화면에서 이미 멈췄으면 아무것도 바꾸지 않는다", () => {
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, true, null)).toBe("keep");
  });

  it("걸 통화가 없으면 멈춘 기록을 남기지 않는다", () => {
    expect(userStopMarker(null)).toBeNull();
    expect(userStopMarker("")).toBeNull();
  });

  // 리뷰 3회차 P2 — 다른 탭의 멈춤 기록으로 꺼진 탭은 누군가 다시 시작하면(기록이 지워짐) 다음 상태 읽기에서 되살아나야 한다.
  it("다른 탭의 기록으로 꺼진 뒤 기록이 지워지고 실행이 돌면 이어 걸기를 다시 켠다", () => {
    const marker = userStopMarker("att-1");
    expect(autoContinueFromState({ run: null, pendingResult: pending, lastStop: connectedStop }, false, marker)).toBe("stop");
    // 기록으로 꺼질 때 이 탭의 「사람이 멈춤」은 켜지 않으므로(아래 소스 검사), 다시 시작된 실행을 보면 되살린다.
    expect(autoContinueFromState({ run: { status: "running" }, pendingResult: null, lastStop: null }, false, null)).toBe("revive");
    const source = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
    const stopBranch = source.slice(source.indexOf('autoStep === "stop"'), source.indexOf("if (next.device && pairingActiveRef.current)"));
    expect(stopBranch.length).toBeGreaterThan(0);
    expect(stopBranch).not.toContain("userStoppedRef.current = true");
  });

  // 리뷰 3회차 P3 — 다른 탭이 결과 대기 중 멈췄는데 이 탭이 먼저 저장해 세기가 섰으면, 세기 끝에 기록을 다시 보고 걸지 않는다.
  it("저장한 통화를 멈춘 기록이 있을 때만 다음 번호를 막는다", () => {
    expect(stoppedForAttempt(userStopMarker("att-1"), "att-1")).toBe(true);
    expect(stoppedForAttempt(userStopMarker("att-0"), "att-1")).toBe(false);
    expect(stoppedForAttempt(null, "att-1")).toBe(false);
    expect(stoppedForAttempt("{깨짐", "att-1")).toBe(false);
    expect(stoppedForAttempt(userStopMarker("att-1"), null)).toBe(false);
  });
});

describe("다른 동작이 끝나도 「멈추는 중…」 표시를 지우지 않는다", () => {
  it("자기 동작 표시만 지운다", () => {
    expect(clearBusyIfMine("start")("stop")).toBe("stop");
    expect(clearBusyIfMine("start")("start")).toBe("");
    expect(clearBusyIfMine("stop")("stop")).toBe("");
    expect(clearBusyIfMine("round")("")).toBe("");
  });
});

describe("통화 중 업체 정보 창", () => {
  const dialing = {
    id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222",
    status: "dialing", startedAt: "2026-12-07T04:00:00Z", answeredAt: null,
  };
  const closedAll = { dismissedCallId: null, activeTab: "list", otherModalOpen: false };

  it("지금 거는 통화가 있으면 연다 — 받기 전은 발신 중, 받으면 통화 연결됨", () => {
    expect(callingCompanyTarget({ ...BASE_ENGINE, current: dialing }, closedAll)).toEqual({
      callId: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", connected: false,
    });
    const talking = { ...dialing, status: "active", answeredAt: "2026-12-07T04:00:10Z" };
    expect(callingCompanyTarget({ ...BASE_ENGINE, current: talking }, closedAll)?.connected).toBe(true);
  });

  it("통화가 없거나 끝나면 닫는다 — 그 뒤는 기존 통화 결과 창 차례", () => {
    expect(callingCompanyTarget(null, closedAll)).toBeNull();
    expect(callingCompanyTarget(BASE_ENGINE, closedAll)).toBeNull();
  });

  it("이 통화에서 닫은 창은 다시 안 뜨고, 다음 통화는 새로 뜬다", () => {
    const engine = { ...BASE_ENGINE, current: dialing };
    expect(callingCompanyTarget(engine, { ...closedAll, dismissedCallId: "a1" })).toBeNull();
    const next = { ...BASE_ENGINE, current: { ...dialing, id: "a2", entryId: "e2", companyName: "다음상사" } };
    expect(callingCompanyTarget(next, { ...closedAll, dismissedCallId: "a1" })?.callId).toBe("a2");
  });

  it("콜 통계 탭이거나 다른 창이 떠 있으면 겹쳐 띄우지 않는다", () => {
    const engine = { ...BASE_ENGINE, current: dialing };
    expect(callingCompanyTarget(engine, { ...closedAll, activeTab: "stats" })).toBeNull();
    expect(callingCompanyTarget(engine, { ...closedAll, otherModalOpen: true })).toBeNull();
  });

  const target = { companyName: "마루전기", phoneMasked: "010-****-2222" };
  const show = (fields: ReturnType<typeof buildCallingCompanyFields>) =>
    fields.map((f) => `${f.label}=${f.value}${f.tone === "value" ? "" : `(${f.tone})`}`);

  it("다섯 칸만 이 순서로 — 기업명·대표자명·연락처·주소·구글 시트 첫 등록일, 번호는 전체 번호", () => {
    const detail = {
      companyName: "마루전기", phone: "010-1111-2222", ceoName: "김대표", businessAddress: "서울 강남구 테헤란로 1",
      sheetFirstAt: "2026-11-27",
    };
    expect(show(buildCallingCompanyFields(target, detail, false))).toEqual([
      "기업명=마루전기",
      "대표자명=김대표",
      "연락처=010-1111-2222",
      "주소=서울 강남구 테헤란로 1",
      "구글 시트 첫 등록일=2026-11-27",
    ]);
  });

  it("구글 시트 첫 등록일 — 목록 칸과 같은 규칙, 시트에서 못 찾았거나 날짜 모양이 아니면 「확인 안 됨」(흐린 글씨)", () => {
    const base = { companyName: "마루전기", phone: "010-1111-2222", ceoName: "김대표", businessAddress: "서울" };
    for (const sheetFirstAt of [undefined, "", "  ", "2026/11/27", "어제"]) {
      const last = buildCallingCompanyFields(target, { ...base, sheetFirstAt }, false).at(-1);
      expect(last).toEqual({ label: "구글 시트 첫 등록일", value: "확인 안 됨", tone: "empty" });
    }
  });

  it("상세를 읽는 동안은 가린 번호를 먼저 보이고 대표자명·주소는 불러오는 중", () => {
    expect(show(buildCallingCompanyFields(target, null, false))).toEqual([
      "기업명=마루전기",
      "대표자명=불러오는 중…(loading)",
      "연락처=010-****-2222",
      "주소=불러오는 중…(loading)",
      "구글 시트 첫 등록일=불러오는 중…(loading)",
    ]);
  });

  it("빈 칸은 미입력, 상세를 끝내 못 읽으면 불러오지 못했다고 쓴다", () => {
    const blank = { companyName: " ", phone: "", ceoName: "", businessAddress: "  " };
    expect(show(buildCallingCompanyFields({ companyName: "", phoneMasked: "" }, blank, false))).toEqual([
      "기업명=미입력(empty)",
      "대표자명=미입력(empty)",
      "연락처=미입력(empty)",
      "주소=미입력(empty)",
      "구글 시트 첫 등록일=확인 안 됨(empty)",
    ]);
    expect(show(buildCallingCompanyFields(target, null, true))).toEqual([
      "기업명=마루전기",
      "대표자명=불러오지 못했습니다(empty)",
      "연락처=010-****-2222",
      "주소=불러오지 못했습니다(empty)",
      "구글 시트 첫 등록일=불러오지 못했습니다(empty)",
    ]);
  });
});

describe("통화 창 하나 — 거는 순간부터 결과 저장까지 같은 창", () => {
  const dialing = {
    id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222",
    status: "dialing", startedAt: "2026-12-07T04:00:00Z", answeredAt: null,
  };
  const talking = { ...dialing, status: "active", answeredAt: "2026-12-07T04:00:10Z" };
  const pendingActive = { id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", status: "active", talkSec: 0 };
  const pendingEnded = { ...pendingActive, status: "ended", talkSec: 42 };
  const open = { dismissedCallId: null, dismissedPendingId: null, activeTab: "list", otherModalOpen: false };

  it("받기 전은 발신 중, 받으면 통화 연결됨 — 둘 다 통화 단계", () => {
    expect(callWindowTarget({ ...BASE_ENGINE, current: dialing }, open)).toEqual({
      id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", phase: "calling", connected: false,
    });
    const asTalking = callWindowTarget({ ...BASE_ENGINE, current: talking, pendingResult: pendingActive }, open);
    expect(asTalking?.phase).toBe("calling");
    expect(asTalking?.connected).toBe(true);
  });

  it("통화가 끝나 결과 대기로 바뀌어도 같은 id — 같은 창이라 적은 내용이 남는다", () => {
    const during = callWindowTarget({ ...BASE_ENGINE, current: talking, pendingResult: pendingActive }, open);
    const after = callWindowTarget({ ...BASE_ENGINE, current: null, pendingResult: pendingEnded }, open);
    expect(after).toEqual({
      id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", phase: "result", connected: true,
    });
    expect(after?.id).toBe(during?.id);
    expect(after?.phase).not.toBe(during?.phase);
  });

  // ERP 는 통화 중 시도와 결과 대기 시도를 따로 동시에 읽어(runs.ts getAutocallState), 통화가 끝나는 순간 한 번은
  // 「통화 중 없음 + 결과 대기 active」로 올 수 있다. 이때 창이 사라졌다 새로 뜨면 미리 적은 결과·메모·방문일시가 지워진다.
  it("통화 중 없음 + 결과 대기 active 한 번이 와도 같은 번호의 통화 단계 창이 이어진다", () => {
    const during = callWindowTarget({ ...BASE_ENGINE, current: talking, pendingResult: pendingActive }, open);
    const gap = callWindowTarget({ ...BASE_ENGINE, current: null, pendingResult: pendingActive }, open);
    expect(gap).toEqual({
      id: "a1", entryId: "e1", companyName: "마루전기", phoneMasked: "010-****-2222", phase: "calling", connected: true,
    });
    expect(gap?.id).toBe(during?.id);
    // 닫은 통화·다른 탭·다른 작은 창이면 통화 단계와 같이 띄우지 않는다
    expect(callWindowTarget({ ...BASE_ENGINE, current: null, pendingResult: pendingActive }, { ...open, dismissedCallId: "a1" })).toBeNull();
    expect(callWindowTarget({ ...BASE_ENGINE, current: null, pendingResult: pendingActive }, { ...open, activeTab: "stats" })).toBeNull();
    expect(callWindowTarget({ ...BASE_ENGINE, current: null, pendingResult: pendingActive }, { ...open, otherModalOpen: true })).toBeNull();
  });

  it("통화도 결과 대기도 없으면 창이 없다", () => {
    expect(callWindowTarget(null, open)).toBeNull();
    expect(callWindowTarget(BASE_ENGINE, open)).toBeNull();
  });

  it("결과 단계에서 창을 닫으면 사라진다 — 다시 열면(닫은 번호를 비우면) 같은 창이 뜬다", () => {
    const engine = { ...BASE_ENGINE, pendingResult: pendingEnded };
    expect(callWindowTarget(engine, { ...open, dismissedPendingId: "a1" })).toBeNull();
    expect(callWindowTarget(engine, { ...open, dismissedPendingId: null })?.phase).toBe("result");
  });

  it("통화 단계에서 창을 닫아도 통화가 끝나면 결과 창이 새로 뜬다", () => {
    expect(callWindowTarget({ ...BASE_ENGINE, current: talking }, { ...open, dismissedCallId: "a1" })).toBeNull();
    const ended = { ...BASE_ENGINE, pendingResult: pendingEnded };
    expect(callWindowTarget(ended, { ...open, dismissedCallId: "a1" })?.phase).toBe("result");
  });

  it("통화 단계는 목록 탭이고 다른 창이 없을 때만 — 결과 단계는 탭·다른 창과 상관없이 뜬다(지금 결과 창과 같게)", () => {
    const calling = { ...BASE_ENGINE, current: talking, pendingResult: pendingActive };
    expect(callWindowTarget(calling, { ...open, activeTab: "stats" })).toBeNull();
    expect(callWindowTarget(calling, { ...open, otherModalOpen: true })).toBeNull();
    const result = { ...BASE_ENGINE, pendingResult: pendingEnded };
    expect(callWindowTarget(result, { ...open, activeTab: "stats" })?.phase).toBe("result");
    expect(callWindowTarget(result, { ...open, otherModalOpen: true })?.phase).toBe("result");
  });

  it("결과 대기와 다른 통화가 같이 있으면 지금 동작 그대로 결과 창이 먼저, 그 창을 닫으면 지금 거는 통화", () => {
    const next = { ...dialing, id: "a2", entryId: "e2", companyName: "다음상사" };
    const both = { ...BASE_ENGINE, current: next, pendingResult: pendingEnded };
    expect(callWindowTarget(both, open)?.id).toBe("a1");
    expect(callWindowTarget(both, open)?.phase).toBe("result");
    const closed = callWindowTarget(both, { ...open, dismissedPendingId: "a1" });
    expect(closed?.id).toBe("a2");
    expect(closed?.phase).toBe("calling");
  });

  it("상태 딱지 — 발신 중·통화 연결됨·통화 끝남", () => {
    expect(callWindowStatus("calling", false)).toEqual({ text: "발신 중", tone: "blue" });
    expect(callWindowStatus("calling", true)).toEqual({ text: "통화 연결됨", tone: "green" });
    expect(callWindowStatus("result", true)).toEqual({ text: "통화 끝남", tone: "gray" });
    expect(callWindowStatus("result", false)).toEqual({ text: "통화 끝남", tone: "gray" });
  });
});

describe("지금 거는 지역 딱지", () => {
  const withState = (primary: Record<string, unknown>): EngineState =>
    ({ ...BASE_ENGINE, primary: { enabled: true, autoContinue: true, ...primary } }) as EngineState;

  it("상태에 실린 지역이 먼저다 — 목록 요약과 달라도 상태를 따른다", () => {
    const badge = buildRegionBadge(withState({ slackAutoEnabled: true, slackRegions: ["화성"] }), BASE_FILTER);
    expect(badge).toEqual({ tone: "active", label: "지금 거는 지역", regions: ["화성"] });
  });

  it("지역이 여러 개면 전부 담는다", () => {
    const badge = buildRegionBadge(withState({ slackAutoEnabled: true, slackRegions: ["화성", "포천", "평택"] }), null);
    expect(badge?.tone).toBe("active");
    expect(badge?.regions).toEqual(["화성", "포천", "평택"]);
  });

  it("지역이 0개면 「활성 지역 없음 · 발신 멈춤」 빨강", () => {
    expect(buildRegionBadge(withState({ slackAutoEnabled: true, slackRegions: [] }), BASE_FILTER)).toEqual({
      tone: "blocked", label: "활성 지역 없음 · 발신 멈춤", regions: [],
    });
    // 지역 칸이 빠진 응답도 0개로 본다
    expect(buildRegionBadge(withState({ slackAutoEnabled: true }), null)?.tone).toBe("blocked");
  });

  it("슬랙 연동이 꺼져 있으면 딱지를 숨긴다 — 상태가 꺼짐이면 목록 요약이 켜짐이어도 숨긴다", () => {
    expect(buildRegionBadge(withState({ slackAutoEnabled: false, slackRegions: ["화성"] }), BASE_FILTER)).toBeNull();
    expect(buildRegionBadge(null, { ...BASE_FILTER, slackAutoEnabled: false })).toBeNull();
  });

  it("ERP 에서 1차 DB 오토콜 연동이 꺼져 있으면 걸지 않으므로 딱지를 숨긴다 — 상태·목록 요약 어느 쪽이 꺼짐이어도", () => {
    expect(buildRegionBadge(withState({ enabled: false, slackAutoEnabled: true, slackRegions: ["화성"] }), BASE_FILTER)).toBeNull();
    expect(buildRegionBadge(withState({ slackAutoEnabled: true, slackRegions: ["화성"] }), { ...BASE_FILTER, enabled: false })).toBeNull();
    expect(buildRegionBadge(null, { ...BASE_FILTER, enabled: false })).toBeNull();
  });

  it("옛 ERP 응답(상태에 지역 칸이 없음)이면 목록 요약의 지역을 쓴다", () => {
    const old = buildRegionBadge(BASE_ENGINE, BASE_FILTER);
    expect(old).toEqual({ tone: "active", label: "지금 거는 지역", regions: ["경기", "서울"] });
    expect(buildRegionBadge(null, { ...BASE_FILTER, slackRegions: [] })?.tone).toBe("blocked");
  });

  it("상태에도 목록 요약에도 없으면 딱지가 없다", () => {
    expect(buildRegionBadge(null, null)).toBeNull();
    expect(buildRegionBadge(BASE_ENGINE, null)).toBeNull();
  });

  it("돌려주는 지역 목록은 복사본이라 고쳐 써도 상태가 바뀌지 않는다", () => {
    const engine = withState({ slackAutoEnabled: true, slackRegions: ["화성"] });
    buildRegionBadge(engine, null)?.regions.push("포천");
    expect(engine.primary?.slackRegions).toEqual(["화성"]);
  });

  it("지역 묶음 글은 순서와 상관없이 같고, 연동 꺼짐·옛 응답은 따로 구분한다", () => {
    expect(regionSignature(withState({ slackAutoEnabled: true, slackRegions: ["포천", "화성"] }))).toBe(
      regionSignature(withState({ slackAutoEnabled: true, slackRegions: ["화성", "포천"] })),
    );
    expect(regionSignature(withState({ slackAutoEnabled: true, slackRegions: ["화성"] }))).not.toBe(
      regionSignature(withState({ slackAutoEnabled: true, slackRegions: ["화성", "포천"] })),
    );
    expect(regionSignature(withState({ slackAutoEnabled: true, slackRegions: [] }))).not.toBe(
      regionSignature(withState({ slackAutoEnabled: false, slackRegions: [] })),
    );
    expect(regionSignature(BASE_ENGINE)).toBeNull();
    expect(regionSignature(null)).toBeNull();
  });

  it("지정 DB 글은 DB 번호로 구분하고, 지정 없음과 칸이 없는 옛 응답은 따로 본다(NO.1062)", () => {
    const withDb = (assignedDb: { id: string; name: string } | null) => withState({ assignedDb });
    expect(assignedDbSignature(withDb({ id: "db1", name: "가" }))).toBe(assignedDbSignature(withDb({ id: "db1", name: "이름만 바뀜" })));
    expect(assignedDbSignature(withDb({ id: "db1", name: "가" }))).not.toBe(assignedDbSignature(withDb({ id: "db2", name: "가" })));
    expect(assignedDbSignature(withDb(null))).toBe("base");
    expect(assignedDbSignature(withState({ slackAutoEnabled: false, slackRegions: [] }))).toBeNull();
    expect(assignedDbSignature(BASE_ENGINE)).toBeNull();
    expect(assignedDbSignature(null)).toBeNull();
  });

  it("지역 묶음이 바뀐 순간에만 목록을 다시 읽는다 — 첫 읽기·옛 응답은 읽지 않는다", () => {
    expect(regionSignatureChanged(null, "on:화성")).toBe(false);
    expect(regionSignatureChanged("on:화성", "on:화성")).toBe(false);
    expect(regionSignatureChanged("on:화성", "on:포천|화성")).toBe(true);
    expect(regionSignatureChanged("on:화성", "off")).toBe(true);
    expect(regionSignatureChanged("on:화성", null)).toBe(false);
  });

  it("목록 아래 띠 문구 — 슬랙 연동이 켜져 있으면 새 문구, 꺼져 있으면 예전 문구", () => {
    expect(listFooterNote(true)).toBe("전화는 활성 지역만 걸고, 보기·찾기는 지역과 상관없이 전체입니다");
    expect(listFooterNote(false)).toBe("필터 밖 DB는 서버에서 차단돼 표시되지 않습니다");
  });

  it("아래 띠 새 문구는 새 ERP 상태(slackAutoEnabled 실림)가 켜짐일 때만 — 옛 ERP·목록 요약만이면 예전 문구", () => {
    // 새 ERP — 상태에 slackAutoEnabled 가 참으로 실림 → 새 문구
    const engineOn = withState({ slackAutoEnabled: true, slackRegions: ["화성"] });
    expect(isSlackRegionOn(engineOn, BASE_FILTER)).toBe(true);
    expect(listFooterNote(isSlackRegionOn(engineOn, BASE_FILTER))).toBe(
      "전화는 활성 지역만 걸고, 보기·찾기는 지역과 상관없이 전체입니다",
    );
    // 새 ERP 인데 슬랙 연동 꺼짐 → 예전 문구
    expect(isSlackRegionOn(withState({ slackAutoEnabled: false, slackRegions: [] }), BASE_FILTER)).toBe(false);
    // 옛 ERP(상태에 지역 칸이 없음) — 목록 요약이 슬랙 켜짐이어도 지역 밖 줄을 주지 않으므로 예전 문구
    expect(BASE_FILTER.slackAutoEnabled).toBe(true);
    expect(isSlackRegionOn(BASE_ENGINE, BASE_FILTER)).toBe(false);
    expect(isSlackRegionOn(withState({}), BASE_FILTER)).toBe(false);
    expect(isSlackRegionOn(null, BASE_FILTER)).toBe(false);
    expect(listFooterNote(isSlackRegionOn(BASE_ENGINE, BASE_FILTER))).toBe(
      "필터 밖 DB는 서버에서 차단돼 표시되지 않습니다",
    );
  });

  it("슬랙 연동이 켜져 있어도 1차 DB 오토콜이 꺼져 있으면 아래 띠는 예전 문구다(딱지와 같은 판단)", () => {
    // 켜짐 — 새 ERP 상태가 켜짐이면 새 문구
    expect(isSlackRegionOn(withState({ slackAutoEnabled: true, slackRegions: ["화성"] }), BASE_FILTER)).toBe(true);
    // 목록 요약이 enabled:false — 지역 묶음이 켜져 있어도 아무 곳에도 걸지 않으니 꺼짐
    const filterOff = { ...BASE_FILTER, enabled: false };
    expect(isSlackRegionOn(null, filterOff)).toBe(false);
    expect(listFooterNote(isSlackRegionOn(null, filterOff))).toBe("필터 밖 DB는 서버에서 차단돼 표시되지 않습니다");
    // 상태가 enabled:false — 상태에 지역이 실려 있어도 꺼짐
    const engineOff = withState({ enabled: false, slackAutoEnabled: true, slackRegions: ["화성"] });
    expect(isSlackRegionOn(engineOff, BASE_FILTER)).toBe(false);
    expect(listFooterNote(isSlackRegionOn(engineOff, BASE_FILTER))).toBe("필터 밖 DB는 서버에서 차단돼 표시되지 않습니다");
    // 둘 다 모르면 예전처럼 꺼짐
    expect(isSlackRegionOn(null, null)).toBe(false);
    // 딱지와 같은 판단 — 꺼져 있으면 딱지도 없다
    expect(buildRegionBadge(engineOff, BASE_FILTER)).toBeNull();
  });
});

describe("다른 지역 줄", () => {
  it("까닭 글 차례 — 방문접수 완료 → 다른 지역 → 오늘 통화 완료 → ERP 까닭", () => {
    expect(
      orderSkipLabel({ visited: true, otherRegion: true, skipReason: null, skipReasonLabel: "다른 지역" }),
    ).toBe("방문접수 완료");
    expect(
      orderSkipLabel({ visited: false, otherRegion: true, skipReason: null, skipReasonLabel: "다른 지역" }),
    ).toBe("다른 지역");
    // ERP 까닭 글이 비어 있어도 다른 지역이다
    expect(orderSkipLabel({ visited: false, otherRegion: true, skipReason: null, skipReasonLabel: "" })).toBe("다른 지역");
    // 다른 지역이 오늘 통화보다 먼저
    expect(
      orderSkipLabel({ visited: false, otherRegion: true, skipReason: "called-today", skipReasonLabel: "오늘 이미 건 번호" }),
    ).toBe("다른 지역");
    // 옛 ERP 응답(칸 없음)·false 는 예전 그대로
    expect(
      orderSkipLabel({ visited: false, skipReason: "called-today", skipReasonLabel: "오늘 이미 건 번호" }),
    ).toBe("오늘 통화 완료");
    expect(
      orderSkipLabel({ visited: false, otherRegion: false, skipReason: "refused", skipReasonLabel: "수신거부" }),
    ).toBe("수신거부");
  });

  const rowsData = (counts: Partial<ExternalPrimaryRowsData["counts"]>, round?: ExternalPrimaryRowsData["round"]): ExternalPrimaryRowsData => ({
    filterSummary: BASE_FILTER,
    counts: { total: 280, filtered: 110, callable: 85, skipped: {}, ...counts },
    next: null,
    ...(round ? { round } : {}),
    page: { number: 1, size: 50, total: 110, pages: 3, query: "" },
    rows: [],
    serverNow: "2026-12-07T04:00:00.000Z",
  });

  it("부제는 다른 지역 수를 따로 보이고 「통화 완료·제외」에서 뺀다", () => {
    // 노출 110 = 걸 수 있음 85 + 통화 완료·제외 15 + 다른 지역 10
    expect(buildSummarySubtitles(rowsData({ otherRegion: 10 }), BASE_ENGINE).callable).toBe(
      "통화 완료·제외 15건 · 다른 지역 10건",
    );
  });

  it("다른 지역이 없으면 예전 문구 그대로 — 칸이 없는 옛 응답도 같다", () => {
    expect(buildSummarySubtitles(rowsData({ otherRegion: 0 }), BASE_ENGINE).callable).toBe("통화 완료·제외 25건");
    expect(buildSummarySubtitles(rowsData({}), BASE_ENGINE).callable).toBe("통화 완료·제외 25건");
  });

  it("제외 수는 0 아래로 내려가지 않는다", () => {
    expect(buildSummarySubtitles(rowsData({ filtered: 90, callable: 85, otherRegion: 10 }), BASE_ENGINE).callable).toBe(
      "통화 완료·제외 0건 · 다른 지역 10건",
    );
  });

  it("한 바퀴 완료 문구는 다른 지역이 있어도 그대로", () => {
    expect(
      buildSummarySubtitles(rowsData({ otherRegion: 10 }, { done: true, called: 85, allToday: false }), BASE_ENGINE).callable,
    ).toBe("한 바퀴 완료 · 다시 걸기 가능");
  });
});

describe("통화 결과 창 「방문일시 (선택)」 — ERP 오토콜 결과 창과 같은 칸", () => {
  /** 주석을 뺀 소스 — 주석 처리한 코드가 시험을 통과시키지 않게 한다. */
  const code = (name: string) =>
    readFileSync(new URL(name, import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const modal = code("./use-result-form.ts") + "\n" + code("./PrimaryResultModal.tsx");
  const client = code("./PrimaryAutocallScreen.tsx");

  it("빈 값은 싣지 않고, 고른 값은 앞뒤 공백만 떼어 그대로 넘긴다(검사·한국 시각 변환은 ERP)", () => {
    expect(visitAtSubmitValue("")).toBeUndefined();
    expect(visitAtSubmitValue("   ")).toBeUndefined();
    expect(visitAtSubmitValue("2026-12-10T14:30")).toBe("2026-12-10T14:30");
    expect(visitAtSubmitValue(" 2026-12-10T09:05 ")).toBe("2026-12-10T09:05");
  });

  it("날짜만 고른 경우의 안내는 ERP 와 같은 글이다", () => {
    expect(VISIT_AT_PARTIAL_ERROR).toBe("방문일시의 날짜와 시간을 모두 골라 주세요. 필요 없으면 지우기를 눌러 주세요.");
  });

  it("오토콜 결과 저장 창에만 날짜·시간 칸을 그린다 — 직접 방문접수 통로는 ERP 도 방문일시를 받지 않는다", () => {
    expect(modal).toContain('const showVisitAt = mode === "attempt";');
    const block = modal.indexOf("{showVisitAt && (");
    const input = modal.indexOf('type="datetime-local"');
    expect(block).toBeGreaterThanOrEqual(0);
    expect(input).toBeGreaterThan(block);
    expect(modal.match(/type="datetime-local"/g)).toHaveLength(1);
    // 메모 칸 아래에 둔다(ERP 와 같은 순서).
    expect(block).toBeGreaterThan(modal.indexOf("<textarea"));
    expect(modal).toContain("(선택)");
  });

  it("날짜만 고르고 시간을 비우면 저장을 멈추고 칸으로 돌려보낸다 — 고른 날짜가 말없이 사라지지 않게", () => {
    const save = modal.slice(modal.indexOf("const handleSave"), modal.indexOf("return (\n"));
    const guard = save.indexOf("validity.badInput === true");
    const saving = save.indexOf("setSaving(true)");
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(saving).toBeGreaterThan(guard);
    expect(save).toContain("setError(VISIT_AT_PARTIAL_ERROR);");
    expect(save).toContain("visitAtInput?.focus();");
  });

  it("지우기는 덜 채운 입력칸도 직접 비운다", () => {
    const clear = modal.slice(modal.indexOf("const clearVisitAt"), modal.indexOf("const resolvedCompany"));
    expect(clear).toContain('visitAtRef.current.value = "";');
    expect(clear).toContain('setVisitAt("");');
    expect(clear).toContain("setVisitAtPartial(false);");
    expect(modal).toContain("{(visitAt !== \"\" || visitAtPartial) && (");
  });

  it("고른 값만 저장 요청에 싣고, 오토콜 결과 저장은 받은 내용을 그대로 ERP 로 보낸다", () => {
    expect(modal).toContain("...(visitAtValue ? { visitAt: visitAtValue } : {}),");
    expect(modal).toContain("const visitAtValue = showVisitAt ? visitAtSubmitValue(visitAt) : undefined;");
    const attempt = client.slice(
      client.indexOf("const handleAttemptResultSubmit"),
      client.indexOf("const handleDirectVisitSubmit"),
    );
    expect(attempt).toContain("visitAt?: string;");
    expect(attempt).toContain("body: JSON.stringify(payload),");
  });
});

describe("WEDLY 글자 크기 class 를 cn(twMerge)으로 합치지 않는다", () => {
  // twMerge 는 text-wedly-section·text-wedly-sub 같은 WEDLY 글자 크기를 글자 색으로 보고, 뒤의 text-wedly-navy·t1 에 밀려 지운다.
  const code = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

  it("합치면 실제로 글자 크기가 사라진다 — 이 시험이 깨지면 아래 막음은 풀어도 된다", () => {
    // 꾸러미의 cn 은 WEDLY 글자 크기 층을 알아서 지우지 않는다(ui/cn.ts). 지우는 쪽은 층을 모르는 그냥 twMerge 라서, 그것으로 전제를 확인한다.
    expect(twMerge("m-0", "text-wedly-section font-bold text-wedly-navy")).not.toContain("text-wedly-section");
  });

  it("통화 창 값 칸·방문일시 칸은 class 를 그대로 잇는다", () => {
    const modal = code("./PrimaryResultModal.tsx");
    expect(modal).toContain("<dd className={`m-0 break-keep [overflow-wrap:anywhere] ${valueClass(field)}`}>");
    expect(modal).not.toMatch(/cn\([^)]*valueClass\(/);
    expect(modal).toContain("className={`${INPUT_CLASS} tabular-nums`}");
    expect(modal).not.toMatch(/cn\(\s*INPUT_CLASS/);
  });

  /**
   * 소스를 구문 분석해 cn·twMerge(다른 이름으로 가져온 것 포함)에 넘기는 값이 품은 WEDLY 글자 크기 class 를 찾는다.
   * 주석은 구문 분석이 버리고, 문자열 안의 「/*」「//」는 문자열로 남는다.
   * 넘긴 값이 같은 파일의 상수·함수 이름이면 그 선언까지 따라가 본다(INPUT_CLASS·valueClass(field) 같은 꼴).
   */
  const findMergedSizeLayers = (fileName: string, source: string) => {
    const SIZE_LAYER = /text-wedly-(page|section|value|sub|hint|label|tablehead)\b/;
    const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const mergers = new Set(["cn", "twMerge"]);
    const decls = new Map<string, ts.Node>();
    const collect = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && /(^|\/)(cn|tailwind-merge)$/.test(node.moduleSpecifier.text)) {
        const named = node.importClause?.namedBindings;
        if (named && ts.isNamedImports(named)) {
          for (const el of named.elements) {
            const imported = (el.propertyName ?? el.name).text;
            if (imported === "cn" || imported === "twMerge") mergers.add(el.name.text);
          }
        }
      } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        decls.set(node.name.text, node.initializer);
      } else if (ts.isFunctionDeclaration(node) && node.name && node.body) {
        decls.set(node.name.text, node.body);
      }
      ts.forEachChild(node, collect);
    };
    collect(sf);

    /** 값이 품은 글자 — 문자열·템플릿 조각을 모으고, 같은 파일 상수·함수 이름은 한 번씩 따라간다. */
    const textOf = (node: ts.Node, seen: Set<string>): string => {
      if (ts.isIdentifier(node)) {
        const decl = decls.get(node.text);
        if (!decl || seen.has(node.text)) return "";
        seen.add(node.text);
        return textOf(decl, seen);
      }
      if (ts.isPropertyAccessExpression(node)) return textOf(node.expression, seen);
      if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        return `${node.text} `;
      }
      let out = "";
      ts.forEachChild(node, (child) => {
        out += textOf(child, seen);
      });
      return out;
    };

    const found: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && mergers.has(node.expression.text)) {
        const text = node.arguments.map((arg) => textOf(arg, new Set())).join(" ");
        if (SIZE_LAYER.test(text)) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          found.push(`${fileName}:${line}: ${node.getText(sf).replace(/\s+/g, " ").slice(0, 120)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
  };

  it("검사기가 크기 층을 넘기는 여러 꼴을 잡고, 문자열로 잇거나 주석에 적은 것은 넘긴다", () => {
    const caught = (source: string) => findMergedSizeLayers("sample.tsx", source).length;
    // 막아야 할 꼴
    expect(caught(`const a = <p className={cn("text-wedly-sub font-bold", on ? "text-white" : "text-wedly-t2")} />;`)).toBe(1);
    expect(caught(`const INPUT_CLASS = "h-9 text-wedly-sub text-wedly-t1";\nconst a = <input className={cn(INPUT_CLASS, "tabular-nums")} />;`)).toBe(1);
    expect(caught(`function valueClass(f: string) { return f ? "text-wedly-section text-wedly-navy" : "text-wedly-t3"; }\nconst a = <dd className={cn("m-0", valueClass(x))} />;`)).toBe(1);
    expect(caught(`import { cn as merge } from "../ui/cn";\nconst a = <p className={merge("text-wedly-hint", "text-wedly-t2")} />;`)).toBe(1);
    expect(caught(`import { twMerge } from "tailwind-merge";\nconst a = twMerge("text-wedly-label", "text-wedly-t2");`)).toBe(1);
    expect(caught(`const a = <><input accept="image/*" /><p className={cn("text-wedly-sub", "text-wedly-t1")} />{/* 끝 */}</>;`)).toBe(1);
    expect(caught(`const u = "https://a.b//c";\nconst a = <p className={cn("text-wedly-value", "text-wedly-navy")} />;`)).toBe(1);
    // 넘겨도 되는 꼴
    expect(caught("const a = <p className={`text-wedly-sub ${cn(\"font-bold\", on && \"text-white\")}`} />;")).toBe(0);
    expect(caught(`// cn("text-wedly-sub", "text-wedly-t1")\n/* cn("text-wedly-hint") */\nconst a = cn("font-bold");`)).toBe(0);
    expect(caught(`const a = obj.cn("text-wedly-sub");`)).toBe(0);
  });

  it("폴더의 모든 .tsx 에서 cn·twMerge 에 넘기는 값에 WEDLY 글자 크기 class 가 없다 — 크기는 cn 밖에서 문자열로 잇는다", () => {
    const dir = new URL("./", import.meta.url);
    const files = readdirSync(dir).filter((name) => name.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(0);
    const violations = files.flatMap((name) => findMergedSizeLayers(name, code(name)));
    expect(violations, `cn(...) 에 글자 크기 class 가 들어간다 — 크기를 cn 밖으로 빼세요\n${violations.join("\n")}`).toEqual([]);
  });
});


describe("통화 창 하나·지역 딱지·다른 지역 줄 — 화면 코드 연결", () => {
  /** 주석을 뺀 소스 — 주석 처리한 코드가 시험을 통과시키지 않게 한다. */
  const code = (name: string) =>
    readFileSync(new URL(name, import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const client = code("./PrimaryAutocallScreen.tsx");

  it("옛 통화 중 업체 창 파일을 지웠고, 화면은 통화 창(attempt) 하나와 직접 방문접수 창 하나만 그린다", () => {
    expect(existsSync(new URL("./CallingCompanyModal.tsx", import.meta.url))).toBe(false);
    expect(client).not.toContain("CallingCompanyModal");
    expect(client.match(/mode="attempt"/g)).toHaveLength(1);
    expect(client.match(/mode="direct-visit"/g)).toHaveLength(1);
    expect(client).toContain("callWindowTarget(");
    expect(client).not.toContain("callingCompanyTarget(");
    // 같은 시도 번호면 같은 창이라 통화 중에 적은 내용이 결과 단계에도 남는다
    expect(client).toContain("key={windowTarget.id}");
    expect(client).toContain("phase={windowTarget.phase}");
    expect(client).toContain("connected={windowTarget.connected}");
  });

  it("창을 닫으면 단계에 맞는 닫은 번호를 적는다 — 통화 단계는 통화 번호, 결과 단계는 결과 번호", () => {
    const close = client.slice(client.indexOf("onClose={() =>\n"), client.indexOf("onSubmit={handleAttemptResultSubmit}"));
    expect(close).toContain('windowTarget.phase === "result"');
    expect(close).toContain("setDismissedPendingId(windowTarget.id)");
    expect(close).toContain("setDismissedCallId(windowTarget.id)");
    // Esc 층 둘(result·calling)이 단계에 맞는 닫은 번호를 쓴다
    expect(client).toContain('result: windowPhase === "result"');
    expect(client).toContain('calling: windowPhase === "calling"');
    expect(client).toContain('if (layer === "result") setDismissedPendingId(windowId);');
    expect(client).toContain('else if (layer === "calling") setDismissedCallId(windowId);');
  });

  it("결과 대기를 되여는 「통화 결과 입력」 단추와 결과 저장은 그대로 동작한다", () => {
    expect(client).toContain("onClick={() => setDismissedPendingId(null)}");
    expect(client).toContain("통화 결과 입력");
    expect(client).toContain("onSubmit={handleAttemptResultSubmit}");
    // 업체 상세는 창 하나가 한 번에 읽고(두 번 더 묻기), 단계가 바뀔 때도 다시 읽는다
    expect(client).toContain("}, [endpoints, windowId, windowEntryId, windowPhase]);");
    expect(client).toContain("load(2);");
    expect(client).toContain("detailLoadFailed={windowLoadFailedId === windowTarget.id && !windowRow}");
  });

  it("지역 딱지는 제어 카드 2단(발신 대상 띠)에 개별 칩으로 정돈되고 aria-live 로 알린다", () => {
    const controlStart = client.indexOf('aria-label="자동 오토콜 제어"');
    const badge = client.indexOf("{regionBadge && (", controlStart);
    const noticeControls = client.indexOf("<TimeNoticeControls", badge);
    expect(controlStart).toBeGreaterThan(0);
    expect(badge).toBeGreaterThan(controlStart);
    expect(noticeControls).toBeGreaterThan(badge);
    const block = client.slice(badge, noticeControls);
    expect(block).toContain('aria-live="polite"');
    expect(block).toContain("flex-wrap");
    expect(block).toContain("break-keep");
    expect(block).toContain("text-wedly-green-ink");
    expect(block).toContain("text-wedly-red-ink");
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}|-(red|green|blue|gray|slate)-\d{2,3}/);
  });

  it("지역 묶음이 바뀐 순간에만 목록을 조용히 다시 읽는다 — 상태를 읽을 때마다", () => {
    // 끝점은 주석이 아닌 코드 글자(상태 읽기 함수의 의존 목록 줄) — code() 가 주석을 지우므로 주석 표식은 못 찾는다
    const start = client.indexOf("const fetchEngineState");
    const end = client.indexOf("}, [cancelNextWait, endpoints, fetchRows, setAutoContinue, showToast, timeNotice]);", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const read = client.slice(start, end);
    expect(read).toContain("const regionSig = regionSignature(next);");
    expect(read).toContain("regionSignatureChanged(prevRegionSigRef.current, regionSig)");
    expect(read).toContain("void fetchRows({ silent: true });");
    expect(read).toContain("if (regionSig !== null) prevRegionSigRef.current = regionSig;");
  });

  it("아래 띠 글은 슬랙 연동에 따라 listFooterNote 로 정하고, 다른 지역 줄은 차례 칸에 까닭 글을 보인다", () => {
    expect(client).toContain("{listFooterNote(slackRegionOn)}");
    expect(client).not.toContain("<span>필터 밖 DB는 서버에서 차단돼 표시되지 않습니다</span>");
    const body = client.slice(client.indexOf("rows.map((row) =>"));
    const other = body.indexOf(") : row.otherRegion ? (");
    expect(other).toBeGreaterThan(0);
    expect(body.slice(other, other + 400)).toContain("{orderSkipLabel(row)}");
  });
});

describe("통화 창 적던 내용 기억(draft) — 화면 코드 연결", () => {
  /** 주석을 뺀 소스 — 주석 처리한 코드가 시험을 통과시키지 않게 한다. */
  const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const raw = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
  const modal = strip(raw("./use-result-form.ts")) + "\n" + strip(raw("./PrimaryResultModal.tsx"));
  const clientRaw = raw("./PrimaryAutocallScreen.tsx");
  const client = strip(clientRaw);

  it("모달: ResultDraft 타입(여섯 칸 + 방문일시 확인)과 선택 props getDraft·onDraftChange 를 내보낸다", () => {
    const start = modal.indexOf("export interface ResultDraft");
    expect(start).toBeGreaterThan(0);
    const body = modal.slice(start, modal.indexOf("}", start));
    expect(body).toContain("pick: string | null;");
    expect(body).toContain("memo: string;");
    expect(body).toContain("visitAt: string;");
    expect(body).toContain("visitConfirmed?: string;");
    expect(body).toContain("fields: Record<string, string>;");
    expect(body).toContain("touched: Record<string, boolean>;");
    expect(body).toContain("missing: VisitFieldName[];");
    expect(modal).toContain("getDraft?: () => ResultDraft | null;");
    // 값을 그대로 받는 옛 draft prop 은 없다 — 그리는 도중 ref 를 읽지 않도록 함수로만 받는다
    expect(modal).not.toContain("draft?: ResultDraft");
    expect(modal).toContain("onDraftChange?: (draft: ResultDraft) => void;");
  });

  it("모달: 처음 값은 첫 그리기에서 한 번만 getDraft 로 읽고(통화 창 attempt 만), pick 은 draft 가 initialPick 보다 앞이며 직접 방문접수는 그대로", () => {
    expect(modal).toContain(
      'const [startDraft] = useState<ResultDraft | null>(() => (mode === "attempt" ? (getDraft?.() ?? null) : null));',
    );
    // getDraft 는 이 한 곳(useState 처음 값 함수)에서만 부른다 — 그리는 도중 매번 부르지 않는다
    expect(modal.match(/getDraft\?\.\(\)/g)).toHaveLength(1);
    expect(modal).toContain('mode === "direct-visit" ? VISIT_RESULT');
    expect(modal).toContain("startDraft?.pick ?? initialPick");
    expect(modal).toContain('useState(startDraft?.memo ?? "")');
    expect(modal).toContain("useState<Record<string, string>>(startDraft?.fields ?? {})");
    expect(modal).toContain("useState<Record<string, boolean>>(startDraft?.touched ?? {})");
    expect(modal).toContain('useState(startDraft?.visitAt ?? "")');
    // 물어 둔 필수 칸(missing)은 되살려 안내 상자도 다시 뜬다 — 덜 채운 방문일시 상태만 기억하지 않는다
    expect(modal).toContain("const [visitAtPartial, setVisitAtPartial] = useState(false);");
    expect(modal).toContain("const [missing, setMissing] = useState<VisitFieldName[]>(startDraft?.missing ?? []);");
    expect(modal).not.toContain("useState<VisitFieldName[]>([])");
  });

  it("모달: 통화 창(attempt)일 때만, 일곱 값이 바뀔 때마다 최신 onDraftChange 로 알린다", () => {
    expect(modal).toContain("const onDraftChangeRef = useRef(onDraftChange);");
    expect(modal).toContain("onDraftChangeRef.current = onDraftChange;");
    const start = modal.indexOf('if (mode !== "attempt") return;');
    expect(start).toBeGreaterThan(0);
    const end = modal.indexOf("]);", start);
    expect(end).toBeGreaterThan(start);
    const effect = modal.slice(start, end + 3);
    expect(effect).toContain("onDraftChangeRef.current?.({ pick, memo, visitAt, visitConfirmed, fields, touched, missing });");
    expect(effect).toContain("[mode, pick, memo, visitAt, visitConfirmed, fields, touched, missing]");
    // 저장 막힘·필수 칸 확인·오류 처리 줄은 그대로다
    expect(modal).toContain("if (!pick || saving || saveWaiting) return;");
    expect(modal).toContain('const saveWaiting = mode === "attempt" && phase === "calling";');
    expect(modal).toContain("setError(VISIT_AT_PARTIAL_ERROR);");
    expect(modal).toContain('reply.code === "VISIT_REQUIRED_FIELDS"');
  });

  it("클라이언트: 시도 번호별 적던 내용 보관함(Map)과 저장 끝난 번호 모음(Set)을 ref 로 둔다", () => {
    expect(client).toContain("const callDraftRef = useRef<Map<string, ResultDraft>>(new Map());");
    expect(client).toContain("const savedAttemptIdsRef = useRef<Set<string>>(new Set());");
    // 한 칸짜리 옛 보관(시도 하나만)은 남기지 않는다
    expect(client).not.toContain("useRef<{ id: string; draft: ResultDraft } | null>(null)");
    expect(client).toMatch(/import PrimaryResultModal, \{[^}]*type ResultDraft[^}]*\} from "\.\/PrimaryResultModal";/);
  });

  it("클라이언트: 통화 창에만 getDraft·onDraftChange 를 windowTarget.id 로 맞춰 넘기고, 직접 방문접수 창에는 넘기지 않는다", () => {
    const start = client.indexOf("key={windowTarget.id}");
    const end = client.indexOf("onSubmit={handleAttemptResultSubmit}", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const attemptWindow = client.slice(start, end);
    // 같은 시도 번호의 내용만 돌려준다 — 다른 시도 창이 떠도 앞 시도 내용은 지워지지 않고 번호로 찾는다
    expect(attemptWindow).toContain("getDraft={() => callDraftRef.current.get(windowTarget.id) ?? null}");
    expect(attemptWindow).toContain("onDraftChange={(d) => {");
    expect(attemptWindow).toContain(
      "recordCallDraft(callDraftRef.current, savedAttemptIdsRef.current, windowTarget.id, d, isBlankCallDraft(d));",
    );
    expect(attemptWindow).not.toContain("callDraftRef.current = ");
    const directStart = client.indexOf("key={`direct-${directVisitRow.id}`}");
    expect(directStart).toBeGreaterThan(0);
    const direct = client.slice(directStart, client.indexOf("onSubmit={handleDirectVisitSubmit}", directStart));
    expect(direct).not.toContain("getDraft");
    expect(direct).not.toContain("draft=");
    expect(direct).not.toContain("onDraftChange");
  });

  it("클라이언트: 결과 저장에 성공한 뒤에만, 그 시도 번호(pending.id) 몫만 지우고 저장 끝난 번호로 적는다(실패·연결 끊김 갈래는 남겨 둔다)", () => {
    const start = client.indexOf("const handleAttemptResultSubmit");
    const end = client.indexOf("dialNext(canAutoNext, pending.id);", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const submit = client.slice(start, end);
    const failGuard = submit.indexOf("if (!res.ok || !json?.success) {");
    const clearCall = "forgetSavedCallDraft(callDraftRef.current, savedAttemptIdsRef.current, pending.id);";
    const clear = submit.indexOf(clearCall);
    expect(failGuard).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(failGuard);
    // 실패 갈래(return { ok: false … })를 지난 뒤, 닫은 번호를 비우는 줄 바로 옆에서 비운다
    expect(submit.slice(failGuard, clear)).toContain("return {");
    expect(submit.slice(clear - 120, clear + 80)).toContain("setDismissedPendingId(null);");
    // 한 곳에서만 지운다 — 실패·연결 끊김 갈래는 적던 내용을 지키려고 지우지 않고, 다른 시도 번호 몫도 건드리지 않는다
    expect(client.match(/forgetSavedCallDraft\(/g)).toHaveLength(1);
    expect(client).not.toMatch(/callDraftRef\.current\s*=/);
    expect(client).not.toContain("callDraftRef.current.clear()");
  });

  it("클라이언트 주석: 닫았다 다시 떠도 적던 결과·메모·방문일시가 남는다(저장하면 비운다)", () => {
    expect(clientRaw).toContain(
      "같은 시도 번호면 창을 닫았다 다시 떠도 적던 결과·메모·방문일시가 남는다(저장하면 비운다)",
    );
    expect(clientRaw).not.toContain("같은 시도 번호면 같은 창이라 적은 내용이 남는다");
  });
});

describe("통화 창 적던 내용 기억 — 시도 번호별 보관함", () => {
  type Draft = { memo: string };
  const d = (memo: string): Draft => ({ memo });
  /** 클라이언트가 창에 넘기는 getDraft 와 같은 식 — 시도 번호로만 찾는다. */
  const getDraftOf = (drafts: Map<string, Draft>, id: string) => () => drafts.get(id) ?? null;

  it("보관 한도는 시도 5개, 저장 끝난 번호는 20개다", () => {
    expect(CALL_DRAFT_LIMIT).toBe(5);
    expect(SAVED_ATTEMPT_LIMIT).toBe(20);
  });

  it("a1 에 적던 중 새 통화 a2 창이 떠도, a1 창이 다시 뜨면 a1 이 적던 내용을 그대로 돌려준다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    expect(recordCallDraft(drafts, saved, "a1", d("a1 메모"))).toBe(true);
    // a2 창이 떠서 비어 있다가 거기서도 적는다
    const a2 = getDraftOf(drafts, "a2");
    expect(a2()).toBeNull();
    expect(recordCallDraft(drafts, saved, "a2", d("a2 메모"))).toBe(true);
    expect(getDraftOf(drafts, "a1")()).toEqual(d("a1 메모"));
    expect(getDraftOf(drafts, "a2")()).toEqual(d("a2 메모"));
    // 같은 번호의 창이 계속 적으면 그 번호 몫만 바뀐다
    recordCallDraft(drafts, saved, "a1", d("a1 메모 고침"));
    expect(getDraftOf(drafts, "a1")()).toEqual(d("a1 메모 고침"));
    expect(getDraftOf(drafts, "a2")()).toEqual(d("a2 메모"));
  });

  it("6개째를 넣으면 가장 오래된 시도부터 지워져 5개만 남는다", () => {
    const drafts = new Map<string, Draft>();
    for (const id of ["a1", "a2", "a3", "a4", "a5", "a6"]) rememberCallDraft(drafts, id, d(id));
    expect([...drafts.keys()]).toEqual(["a2", "a3", "a4", "a5", "a6"]);
    expect(drafts.get("a1")).toBeUndefined();
    expect(drafts.size).toBe(CALL_DRAFT_LIMIT);
  });

  it("같은 번호를 다시 적으면 가장 최신으로 옮겨져, 한도를 넘길 때 더 오래된 다른 시도가 먼저 지워진다", () => {
    const drafts = new Map<string, Draft>();
    for (const id of ["a1", "a2", "a3", "a4", "a5"]) rememberCallDraft(drafts, id, d(id));
    // a1 에 다시 적었다 — 이제 a2 가 가장 오래됐다
    rememberCallDraft(drafts, "a1", d("a1 다시"));
    expect([...drafts.keys()]).toEqual(["a2", "a3", "a4", "a5", "a1"]);
    rememberCallDraft(drafts, "a6", d("a6"));
    expect([...drafts.keys()]).toEqual(["a3", "a4", "a5", "a1", "a6"]);
    expect(drafts.get("a1")).toEqual(d("a1 다시"));
    // 한도 안에서 같은 번호를 거듭 적어도 개수는 늘지 않는다
    rememberCallDraft(drafts, "a1", d("a1 또"));
    expect(drafts.size).toBe(5);
  });

  it("저장에 성공하면 그 시도 번호 몫만 지우고, 다른 시도 번호 몫은 그대로 둔다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    recordCallDraft(drafts, saved, "a1", d("a1"));
    recordCallDraft(drafts, saved, "a2", d("a2"));
    forgetSavedCallDraft(drafts, saved, "a1");
    expect(drafts.has("a1")).toBe(false);
    expect(drafts.get("a2")).toEqual(d("a2"));
    expect(saved.has("a1")).toBe(true);
    expect(saved.has("a2")).toBe(false);
    // 지울 내용이 없던 번호도 문제없이 저장 끝난 번호로 적힌다
    forgetSavedCallDraft(drafts, saved, "a9");
    expect(saved.has("a9")).toBe(true);
  });

  it("저장에 성공한 번호는 저장 중에 더 쳐서 알림이 늦게 와도 다시 기억하지 않는다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    recordCallDraft(drafts, saved, "a1", d("저장할 내용"));
    forgetSavedCallDraft(drafts, saved, "a1");
    // 저장 응답 뒤에 늦게 도착한 알림
    expect(recordCallDraft(drafts, saved, "a1", d("늦게 온 알림"))).toBe(false);
    expect(drafts.size).toBe(0);
    expect(getDraftOf(drafts, "a1")()).toBeNull();
    // 다른 시도 번호는 영향이 없다
    expect(recordCallDraft(drafts, saved, "a2", d("a2"))).toBe(true);
    expect(drafts.get("a2")).toEqual(d("a2"));
  });

  it("저장 끝난 번호는 20개까지만 들고 있고, 넘치면 가장 오래된 번호부터 잊는다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    for (let i = 1; i <= 21; i += 1) forgetSavedCallDraft(drafts, saved, `a${i}`);
    expect(saved.size).toBe(SAVED_ATTEMPT_LIMIT);
    expect(saved.has("a1")).toBe(false);
    expect(saved.has("a2")).toBe(true);
    expect(saved.has("a21")).toBe(true);
    // 같은 번호를 또 저장해도 개수가 늘지 않고 가장 최신으로 옮겨진다
    forgetSavedCallDraft(drafts, saved, "a2");
    expect(saved.size).toBe(SAVED_ATTEMPT_LIMIT);
    expect([...saved].at(-1)).toBe("a2");
  });

  it("아무것도 안 적은 창(빈 내용)은 칸을 차지하지 않아, 빈 창 a2~a6 이 떠도 a1 에 적던 내용이 남는다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    expect(recordCallDraft(drafts, saved, "a1", d("a1 메모"))).toBe(true);
    for (const id of ["a2", "a3", "a4", "a5", "a6", "a7"]) {
      expect(recordCallDraft(drafts, saved, id, d(""), true)).toBe(false);
    }
    expect(getDraftOf(drafts, "a1")()).toEqual(d("a1 메모"));
    expect([...drafts.keys()]).toEqual(["a1"]);
  });

  it("적었다가 다 지운 창은 그 번호 몫을 지운다 — 다시 떠도 빈 창이다", () => {
    const drafts = new Map<string, Draft>();
    const saved = new Set<string>();
    recordCallDraft(drafts, saved, "a1", d("적었다"));
    recordCallDraft(drafts, saved, "a2", d("a2"));
    expect(recordCallDraft(drafts, saved, "a1", d(""), true)).toBe(false);
    expect(drafts.has("a1")).toBe(false);
    expect(drafts.get("a2")).toEqual(d("a2"));
  });

  it("빈 내용 판정 — 결과·메모·방문일시·필수 칸 값·손댄 칸·물어 둔 칸 중 하나라도 있으면 빈 내용이 아니다", () => {
    const blank = { pick: null, memo: "", visitAt: "", fields: {}, touched: {}, missing: [] };
    expect(isBlankCallDraft({ ...blank, touched: { ceoName: false } })).toBe(true);
    // 원래 값을 일부러 지운 칸 — 값은 비었지만 손댄 칸이라 기억해야 한다
    expect(isBlankCallDraft({ ...blank, fields: { ceoName: "" }, touched: { ceoName: true } })).toBe(false);
    expect(isBlankCallDraft(blank)).toBe(true);
    expect(isBlankCallDraft({ ...blank, memo: "   " })).toBe(true);
    expect(isBlankCallDraft({ ...blank, fields: { ceoName: " ", address: "" } })).toBe(true);
    expect(isBlankCallDraft({ ...blank, pick: "부재" })).toBe(false);
    expect(isBlankCallDraft({ ...blank, memo: "다시 연락" })).toBe(false);
    expect(isBlankCallDraft({ ...blank, visitAt: "2026-12-09T10:00" })).toBe(false);
    expect(isBlankCallDraft({ ...blank, fields: { ceoName: "홍" } })).toBe(false);
    expect(isBlankCallDraft({ ...blank, missing: ["ceoName"] })).toBe(false);
  });
});

describe("todayVisitCount — 「오늘 방문접수 전환」 카드 (NO.927)", () => {
  const row = (id: string, result: string | null) => ({
    id,
    at: "2026-12-09T05:00:00.000Z",
    companyName: "업체",
    phoneMasked: "010-****-0000",
    result,
    ringSec: 0,
    talkSec: 0,
    connected: false,
  });
  const today = (rows: ReturnType<typeof row>[], visits?: number) => ({
    totals: { calls: rows.length, connected: 0, noAnswer: 0, spentSec: 0, ...(visits === undefined ? {} : { visits }) },
    rows,
  });

  it("서버가 셈한 방문접수 수(단추·ERP 대신 입력 포함)를 그대로 쓴다 — 통화 결과 줄 수보다 많아도", () => {
    expect(todayVisitCount(today([row("a", "방문접수"), row("b", "보류")], 3))).toBe(3);
  });

  it("서버 값이 0이면 0 — 통화 결과 줄로 다시 세지 않는다", () => {
    expect(todayVisitCount(today([row("a", "방문접수")], 0))).toBe(0);
  });

  it("서버가 아직 셈하지 않은 옛 판이면 오늘 통화 결과 「방문접수」 줄 수", () => {
    expect(todayVisitCount(today([row("a", "방문접수"), row("b", "부재"), row("c", "방문접수")]))).toBe(2);
  });

  it("엔진 상태가 없으면 0", () => {
    expect(todayVisitCount(null)).toBe(0);
    expect(todayVisitCount(undefined)).toBe(0);
  });

  it("서버 값이 숫자가 아니거나(null·글자) 셀 수 없는 수(NaN·Infinity)면 통화 결과 줄 수로 센다 — 카드가 깨지지 않게", () => {
    const rows = [row("a", "방문접수"), row("b", "부재")];
    for (const bad of [null, "3", Number.NaN, Number.POSITIVE_INFINITY]) {
      const t = today(rows);
      (t.totals as Record<string, unknown>).visits = bad;
      expect(todayVisitCount(t)).toBe(1);
    }
  });
});
