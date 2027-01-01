// 온라인 DB 카드·칩이 실제로 그리는 모양 — 어느 매체로 들어와도 같은 글, 확인용 속성, 값이 없을 때 아무것도 안 그림.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OnlineSourceBadge, OnlineSourceCard } from "./OnlineSource";
import type { OnlineSource } from "./online-source";

const NAVER: OnlineSource = { channel: "web", media: "네이버" };
const OTHERS: [string, OnlineSource][] = [
  ["인스타그램", { channel: "meta", media: "인스타그램" }],
  ["매체 기록 없는 메타", { channel: "meta", media: "" }],
  ["매체 기록 없는 웹", { channel: "web", media: "" }],
  ["방문자가 만든 글자", { channel: "web", media: '<img src=x onerror="1">' }],
];

describe("OnlineSourceCard", () => {
  it("제목·설명·확인용 속성·지구 아이콘·강조 파랑 배경", () => {
    const html = renderToStaticMarkup(<OnlineSourceCard online={NAVER} />);
    expect(html).toContain('data-qa="online-source-card"');
    expect(html).toContain(">온라인 DB</p>");
    expect(html).toContain(">고객이 먼저 상담 문의를 남긴 곳입니다. 온라인 DB용 스크립트로 통화하세요.</p>");
    expect(html).toContain("lucide-globe");
    expect(html).toContain("bg-wedly-accent");
    expect(html).toContain("text-white");
    expect(html).not.toMatch(/data-qa="online-source-card"[^>]*\bbg-white\b/);
  });

  it.each(OTHERS)("%s — 네이버와 똑같이 그린다", (_name, online) => {
    expect(renderToStaticMarkup(<OnlineSourceCard online={online} />)).toBe(renderToStaticMarkup(<OnlineSourceCard online={NAVER} />));
  });

  it("온라인이 아니거나 칸이 없으면 아무것도 그리지 않는다", () => {
    expect(renderToStaticMarkup(<OnlineSourceCard online={null} />)).toBe("");
    expect(renderToStaticMarkup(<OnlineSourceCard online={undefined} />)).toBe("");
  });
});

describe("OnlineSourceBadge", () => {
  it("칩 글·확인용 속성·강조 파랑 배경", () => {
    const html = renderToStaticMarkup(<OnlineSourceBadge online={NAVER} />);
    expect(html).toContain('data-qa="online-source-badge"');
    expect(html).toContain("온라인 DB</span>");
    expect(html).toContain("bg-wedly-accent");
    expect(html).toContain("text-white");
    expect(html).not.toMatch(/data-qa="online-source-badge"[^>]*\bbg-white\b/);
  });

  it.each(OTHERS)("%s — 네이버와 똑같이 그린다", (_name, online) => {
    expect(renderToStaticMarkup(<OnlineSourceBadge online={online} />)).toBe(renderToStaticMarkup(<OnlineSourceBadge online={NAVER} />));
  });

  it("온라인이 아니거나 칸이 없으면 아무것도 그리지 않는다", () => {
    expect(renderToStaticMarkup(<OnlineSourceBadge online={null} />)).toBe("");
    expect(renderToStaticMarkup(<OnlineSourceBadge online={undefined} />)).toBe("");
  });
});
