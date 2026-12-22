// ERP 적용 필터 구조화 카드(PrimaryFilterSummaryCard) — 헤더(기준 탭·발신 시간)와 2열 <dl> 그리드·빈 상태 분기를 검증한다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrimaryFilterSummaryCard from "./PrimaryFilterSummaryCard";
import type { ExternalPrimaryFilterSummary } from "./types";

const BASE: ExternalPrimaryFilterSummary = {
  enabled: true,
  autoContinue: true,
  tabId: "all",
  tabLabel: "전체",
  targetFilterLabels: ["조회상태 포함 (미입력)·미조회"],
  staffFilterLabels: ["진행상태 가망·재통화"],
  excludeStatuses: ["제외", "삭제", "중복", "통합 거절", "해당없음", "상담조회", "셀프조회"],
  slackAutoEnabled: true,
  slackRegions: ["경남 김해시", "경남 창원시", "경기 용인시", "충남 천안시"],
  hours: { start: "10:00", end: "18:00" },
  ringTimeoutSec: 20,
  retryMax: 2,
  retryGapDays: 1,
};

describe("PrimaryFilterSummaryCard", () => {
  it("헤더(기준 탭·발신 시간)와 2열 dl 그리드(대상 조건·슬랙 지역 자동 연동)를 구조화해 그리고 제외 상태 열은 노출하지 않는다", () => {
    const html = renderToStaticMarkup(<PrimaryFilterSummaryCard filterSummary={BASE} />);

    expect(html).toContain('aria-label="적용 중인 ERP 오토콜 필터"');
    expect(html).toContain(">ERP 적용 필터</span>");
    expect(html).toContain("기준 탭");
    expect(html).toContain(">전체<");
    expect(html).toContain("발신 시간");
    expect(html).toContain("평일 10:00~18:00");
    expect(html).toContain("<dl");
    expect(html).toContain("grid-cols-2");
    expect(html).toContain("대상 조건");
    expect(html).toContain("조회상태 포함 (미입력)·미조회");
    expect(html).toContain("내 필터 · 진행상태 가망·재통화");
    expect(html).toContain("bg-wedly-bg-blue");
    expect(html).toContain("슬랙 지역 자동 연동");
    expect(html).toContain(">ON<");
    expect(html).toContain("경남 김해시");
    expect(html).toContain("충남 천안시");
    expect(html).not.toContain("제외 상태");
    expect(html).not.toContain("통합 거절");
  });

  it("좁은 화면에서도 두 칸(간격 12px 24px)이고 긴 글은 칸 안에서 접는다", () => {
    const html = renderToStaticMarkup(<PrimaryFilterSummaryCard filterSummary={BASE} />);

    expect(html).toContain('<dl class="grid grid-cols-2 gap-x-6 gap-y-3 ');
    expect(html).not.toContain("grid-cols-1");
    expect(html.split('<div class="min-w-0 break-keep ').length - 1).toBe(2);
    expect(html.split("[overflow-wrap:anywhere]").length - 1).toBe(2);
  });

  it("슬랙 연동 ON 이지만 활성 지역이 없으면 「지금 요청 없음」을 강조 표시한다", () => {
    const html = renderToStaticMarkup(
      <PrimaryFilterSummaryCard filterSummary={{ ...BASE, slackAutoEnabled: true, slackRegions: [] }} />,
    );
    expect(html).toContain(">ON<");
    expect(html).toContain("지금 요청 없음");
    expect(html).toContain("text-wedly-red-ink");
  });

  it("슬랙 연동 OFF 이고 지역 조건이 없으면 「전국」, 지역 조건이 있으면 「대상 조건 지역 기준」을 표시한다", () => {
    const nationwide = renderToStaticMarkup(
      <PrimaryFilterSummaryCard
        filterSummary={{
          ...BASE,
          targetFilterLabels: [],
          staffFilterLabels: [],
          slackAutoEnabled: false,
          slackRegions: [],
          excludeStatuses: [],
        }}
      />,
    );
    expect(nationwide).toContain(">OFF<");
    expect(nationwide).toContain(">전국<");
    expect(nationwide).toContain("전체 대상 (추가 조건 없음)");
    expect(nationwide).not.toContain("제외 상태");

    const byTarget = renderToStaticMarkup(
      <PrimaryFilterSummaryCard
        filterSummary={{
          ...BASE,
          targetFilterLabels: ["지역 포함 경기·서울"],
          staffFilterLabels: [],
          slackAutoEnabled: false,
          slackRegions: [],
        }}
      />,
    );
    expect(byTarget).toContain(">OFF<");
    expect(byTarget).toContain("대상 조건 지역 기준");
  });
});
