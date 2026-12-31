"use client";

// ERP 새 「전화하기」 화면(slots.DialWorkspace)만 쓰는 상태와 읽기 — 옛 화면(슬롯 없음)은 이 값을 읽지 않는다.
import { useCallback, useState } from "react";
import type { DialView } from "./dial-context";
import type { PrimaryTargetEndpoints } from "./endpoints";
import type { ExternalPrimaryRowDetail, ExternalPrimaryRowsData } from "./types";

export function useDialSlot(endpoints: PrimaryTargetEndpoints, pageSize: number) {
  const [view, setView] = useState<DialView>("dial");
  // 가운데 칸에서 저장을 끝낸 시도 번호 — 상태를 다시 읽지 못해도 같은 결과 칸이 또 뜨지 않게(옛 창의 「저장하면 닫기」).
  const [savedResultId, setSavedResultId] = useState<string | null>(null);
  const [endingCall, setEndingCall] = useState(false);

  const loadRowsPage = useCallback(
    async (page: number): Promise<ExternalPrimaryRowsData | null> => {
      try {
        const params = new URLSearchParams({ page: String(page), size: String(pageSize) });
        const res = await fetch(`${endpoints.rows}?${params.toString()}`, { cache: "no-store" });
        const json = await res.json().catch(() => null);
        return res.ok && json?.success && json.data ? (json.data as ExternalPrimaryRowsData) : null;
      } catch {
        return null;
      }
    },
    [endpoints, pageSize],
  );

  const loadRow = useCallback(
    async (entryId: string): Promise<ExternalPrimaryRowDetail | null> => {
      try {
        const res = await fetch(endpoints.row(entryId), { cache: "no-store" });
        const json = await res.json().catch(() => null);
        return res.ok && json?.success && json.data ? (json.data as ExternalPrimaryRowDetail) : null;
      } catch {
        return null;
      }
    },
    [endpoints],
  );

  return { view, setView, savedResultId, setSavedResultId, endingCall, setEndingCall, loadRowsPage, loadRow };
}
