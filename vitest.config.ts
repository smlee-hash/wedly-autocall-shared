import { defineConfig } from "vitest/config";

// tsconfig 의 jsx 는 "preserve"(Next 가 변환) — 그대로면 vitest 가 옛 방식(React.createElement)으로
// 바꿔 「React is not defined」로 죽는다. 시험에서만 새 방식으로 바꾼다.
// 순수 규칙 시험(*.test.ts)과 정적 렌더로 글자를 보는 시험(*.test.tsx)이 돈다. 기본 환경은 node 이고,
// 글 입력칸을 보는 시험(autocall-follow.test.ts)만 파일 첫 줄 주석으로 jsdom 을 고른다.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: { include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
});
