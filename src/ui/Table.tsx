// 원본 위치: ERP src/components/ui/Insight.tsx 에서 TableFrame·TH_CELL·TD_CELL 만 — 글자 그대로 복사(cn 가져오기만 패키지 안 ./cn 으로)
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * **표 틀** — 화면 안 모든 표가 **같은 폭·같은 자리**에서 시작하게 한다.
 *
 * 왜 부품으로 두나(2026-08-16 사장님 지적): 표마다 폭을 손으로 적으면 어긋난다.
 * 실제로 한 카드 안에서 위 표는 화면 폭 1900px 전체로 퍼지고 아래 표는 왼쪽 절반에 몰려
 * **두 표가 따로 노는** 상태였다. 열 위치가 안 맞으면 같은 카드로 안 읽힌다.
 *
 * ★★2026-08-18 사장님 결정: **폭 상한을 없앤다.**
 *  한때 860px(넓은 표는 1040px)로 잘라 두었다 — 「넓은 화면에서 첫 열과 마지막 열 사이를 눈이
 *  한참 이동한다」는 이유였다. 그런데 배포본에서 재 보니 카드 폭이 1,504px 인데 표가 1,040px 이라
 *  **카드 안 오른쪽 464px 이 통째로 비었고**, 사장님이 「페이지 좌우에 공백이 너무 많다,
 *  운영비 지출 화면은 꽉 차 있는데 화면마다 제각각이다」라고 지적했다.
 *  운영비 지출 화면은 상한이 없어 꽉 찬다 — **꽉 차는 쪽으로 통일한다.**
 *  이제 이 부품이 하는 일은 「좁은 화면에서 표가 가로로 스크롤되게」 하나뿐이다.
 */
export function TableFrame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("w-full overflow-x-auto", className)}>{children}</div>;
}

/**
 * 표 안에서 같은 자리를 쓰도록 미리 묶어 둔 칸 모양 — 손으로 적으면 표마다 어긋난다.
 *
 * ★2026-08-25 사장님 「컬럼끼리 간격이 너무 벌어져 가독성이 떨어진다」 → 좌우 여백을 넣었다.
 *  재 보니 th·td 에 **좌우 여백이 0px** 이었다(배포본 실측). 글자가 칸 맨 끝에 붙고,
 *  표가 늘어나며 생긴 남는 폭이 통째로 칸 사이로 벌어졌다(3칸 예시: 회사 169 · 단계 140 · 금액 303px).
 *  상하도 6px→8px 로 넓혀 줄이 숨 쉬게 했다.
 *
 * ⚠️ **`TD_CELL` 만** 공용 꾸러미 `@wedly/ui-shared` 의 `src/ui/Table.tsx` 와 글자까지 같아야 한다
 *  (`__tests__/shared-shell.test.ts:162` 가 그 상수 하나만 대조한다). 한쪽만 고치지 마라.
 *  **`TH_CELL` 은 ERP 전용이고 공용 쪽 `TABLE_TH` 와 일부러 다르다** — 공용 표는 파란 머리에
 *  흰 글자, 이쪽은 흰 머리에 회색 글자다. 오히려 `component-shape.test.ts:206` 이
 *  「공용 Table 은 TH_CELL 을 쓰지 않는다」를 못 박아 둔다. 둘을 같게 만들면 그 시험이 깨진다.
 *  (2026-08-25 적대적 리뷰가 「같아야 한다」고 잘못 적힌 주석을 잡았다.)
 */
export const TH_CELL = "border-b border-wedly-bd px-3 py-2 text-wedly-tablehead font-semibold text-wedly-muted";
export const TD_CELL = "border-b border-wedly-bd/50 px-3 py-2 text-wedly-sub text-wedly-t1";
