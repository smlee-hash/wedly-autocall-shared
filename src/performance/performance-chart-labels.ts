// NO.1007 1차 DB 「성과」 탭 — 조회·계약 흐름 차트의 숫자·이름표 자리 고르기(React·DOM 없음).
// 승인 시안(no1007-flow-chart.html)의 place()·간격 규칙을 그대로 옮긴 순수 함수들이다.
//  · 건수 숫자(방문접수·조회·계약)는 한 칸 안에서 서로, 그리고 점과 겹치지 않는 자리를 후보 중에서 고른다(placeCounts).
//  · 조회율 숫자는 점 위(위 자리가 없으면 아래), 이웃보다 낮은 점은 아래에 적는다(rateTextY).
//  · 칸이 좁으면 모든 칸에 적지 않고 마지막 칸부터 거꾸로 한두 칸씩 건너뛰며 적는다(rateStep·countStep·isShownAt).
//  · 가로 이름표도 같은 방식으로 마지막 칸부터 거꾸로 간격마다 적는다(axisLabelWidth·axisLabelEvery).
import type { PerfGrain } from "./performance-view";

export type CountKey = "visit" | "lookup" | "contract";

/** 건수 숫자 하나의 자리 — y 는 글자 가운데 높이(그릴 때는 +4 를 해서 글자 밑선으로 쓴다) */
export interface CountPlacement {
  key: CountKey;
  y: number;
}

/** 한 칸의 건수와 점 높이 */
export interface CountSpot {
  visit: number;
  lookup: number;
  contract: number;
  yVisit: number;
  yLookup: number;
  yContract: number;
}

/** 후보 자리 — 점 높이에서 이만큼 떨어진 곳. 앞에 있을수록 먼저 쓴다(뒤로 갈수록 벌점) */
const COUNT_OFFSETS: Record<CountKey, readonly number[]> = {
  visit: [-9, -14, -22, -27, -36, -41, -50],
  lookup: [13, -13, -26, -39, 26],
  contract: [-13, 13, -26, -39, -52],
};

/** 건수 숫자 두 개가 이만큼(px)보다 가까우면 겹친 것으로 본다 */
export const COUNT_TEXT_GAP = 12.5;

/**
 * 한 칸의 건수 숫자 자리 — 0건은 적지 않는다. 후보 조합(최대 7×5×5) 중 벌점이 가장 낮은 것을 고르고, 같으면 앞 후보가 이긴다.
 *  · 위 칸 한계(top − 30)보다 위, 바닥(base − 5)보다 아래는 큰 벌점
 *  · 조회 점·계약 점(방문접수가 있거나 조회가 있으면 조회 점)과 11px 안으로 붙으면 벌점
 *  · 숫자끼리 12.5px 안으로 붙으면 큰 벌점, 방문접수 숫자가 다른 숫자보다 아래에 오면 작은 벌점
 * top·base 는 아래 칸의 맨 위·맨 아래 y.
 */
export function placeCounts(spot: CountSpot, top: number, base: number): CountPlacement[] {
  const items: Array<{ key: CountKey; y: number; offsets: readonly number[] }> = [];
  if (spot.visit) items.push({ key: "visit", y: spot.yVisit, offsets: COUNT_OFFSETS.visit });
  if (spot.lookup) items.push({ key: "lookup", y: spot.yLookup, offsets: COUNT_OFFSETS.lookup });
  if (spot.contract) items.push({ key: "contract", y: spot.yContract, offsets: COUNT_OFFSETS.contract });
  if (items.length === 0) return [];

  // 점이 그려지는 자리 — 숫자가 점을 가리지 않게 피한다
  const marks: number[] = [];
  if (spot.lookup || spot.visit) marks.push(spot.yLookup);
  if (spot.contract) marks.push(spot.yContract);

  const cost = (list: ReadonlyArray<CountPlacement>): number => {
    let total = 0;
    list.forEach((a, i) => {
      if (a.y < top - 30) total += 400;
      if (a.y > base - 5) total += 300;
      for (const m of marks) total += Math.max(0, 11 - Math.abs(a.y - m)) * 20;
      if (a.key !== "visit" && Math.abs(a.y - spot.yVisit) < 6) total += 6;
      for (let j = i + 1; j < list.length; j++) total += Math.max(0, COUNT_TEXT_GAP - Math.abs(a.y - list[j].y)) * 40;
    });
    const visit = list.find((a) => a.key === "visit");
    if (visit) for (const a of list) if (a !== visit && a.y < visit.y) total += 8;
    return total;
  };

  const best: { cost: number; list: CountPlacement[] } = { cost: Infinity, list: [] };
  const walk = (index: number, acc: CountPlacement[], penalty: number): void => {
    if (index === items.length) {
      const c = cost(acc) + penalty;
      if (c < best.cost) {
        best.cost = c;
        best.list = [...acc];
      }
      return;
    }
    const item = items[index];
    item.offsets.forEach((offset, n) => {
      acc.push({ key: item.key, y: item.y + offset });
      walk(index + 1, acc, penalty + n * 3);
      acc.pop();
    });
  };
  walk(0, [], 0);
  return best.list;
}

/** 조회율 숫자를 정할 때 이웃으로 보는 점 */
export interface RateNeighbor {
  /** 그 칸에 조회율 점이 있는가 — 조회율 바탕 방문접수가 있는 칸(NO.1033) */
  hasRate: boolean;
  yRate: number;
}

/**
 * 조회율 숫자의 글자 밑선 y — 점 위 9px 가 기본이다.
 *  · 조회율 점이 있는 이웃 중 더 높은 점(조회율이 높은 점)이 있고 이웃이 모두 같거나 더 높으면 → 점 아래 15px
 *  · 위 자리가 없으면(위 칸 맨 위보다 12px 넘게 올라가면) → 점 아래 17px
 * top 은 위 칸의 맨 위 y. 이웃은 바로 앞·뒤 칸이고 조회율 점이 없는 칸은 이웃으로 치지 않는다.
 */
export function rateTextY(points: ReadonlyArray<RateNeighbor>, index: number, top: number): number {
  const p = points[index];
  const around: Array<RateNeighbor | undefined> = [points[index - 1], points[index + 1]];
  const near = around.filter((q): q is RateNeighbor => q !== undefined && q.hasRate);
  const low = near.some((q) => q.yRate < p.yRate - 3) && near.every((q) => q.yRate <= p.yRate + 1);
  const up = !low && p.yRate - 9 > top - 12;
  return up ? p.yRate - 9 : p.yRate + (low ? 15 : 17);
}

/** 숫자를 적는 간격 — 1 매 칸, 2 두 칸마다, 0 마지막 칸만 */
export type ValueStep = 0 | 1 | 2;

/** 조회율 숫자 간격 — 칸 폭 34px 이상이면 매 칸, 17px 이상이면 두 칸마다, 그보다 좁으면 마지막만 */
export function rateStep(slot: number): ValueStep {
  return slot >= 34 ? 1 : slot * 2 >= 34 ? 2 : 0;
}

/** 건수 숫자 간격 — 필요한 폭 = 가장 큰 건수의 자릿수 × 7 + 5(px). 칸이 그 폭 이상이면 매 칸, 절반 이상이면 두 칸마다, 아니면 마지막만 */
export function countStep(slot: number, maxCount: number): ValueStep {
  const need = String(maxCount).length * 7 + 5;
  return slot >= need ? 1 : slot * 2 >= need ? 2 : 0;
}

/** 마지막 칸부터 거꾸로 센 번호(back, 마지막 칸이 0)가 적는 칸인지 */
export function isShownAt(back: number, step: ValueStep): boolean {
  return step ? back % step === 0 : back === 0;
}

/** 가로 이름표 하나가 차지하는 폭(px) — 일 34 · 주 34(좁은 배치)/52(넓은 배치) · 월 34(두 해에 걸치면 60) */
export function axisLabelWidth(grain: PerfGrain, narrow: boolean, multiYear: boolean): number {
  if (grain === "week") return narrow ? 34 : 52;
  if (grain === "month") return multiYear ? 60 : 34;
  return 34;
}

/** 가로 이름표를 몇 칸마다 적는지(마지막 칸부터 거꾸로) — 이름표 폭이 칸 폭보다 크면 겹치지 않게 건너뛴다 */
export function axisLabelEvery(slot: number, labelWidth: number): number {
  return Math.max(1, Math.ceil(labelWidth / slot));
}
