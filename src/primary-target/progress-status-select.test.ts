// 상세 창 「업체 기본 정보」 진행상태 바꾸기(리플로 요청 2026-12-09 — 부재 확인 뒤 다시 들어온 업체 상태 바꾸기)와
// 통화 창 「구글 시트 첫 등록일」 칸 너비 계약.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isProgressStatusLocked, progressStatusChoices } from "./primary-autocall-view";

const ERP_OPTIONS = ["가망", "재통화", "보류", "부재", "삭제", "셀프조회", "상담조회", "승인완료", "제외", "대기", "비즈큐브", "통합 거절"];

describe("isProgressStatusLocked — 진행상태를 못 바꾸는 업체", () => {
  it("방문접수 글자·방문 연결·ERP 가 보낸 까닭(수신거부·결번) 가운데 하나라도 있으면 못 바꾼다", () => {
    expect(isProgressStatusLocked({ progressStatus: "방문접수", visited: true })).toBe(true);
    expect(isProgressStatusLocked({ progressStatus: " 방문접수 ", visited: false })).toBe(true);
    expect(isProgressStatusLocked({ progressStatus: "재통화", visited: true })).toBe(true);
    expect(isProgressStatusLocked({ progressStatus: "제외", visited: false, progressStatusLock: "do-not-call" })).toBe(true);
    expect(isProgressStatusLocked({ progressStatus: "부재", visited: false, progressStatusLock: "visited" })).toBe(true);
  });

  it("상세를 못 읽었으면 못 바꾸는 쪽, 까닭이 없으면(옛 ERP 포함) 바꿀 수 있다", () => {
    expect(isProgressStatusLocked(null)).toBe(true);
    expect(isProgressStatusLocked(undefined)).toBe(true);
    expect(isProgressStatusLocked({ progressStatus: "부재", visited: false, progressStatusLock: null })).toBe(false);
    expect(isProgressStatusLocked({ progressStatus: "부재", visited: false })).toBe(false);
  });
});

describe("progressStatusChoices — 상세 창 진행상태 고르기 목록", () => {
  it("ERP 가 준 목록을 그 순서대로 쓰고, 지금 값이 목록에 있으면 그대로 고른 상태로 둔다", () => {
    const choices = progressStatusChoices("부재", ERP_OPTIONS);
    expect(choices?.map((c) => c.value)).toEqual(ERP_OPTIONS);
    expect(choices?.every((c) => !c.disabled)).toBe(true);
  });

  it("목록이 없거나 비었으면(옛 ERP) null — 글자로만 보인다", () => {
    expect(progressStatusChoices("부재", undefined)).toBeNull();
    expect(progressStatusChoices("부재", null)).toBeNull();
    expect(progressStatusChoices("부재", [])).toBeNull();
    expect(progressStatusChoices("부재", ["", "  "])).toBeNull();
  });

  it("방문접수는 ERP 가 실수로 넣어도 다시 뺀다 — 방문접수는 「방문접수」 단추로만", () => {
    const choices = progressStatusChoices("부재", ["방문접수", ...ERP_OPTIONS]);
    expect(choices?.map((c) => c.value)).not.toContain("방문접수");
  });

  it("지금 값이 목록에 없으면 맨 앞에 지금 값으로 보이되 고를 수 없다 — 빈 값은 「선택 안 됨」", () => {
    expect(progressStatusChoices("옛상태", ERP_OPTIONS)?.[0]).toEqual({ value: "옛상태", label: "옛상태 (지금 상태)", disabled: true });
    expect(progressStatusChoices("", ERP_OPTIONS)?.[0]).toEqual({ value: "", label: "선택 안 됨", disabled: true });
    expect(progressStatusChoices(undefined, ERP_OPTIONS)?.[0]).toEqual({ value: "", label: "선택 안 됨", disabled: true });
  });

  it("같은 값이 두 번 와도 한 번만, 앞뒤 빈칸은 지운다", () => {
    expect(progressStatusChoices("가망", [" 가망 ", "가망", "부재"])?.map((c) => c.value)).toEqual(["가망", "부재"]);
  });
});

describe("상세 창 진행상태 고르기 — 화면 계약", () => {
  const drawer = readFileSync(new URL("./PrimaryDetailDrawer.tsx", import.meta.url), "utf8");

  it("목록 함수로 고를 값을 만들고, 고르면 바뀐 진행상태만 보내 저장한다", () => {
    expect(drawer).toContain("progressStatusChoices(detail.progressStatus, detail.progressStatusOptions)");
    expect(drawer).toContain("onPatchFields(row.id, { progressStatus: next })");
    expect(drawer).toContain('aria-label="진행상태 바꾸기"');
    // 같은 값·빈 값은 보내지 않고, 저장 중에는 다시 못 고르게 막는다
    expect(drawer).toMatch(/if \(!next \|\| next === now\) return;/);
    expect(drawer).toMatch(/disabled=\{savingStatus\}/);
  });

  it("방문접수된 업체·수신거부·결번 번호는 고르기 칸 없이 글자로만 보인다", () => {
    expect(drawer).toContain("const statusLocked = isProgressStatusLocked(detail);");
    expect(drawer).toMatch(/detail && !statusLocked \? progressStatusChoices/);
  });

  it("고르기 칸은 cn(twMerge)로 합치지 않는다 — 글자 크기 층이 지워지지 않게", () => {
    expect(drawer).toContain("className={STATUS_SELECT_CLASS}");
    expect(drawer).toMatch(/STATUS_SELECT_CLASS =\s*"[^"]*text-wedly-sub[^"]*"/);
  });
});

describe("통화 창 — 「구글 시트 첫 등록일」 이름 칸", () => {
  it("이름 칸은 가장 긴 이름 너비에 맞추고 꺾지 않는다", () => {
    const modal = readFileSync(new URL("./PrimaryResultModal.tsx", import.meta.url), "utf8");
    expect(modal).toContain("grid-cols-[max-content_1fr]");
    expect(modal).not.toContain("grid-cols-[84px_1fr]");
    expect(modal).toMatch(/<dt className="whitespace-nowrap[^"]*">\{field\.label\}<\/dt>/);
  });
});
