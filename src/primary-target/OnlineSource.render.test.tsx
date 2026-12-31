// 온라인 DB 카드·칩이 실제로 그리는 모양 — 글, 확인용 속성, 값이 없을 때 아무것도 안 그림, 방문자가 만든 매체 글자는 글자로만.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OnlineSourceBadge, OnlineSourceCard } from "./OnlineSource";

describe("OnlineSourceCard", () => {
  it("웹 — 제목·설명·확인용 속성·지구 아이콘·강조 파랑 배경", () => {
    const html = renderToStaticMarkup(<OnlineSourceCard online={{ channel: "web", media: "네이버" }} />);
    expect(html).toContain('data-qa="online-source-card"');
    expect(html).toContain("온라인 DB · 네이버");
    expect(html).toContain("고객이 웹사이트 신청서로 직접 상담을 신청한 곳입니다. 온라인 DB용 스크립트로 통화하세요.");
    expect(html).toContain("lucide-globe");
    expect(html).toContain("bg-wedly-accent");
    expect(html).toContain("text-white");
    expect(html).not.toMatch(/data-qa="online-source-card"[^>]*\bbg-white\b/);
  });

  it("메타·매체 빈칸 — 「메타 리드폼」과 메타 설명", () => {
    const html = renderToStaticMarkup(<OnlineSourceCard online={{ channel: "meta", media: "" }} />);
    expect(html).toContain("온라인 DB · 메타 리드폼");
    expect(html).toContain("고객이 메타 리드폼으로 직접 상담을 신청한 곳입니다.");
  });

  it("긴 매체 이름은 두 줄까지만 그리고 전체 글자는 title 로 남긴다", () => {
    const long = "아주긴매체이름".repeat(20);
    const html = renderToStaticMarkup(<OnlineSourceCard online={{ channel: "web", media: long }} />);
    const title = html.match(/<p title="([^"]*)" class="([^"]*)">([^<]*)<\/p>/);
    expect(title?.[1]).toBe(`온라인 DB · ${long}`);
    expect(title?.[2].split(" ")).toContain("line-clamp-2");
    expect(title?.[3]).toBe(`온라인 DB · ${long}`);
  });

  it("온라인이 아니거나 칸이 없으면 아무것도 그리지 않는다", () => {
    expect(renderToStaticMarkup(<OnlineSourceCard online={null} />)).toBe("");
    expect(renderToStaticMarkup(<OnlineSourceCard online={undefined} />)).toBe("");
  });

  it("매체 글자는 글자로만 그린다", () => {
    const html = renderToStaticMarkup(<OnlineSourceCard online={{ channel: "web", media: '<img src=x onerror="1">' }} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});

describe("OnlineSourceBadge", () => {
  it("칩 글과 전체 글자(title), 긴 이름은 말줄임, 강조 파랑 배경", () => {
    const long = "아주아주아주아주아주아주아주아주아주아주긴매체이름";
    const html = renderToStaticMarkup(<OnlineSourceBadge online={{ channel: "web", media: long }} />);
    expect(html).toContain('data-qa="online-source-badge"');
    expect(html).toContain(`title="온라인 · ${long}"`);
    expect(html).toContain("truncate");
    expect(html).toContain("max-w-");
    expect(html).toContain("bg-wedly-accent");
    expect(html).toContain("text-white");
    expect(html).not.toMatch(/data-qa="online-source-badge"[^>]*\bbg-white\b/);
    expect(html).toContain(`>온라인 · ${long}</span>`);
  });

  it("온라인이 아니거나 칸이 없으면 아무것도 그리지 않는다", () => {
    expect(renderToStaticMarkup(<OnlineSourceBadge online={null} />)).toBe("");
    expect(renderToStaticMarkup(<OnlineSourceBadge online={undefined} />)).toBe("");
  });
});
