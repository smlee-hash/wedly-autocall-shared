"use client";

// 시간 안내 규칙(slack-time-notice.ts)을 React 화면에 잇는 얇은 고리 — 규칙은 틀 없이 시험하고, 여기는 구독만 한다.
import { useEffect, useState, useSyncExternalStore } from "react";
import { pickVisitTimesAnswer, type CallVisitTimesAnswer } from "./call-visit-times";
import { fetchCustomerVisitTimesWithRetry, fetchMatchedItemIds } from "./schedule-validation";
import {
  createTimeNoticeStore,
  type TimeNoticeStore,
  type TimeNoticeStoreOptions,
  type TimeNoticeView,
} from "./slack-time-notice";
import type { CustomerVisitTimesAnswer } from "./types";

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

/**
 * NO.998 통화 창 「고객 지역」·「방문 가능 시간」 — 통화 창 업체 주소로 검사 통로를 묻는다.
 * active 가 false 면 묻지 않는다. 실패하면 3초 뒤 한 번만 다시 묻고, 창이 닫히거나 주소가 바뀌면 다시 묻기를 멈춘다.
 * 반환: undefined(불러오는 중 — 주소가 바뀌었거나 아직 답 없음) · null(불러오지 못함) · 답. 판(version)만 바뀌면 옛 답을 계속 보이고,
 * 같은 주소의 이전 답이 있으면 판이 바뀐 뒤 다시 물은 답이 실패여도 덮지 않되 stale 표시를 붙인다(화면이 「이전 내용」이라고 알린다).
 * 창이 닫히거나 주소·판이 바뀌면 저장해 둔 실패를 지운다 — 다시 묻는 동안 「불러오지 못했습니다」 대신 「불러오는 중…」이다.
 */
export function useCallVisitTimes(
  active: boolean,
  address: string,
  version: number | null,
  scheduleCheckUrl: string,
): CallVisitTimesAnswer | null | undefined {
  const [state, setState] = useState<{ address: string; answer: CustomerVisitTimesAnswer | null; stale?: true } | null>(null);
  const trimmed = address.trim();
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void fetchCustomerVisitTimesWithRetry(
      trimmed,
      { url: scheduleCheckUrl },
      { shouldRetry: () => !cancelled },
    ).then((answer) => {
      if (cancelled) return;
      setState((prev) =>
        answer === null && prev !== null && prev.address === trimmed && prev.answer !== null
          ? { address: prev.address, answer: prev.answer, stale: true }
          : { address: trimmed, answer },
      );
    });
    return () => {
      cancelled = true;
      setState((prev) => (prev !== null && prev.answer === null ? null : prev));
    };
  }, [active, trimmed, version, scheduleCheckUrl]);
  return active ? pickVisitTimesAnswer(state, trimmed) : undefined;
}
