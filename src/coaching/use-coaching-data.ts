"use client";

// NO.1014 오토콜 응대 코칭 — 「반론 응대 모음」(유형별 응대 · 내 통화 코칭)·관리자 「코칭 설정」 자료를 읽어 오는 훅.
//  · 모두 화면(탭)을 열 때 읽는다. 주기적으로 다시 읽지 않고 새 결과 알림·숫자 표시도 없다(2026-12-17 대표 결정, 노션 9절).
//  · GET <endpoint> → { success:true, data } 또는 { success:false, error:{ code, message } }. 주소는 앱이 정한다.
//  · 읽기 모양은 성과 훅(use-visit-performance)과 같다: 실패하면 「다시 시도」, 이미 보여 주던 자료가 있으면 다시 읽기가 실패해도 그대로 둔다.
//  · 설정은 PUT 으로 저장하고, 저장이 성공하면 돌려받은 자료로 화면을 바로 바꾼다.
import { useCallback, useEffect, useState } from "react";
import type { CoachConfig, CoachingSettingsData, CoachVote, MyCoachCalls, ObjectionLibrary } from "./types";

export type CoachLoad<T> = { kind: "loading" } | { kind: "error" } | { kind: "ready"; data: T };

type SaveResult = { ok: true } | { ok: false; message: string };

const SAVE_FAILED = "설정을 저장하지 못했습니다";

/** 주소가 없을 때 보여 주는 상태(렌더마다 새로 만들지 않는다) */
const LOADING: { kind: "loading" } = { kind: "loading" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLibrary(value: unknown): value is ObjectionLibrary {
  return isRecord(value) && Array.isArray(value.kinds);
}

function isMyCalls(value: unknown): value is MyCoachCalls {
  return isRecord(value) && Array.isArray(value.calls);
}

function isSettingsData(value: unknown): value is CoachingSettingsData {
  return isRecord(value) && isRecord(value.config) && isRecord(value.stats) && isRecord(value.budget);
}

async function fetchData<T>(endpoint: string, isData: (value: unknown) => value is T): Promise<T> {
  const res = await fetch(endpoint, { cache: "no-store" });
  const json: unknown = await res.json().catch(() => null);
  const body: Record<string, unknown> = isRecord(json) ? json : {};
  const data = body.data;
  if (!res.ok || body.success !== true || !isData(data)) throw new Error("코칭 자료를 읽지 못했습니다");
  return data;
}

/** 자료 하나를 읽는 공통 훅. 둘째 값 = 다시 시도, 셋째 값 = 읽은 자료를 직접 바꾸기(저장 성공 때), 넷째 값 = 읽은 자료를 고쳐 쓰기(도움 표시). */
function useCoachLoad<T>(
  endpoint: string | null,
  refreshKey: number,
  isData: (value: unknown) => value is T,
): [CoachLoad<T>, () => void, (data: T) => void, (change: (data: T) => T) => void] {
  const [state, setState] = useState<CoachLoad<T>>(LOADING);
  // 「다시 시도」를 누를 때마다 올라가는 번호 — 바뀌면 아래 효과가 자료를 다시 읽는다
  const [attempt, setAttempt] = useState(0);

  // 번호가 바뀌거나 화면이 닫히면 alive 를 꺼서 늦게 온 옛 응답을 버린다.
  useEffect(() => {
    if (endpoint === null) return undefined;
    let alive = true;
    fetchData(endpoint, isData)
      .then((data) => {
        if (alive) setState({ kind: "ready", data });
      })
      .catch(() => {
        // 이미 자료를 보여 주고 있으면(조용히 다시 읽던 중) 실패 화면으로 바꾸지 않는다
        if (alive) setState((prev) => (prev.kind === "ready" ? prev : { kind: "error" }));
      });
    return () => {
      alive = false;
    };
  }, [attempt, refreshKey, endpoint, isData]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  const replace = useCallback((data: T) => {
    setState({ kind: "ready", data });
  }, []);

  const update = useCallback((change: (data: T) => T) => {
    setState((prev) => (prev.kind === "ready" ? { kind: "ready", data: change(prev.data) } : prev));
  }, []);

  return [endpoint === null ? LOADING : state, retry, replace, update];
}

/**
 * 반론 응대 모음. endpoint 가 null 이면 부르지 않고 「불러오는 중」으로 둔다.
 * @param refreshKey 바뀌면 「불러오는 중」 없이 자료만 새로 읽는다(실패하면 옛 자료 유지).
 */
export function useObjectionLibrary(endpoint: string | null, refreshKey = 0): [CoachLoad<ObjectionLibrary>, () => void] {
  const [load, retry] = useCoachLoad(endpoint, refreshKey, isLibrary);
  return [load, retry];
}

/**
 * 「내 통화 코칭」 — 최근 30일 · 반론이 나온 내 통화. endpoint 가 null 이면 부르지 않고 「불러오는 중」으로 둔다.
 * vote 는 화면을 바로 바꾸고 서버(feedbackEndpoint, POST { attemptId, exampleId, vote })에 보낸다 — 보내기가 실패해도 화면은 그대로 둔다.
 */
export function useMyCoachCalls(
  endpoint: string | null,
  feedbackEndpoint: string | null,
  refreshKey = 0,
): { load: CoachLoad<MyCoachCalls>; retry(): void; vote(attemptId: string, exampleId: string, vote: CoachVote): void } {
  const [load, retry, , update] = useCoachLoad(endpoint, refreshKey, isMyCalls);

  const vote = useCallback(
    (attemptId: string, exampleId: string, choice: CoachVote) => {
      update((data) => ({
        calls: data.calls.map((c) => (c.attemptId === attemptId ? { ...c, feedback: { ...c.feedback, [exampleId]: choice } } : c)),
      }));
      if (feedbackEndpoint === null) return;
      fetch(feedbackEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId, exampleId, vote: choice }),
      }).catch(() => undefined);
    },
    [feedbackEndpoint, update],
  );

  return { load, retry, vote };
}

/** 응답 error.message 가 글자면 그것, 아니면 기본 문구 */
function saveErrorMessage(error: unknown): string {
  if (isRecord(error) && typeof error.message === "string" && error.message.trim() !== "") return error.message;
  return SAVE_FAILED;
}

/** 관리자 코칭 설정 — 읽기 + 저장(PUT { config }). 저장 중에는 saving 이 true. */
export function useCoachingSettings(endpoint: string | null): {
  load: CoachLoad<CoachingSettingsData>;
  retry(): void;
  save(config: CoachConfig): Promise<SaveResult>;
  saving: boolean;
} {
  const [load, retry, replace] = useCoachLoad(endpoint, 0, isSettingsData);
  const [saving, setSaving] = useState(false);

  const save = useCallback(
    async (config: CoachConfig): Promise<SaveResult> => {
      if (endpoint === null) return { ok: false, message: SAVE_FAILED };
      setSaving(true);
      try {
        const res = await fetch(endpoint, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config }),
        });
        const json: unknown = await res.json().catch(() => null);
        const body: Record<string, unknown> = isRecord(json) ? json : {};
        const data = body.data;
        if (res.ok && body.success === true && isSettingsData(data)) {
          replace(data);
          return { ok: true };
        }
        return { ok: false, message: saveErrorMessage(body.error) };
      } catch {
        return { ok: false, message: SAVE_FAILED };
      } finally {
        setSaving(false);
      }
    },
    [endpoint, replace],
  );

  return { load, retry, save, saving };
}
