import { describe, expect, it } from "vitest";
import * as rules from "./index";
import {
  isNoticeSig,
  noticeSigEntries,
  slackNoticeSignature,
  type NoticeSigConstraint,
  type NoticeSigItem,
} from "./notice-signature";

const BASE_CONSTRAINT: NoticeSigConstraint = {
  dates: ["2026-12-15"],
  minMinute: 600,
  maxMinute: 1020,
  exclusions: [{ startMinute: 720, endMinute: 780 }],
};

describe("slackNoticeSignature · noticeSigEntries · isNoticeSig — 섭외 안내 변경 서명", () => {
  it("연동이 꺼져 있으면 null, 켜져 있고 항목이 0개면 n0-empty 를 돌려준다", () => {
    expect(slackNoticeSignature(false, [])).toBeNull();
    expect(slackNoticeSignature(false, [{ regions: ["화성"], constraint: null }])).toBeNull();
    expect(slackNoticeSignature(true, [])).toBe("n0-empty");
    expect(slackNoticeSignature(true, [{ regions: ["", "   "], constraint: null }])).toBe("n0-empty");
  });

  it("같은 지역·조건에 id·label·rawSummary·receivedAt 같은 표시용 칸만 다른 두 판은 같은 서명이다", () => {
    const first = [
      {
        id: "req-1",
        regions: ["화성"],
        label: "화성 첫 번째",
        source: "slack" as const,
        receivedAt: "2026-12-14T01:00:00.000Z",
        rawSummary: "오전 10시~오후 5시, 점심 제외",
        constraint: {
          dates: ["2026-12-15"],
          dateLabel: "12월 15일(화)",
          minMinute: 600,
          maxMinute: 1020,
          allowLabel: "10:00 ~ 17:00",
          exclusions: [{ startMinute: 720, endMinute: 780, label: "12:00 ~ 13:00 제외" }],
          structured: true,
        },
      },
    ];
    const second = [
      {
        id: "req-999",
        regions: ["화성"],
        label: "화성 다른 이름",
        source: "manual" as const,
        receivedAt: "2026-12-14T09:30:00.000Z",
        rawSummary: "전혀 다른 요약 글",
        constraint: {
          dates: ["2026-12-15"],
          dateLabel: "화요일",
          minMinute: 600,
          maxMinute: 1020,
          allowLabel: "10시~17시",
          exclusions: [{ startMinute: 720, endMinute: 780, label: "점심시간" }],
          structured: false,
        },
      },
    ];
    const sig1 = slackNoticeSignature(true, first);
    const sig2 = slackNoticeSignature(true, second);
    expect(sig1).toBe(sig2);
    expect(sig1).toMatch(/^n1-[0-9a-f]{8}$/);
  });

  it("시간 조건 없는 지역(constraint null) 하나를 더하거나 빼면 서명이 바뀐다", () => {
    const one: NoticeSigItem[] = [{ regions: ["화성"], constraint: null }];
    const two: NoticeSigItem[] = [
      { regions: ["화성"], constraint: null },
      { regions: ["수원"], constraint: null },
    ];
    const sigEmpty = slackNoticeSignature(true, []);
    const sigOne = slackNoticeSignature(true, one);
    const sigTwo = slackNoticeSignature(true, two);
    expect(sigOne).not.toBe(sigEmpty);
    expect(sigTwo).not.toBe(sigOne);
    expect(sigOne).toMatch(/^n1-[0-9a-f]{8}$/);
    expect(sigTwo).toMatch(/^n2-[0-9a-f]{8}$/);
  });

  it("지역 순서·항목 순서·날짜 순서·제외 순서만 다르면 서명이 같고, 지역 앞뒤 빈칸은 무시한다", () => {
    const a: NoticeSigItem[] = [
      {
        regions: ["화성", "수원"],
        constraint: {
          dates: ["2026-12-16", "2026-12-15"],
          minMinute: 600,
          maxMinute: 1080,
          exclusions: [
            { startMinute: 900, endMinute: 920, dates: ["2026-12-16", "2026-12-15"] },
            { startMinute: 720, endMinute: 780 },
          ],
        },
      },
      { regions: ["  평택  ", " "], constraint: null },
    ];
    const b: NoticeSigItem[] = [
      { regions: ["평택"], constraint: null },
      {
        regions: [" 수원 ", "화성 "],
        constraint: {
          dates: ["2026-12-15", "2026-12-16"],
          minMinute: 600,
          maxMinute: 1080,
          exclusions: [
            { startMinute: 720, endMinute: 780 },
            { startMinute: 900, endMinute: 920, dates: ["2026-12-15", "2026-12-16"] },
          ],
        },
      },
    ];
    expect(slackNoticeSignature(true, a)).toBe(slackNoticeSignature(true, b));
    expect(noticeSigEntries(a)).toEqual(noticeSigEntries(b));
    expect(noticeSigEntries(a).length).toBe(3);
  });

  it("minMinute 이나 제외(gap: true 포함) 하나가 바뀌면 서명이 바뀌고, 제외의 label 만 바뀌면 같다", () => {
    const base = [
      {
        regions: ["화성"],
        constraint: {
          dates: ["2026-12-15"],
          minMinute: 600,
          maxMinute: 1020,
          exclusions: [{ startMinute: 720, endMinute: 780, label: "점심 제외" }],
        },
      },
    ];
    const sameWithDifferentExLabel = [
      {
        regions: ["화성"],
        constraint: {
          dates: ["2026-12-15"],
          minMinute: 600,
          maxMinute: 1020,
          exclusions: [{ startMinute: 720, endMinute: 780, label: "12시~13시 불가" }],
        },
      },
    ];
    const changedMin = [
      {
        regions: ["화성"],
        constraint: {
          dates: ["2026-12-15"],
          minMinute: 630,
          maxMinute: 1020,
          exclusions: [{ startMinute: 720, endMinute: 780, label: "점심 제외" }],
        },
      },
    ];
    const withGapExclusion = [
      {
        regions: ["화성"],
        constraint: {
          dates: ["2026-12-15"],
          minMinute: 600,
          maxMinute: 1020,
          exclusions: [
            { startMinute: 720, endMinute: 780, label: "점심 제외" },
            { startMinute: 840, endMinute: 900, label: "허용 시간 사이", gap: true as const },
          ],
        },
      },
    ];
    const changedGapExclusion = [
      {
        regions: ["화성"],
        constraint: {
          dates: ["2026-12-15"],
          minMinute: 600,
          maxMinute: 1020,
          exclusions: [
            { startMinute: 720, endMinute: 780, label: "점심 제외" },
            { startMinute: 840, endMinute: 930, label: "허용 시간 사이", gap: true as const },
          ],
        },
      },
    ];

    const baseSig = slackNoticeSignature(true, base);
    const gapSig = slackNoticeSignature(true, withGapExclusion);
    expect(slackNoticeSignature(true, sameWithDifferentExLabel)).toBe(baseSig);
    expect(slackNoticeSignature(true, changedMin)).not.toBe(baseSig);
    expect(gapSig).not.toBe(baseSig);
    expect(slackNoticeSignature(true, changedGapExclusion)).not.toBe(gapSig);
  });

  it("서명 모양이 /^n\\d+-[0-9a-f]{8}$/ 이고 isNoticeSig 가 올바른 값만 true 로 본다", () => {
    const sig = slackNoticeSignature(true, [{ regions: ["화성"], constraint: BASE_CONSTRAINT }]);
    expect(sig).toMatch(/^n1-[0-9a-f]{8}$/);
    expect(isNoticeSig(sig)).toBe(true);
    expect(isNoticeSig("n0-empty")).toBe(true);
    expect(isNoticeSig("a".repeat(64))).toBe(true);

    expect(isNoticeSig("")).toBe(false);
    expect(isNoticeSig("N1-ABC")).toBe(false);
    expect(isNoticeSig("a".repeat(65))).toBe(false);
    expect(isNoticeSig(123)).toBe(false);
    expect(isNoticeSig(null)).toBe(false);
    expect(isNoticeSig(undefined)).toBe(false);
    expect(isNoticeSig("n1_abcd1234")).toBe(false);
  });

  it("noticeSigEntries 가 입력 배열·내부 배열을 바꾸지 않고 규칙 진입점으로 내보낸다", () => {
    const exDates = ["2026-12-17", "2026-12-15"];
    const exclusions = [
      { startMinute: 900, endMinute: 920, dates: exDates },
      { startMinute: 720, endMinute: 780 },
    ];
    const dates = ["2026-12-17", "2026-12-15"];
    const regions = ["화성", "수원"];
    const items: NoticeSigItem[] = [
      { regions, constraint: { dates, minMinute: 600, maxMinute: 1020, exclusions } },
      { regions: ["강남"], constraint: null },
    ];

    const entries = noticeSigEntries(items);
    expect(entries.length).toBe(3);
    expect(items.map((it) => it.regions[0])).toEqual(["화성", "강남"]);
    expect(regions).toEqual(["화성", "수원"]);
    expect(dates).toEqual(["2026-12-17", "2026-12-15"]);
    expect(exclusions.map((e) => e.startMinute)).toEqual([900, 720]);
    expect(exDates).toEqual(["2026-12-17", "2026-12-15"]);

    expect(rules.noticeSigEntries).toBe(noticeSigEntries);
    expect(rules.slackNoticeSignature).toBe(slackNoticeSignature);
    expect(rules.isNoticeSig).toBe(isNoticeSig);
  });
});
