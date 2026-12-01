// 원본 위치: ERP src/lib/utils/cn.ts — 글자 그대로 복사
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * **WEDLY 일곱 층(글자 크기)을 병합기에 등록한다.**
 *
 * ★★왜 필요한가 (2026-08-17 배포본 실측에서 드러남)
 *  `cn()` 은 tailwind-merge 로 «같은 종류의 클래스»를 하나만 남긴다. 그런데 병합기는
 *  `text-...` 로 시작하는 **모르는 이름을 전부 「글자 색」으로 본다.** 그래서
 *      cn("text-wedly-hint", "text-wedly-muted")   ← 크기 + 색
 *  을 「색이 둘」로 읽고 **뒤에 적힌 색만 남긴다** — 크기가 조용히 지워진다.
 *  실제로 각주(FootNote)가 11px 로 뜨지 않고 물려받은 **16px** 로 떴다. 층을 만들어 두고도
 *  화면에서는 본문과 각주가 같은 크기라 「글벽처럼 보인다」는 지적이 반복된 진짜 원인이다.
 *  (배포본 측정: 「화살표 위 = …」 각주 16px, 필터 줄의 「기간·보기」 이름표 16px.
 *   같은 문구를 `cn` 없이 한 줄로 적은 자리는 11px 로 정상이었다 — 차이가 곧 증거다.)
 *
 * ★한 곳에서 고치는 이유: 쓰는 자리마다 `cn` 을 피해 적으면 다음 사람이 또 밟는다.
 *  각 이름을 「글자 크기」로 등록해 두면 색과 부딪히지 않는다.
 * ★새 층을 만들면 **반드시 이 목록에도 넣는다** — `src/lib/utils/cn.test.ts` 가 빌드에서 잡는다.
 */
export const WEDLY_TEXT_TIERS = [
  "wedly-page",
  "wedly-section",
  "wedly-value",
  "wedly-sub",
  "wedly-hint",
  "wedly-label",
  "wedly-tablehead",
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...WEDLY_TEXT_TIERS] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
