// 공용 화면의 제목·표 머리글이 WEDLY 글자 층을 쓰는지 공용 저장소에서 먼저 막는다 — NO.975.
// 일루아 text-tiers.test.ts 가 node_modules 의 이 꾸러미까지 훑어 「<thead> 크기 없음」「<h2> text-wedly-value」를
// 잡았는데, 공용 시험에는 같은 검사가 없어 0.9.13·0.9.14 가 그대로 합쳐졌다(앱 배포 직전에야 드러남).
// 층 사다리는 일루아·ERP 와 같다: h1=page, h2=section, h3·h4=sub, thead=tablehead(또는 label).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import path from "path";

// ESM 시험이라 __dirname 대신 URL 로 src 뿌리를 구한다.
const SRC = decodeURIComponent(new URL(".", import.meta.url).pathname);

const 기대층: Record<string, RegExp> = {
  h1: /\btext-wedly-page\b/,
  h2: /\btext-wedly-section\b/,
  h3: /\btext-wedly-sub\b/,
  h4: /\btext-wedly-sub\b/,
  thead: /\btext-wedly-(tablehead|label)\b/,
};

/** 한 파일 글에서 층을 어긴 여는 태그를 「몇 행 <태그> → 쓸 층」으로 돌려준다. */
function 층어긴자리(t: string): string[] {
  const 문제: string[] = [];
  // 여는 태그를 첫 `>` 까지 읽는다. 식 속 `>` 에서 일찍 끊기면 층 클래스를 못 찾아 실패로 드러난다(조용히 통과하지 않음).
  for (const m of t.matchAll(/<(h1|h2|h3|h4|thead)(?=[\s>])[^>]*>/g)) {
    const tag = m[1];
    if (기대층[tag].test(m[0])) continue;
    const 줄 = t.slice(0, m.index).split("\n").length;
    문제.push(`${줄}행 <${tag}> → ${String(기대층[tag]).replace(/\\b|\//g, "")} 를 적어라`);
  }
  return 문제;
}

function 화면파일(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return 화면파일(full);
    return name.endsWith(".tsx") && !name.endsWith(".test.tsx") ? [full] : [];
  });
}

describe("공용 화면의 제목·표 머리글은 WEDLY 글자 층을 쓴다", () => {
  it("검사가 층 없는 표 머리·층 밖 제목을 실제로 잡는다", () => {
    expect(층어긴자리(`<table>\n<thead>\n<tr><th>a</th></tr></thead></table>`)).toEqual(["2행 <thead> → text-wedly-(tablehead|label) 를 적어라"]);
    expect(층어긴자리(`<h2 id="x" className="text-wedly-value font-bold">제목</h2>`)).toHaveLength(1);
    expect(층어긴자리(`<h3 className="text-wedly-section">소제목</h3>`)).toHaveLength(1);
    expect(층어긴자리(`<thead className="bg-wedly-accent text-wedly-tablehead text-white">`)).toEqual([]);
  });

  it("src 의 모든 화면 파일이 층을 지킨다", () => {
    const 결과 = 화면파일(SRC)
      .map((f) => ({ f: path.relative(SRC, f), 문제: 층어긴자리(readFileSync(f, "utf8")) }))
      .filter((r) => r.문제.length > 0)
      .map((r) => `${r.f}\n    ${r.문제.join("\n    ")}`);
    expect(결과, `층 밖 글자 크기:\n${결과.join("\n")}`).toEqual([]);
  });
});
