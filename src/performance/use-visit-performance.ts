"use client";

// NO.965 「성과」 탭 — 성과 자료를 한 번 읽어 오는 훅.
//  · GET <endpoint> → { success:true, data } 또는 { success:false, error:{ code, message } }.
//    주소는 앱이 정한다 — ERP `/api/primary-db/performance`, 일루아 `/api/primary-autocall/performance`(ERP 로 중계).
//  · 화면은 이 자료를 한 번 읽고 안에서 집계한다(기간·영업자를 바꿀 때마다 다시 부르지 않는다).
//  · 실패하면 「다시 시도」로 한 번 더 읽는다. 늦게 온 옛 응답이 새 응답을 덮지 않게 번호표로 가른다.
import { useCallback, useEffect, useState } from "react";
import type { VisitPerformanceData } from "./types";

export type PerformanceLoad =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; data: VisitPerformanceData };

function isPerformanceData(value: unknown): value is VisitPerformanceData {
  return typeof value === "object" && value !== null && Array.isArray((value as { rows?: unknown }).rows);
}

async function fetchPerformance(endpoint: string): Promise<VisitPerformanceData> {
  const res = await fetch(endpoint, { cache: "no-store" });
  const json: unknown = await res.json().catch(() => null);
  const body = (typeof json === "object" && json !== null ? json : {}) as { success?: unknown; data?: unknown };
  if (!res.ok || body.success !== true || !isPerformanceData(body.data)) throw new Error("성과 자료를 읽지 못했습니다");
  return body.data;
}

/**
 * @param endpoint 성과 자료 주소(앱마다 다름)
 * @param refreshKey 탭이 다시 보일 때마다 바뀌는 번호(PrimaryDbTabs) — 바뀌면 「불러오는 중」 없이 숫자만 새로 읽는다.
 *  화면(PerformanceBoard)은 그대로 남아 고른 기간·영업자·거르기·펼침이 유지된다. 다시 읽기가 실패하면 옛 숫자를 그대로 둔다.
 */
export function useVisitPerformance(endpoint: string, refreshKey = 0): [PerformanceLoad, () => void] {
  const [state, setState] = useState<PerformanceLoad>({ kind: "loading" });
  // 「다시 시도」를 누를 때마다 올라가는 번호 — 바뀌면 아래 효과가 자료를 다시 읽는다
  const [attempt, setAttempt] = useState(0);

  // 번호가 바뀌거나 화면이 닫히면 alive 를 꺼서 늦게 온 옛 응답을 버린다.
  useEffect(() => {
    let alive = true;
    fetchPerformance(endpoint)
      .then((data) => {
        if (alive) setState({ kind: "ready", data });
      })
      .catch(() => {
        // 이미 숫자를 보여 주고 있으면(조용히 다시 읽던 중) 실패 화면으로 바꾸지 않는다
        if (alive) setState((prev) => (prev.kind === "ready" ? prev : { kind: "error" }));
      });
    return () => {
      alive = false;
    };
  }, [attempt, refreshKey, endpoint]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return [state, retry];
}
