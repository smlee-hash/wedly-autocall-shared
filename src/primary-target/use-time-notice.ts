"use client";

// 시간 안내 규칙(slack-time-notice.ts)을 React 화면에 잇는 얇은 고리 — 규칙은 틀 없이 시험하고, 여기는 구독만 한다.
import { useEffect, useState, useSyncExternalStore } from "react";
import { fetchMatchedItemIds } from "./schedule-validation";
import {
  createTimeNoticeStore,
  type TimeNoticeStore,
  type TimeNoticeStoreOptions,
  type TimeNoticeView,
} from "./slack-time-notice";

export function useTimeNotice(options?: TimeNoticeStoreOptions): { store: TimeNoticeStore; view: TimeNoticeView } {
  const [store] = useState<TimeNoticeStore>(() => createTimeNoticeStore(options));
  const view = useSyncExternalStore(store.subscribe, store.getView, store.getView);
  return { store, view };
}

/**
 * 안내 창이 열릴 때 「지금 통화 업체」로 표시할 요청 id 를 ERP 에 묻는다.
 * 창이 열려 있고 주소나 요청 버전이 바뀔 때만 다시 묻고, 실패하면 빈 목록이다.
 */
export function useMatchedNoticeItemIds(
  open: boolean,
  address: string,
  version: number | null,
  scheduleCheckUrl: string,
): string[] {
  const [state, setState] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
  const key = `${address.trim()}\u0000${version ?? ""}`;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchMatchedItemIds(address, { url: scheduleCheckUrl }).then((ids) => {
      if (!cancelled) setState({ key, ids });
    });
    return () => {
      cancelled = true;
    };
  }, [open, address, key, scheduleCheckUrl]);
  // 주소·버전이 바뀐 직후에는 옛 답을 보이지 않는다
  return state.key === key ? state.ids : [];
}
