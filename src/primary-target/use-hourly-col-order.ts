"use client";

// 「영업자별 시간당 통화」 표 칸 순서(0.9.20)를 React 화면에 잇는 얇은 고리 — 순서 규칙·응답 읽기는 hourly-by-staff-view.ts 의 순수 함수가 맡고,
// 여기는 앱이 넘긴 주소 한 곳에서 읽고(GET)·저장하고(PUT)·머리 칸 끌기 이벤트를 잇기만 한다. 패널과 ERP 「리플로 콜 통계」 창이 같이 쓴다.
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  DEFAULT_HOURLY_COL_ORDER,
  HOURLY_COL_ORDER_SAVED_MESSAGE,
  HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE,
  interpretHourlyColOrderPut,
  moveHourlyColumn,
  parseHourlyColOrderGet,
  sameHourlyColOrder,
  type HourlyColumn,
} from "./hourly-by-staff-view";

export interface UseHourlyColOrderOptions {
  /** 머리 줄 바탕 — 진한 파랑 머리 줄(ERP 「리플로 콜 통계」 창)이면 "dark"(놓을 자리 선이 흰색). 없으면 "light" */
  tone?: "light" | "dark";
}

/** 머리 칸(th)에 펼쳐 줄 속성 — 끌 수 없으면 className 이 빈 글이고 나머지는 없어 지금 화면과 똑같다 */
export interface HourlyColHeadProps {
  draggable?: true;
  onDragStart?: (e: DragEvent<HTMLElement>) => void;
  onDragOver?: (e: DragEvent<HTMLElement>) => void;
  onDragLeave?: (e: DragEvent<HTMLElement>) => void;
  onDrop?: (e: DragEvent<HTMLElement>) => void;
  onDragEnd?: (e: DragEvent<HTMLElement>) => void;
  /** 끌 수 있는 칸 모양 · 끄는 중 · 놓을 자리 선 — 머리 칸 className 뒤에 붙인다 */
  className: string;
}

export interface HourlyColOrderView {
  /** 지금 칸 순서(영업자 칸 제외 13칸) */
  order: readonly HourlyColumn[];
  /** 바꿀 수 있는 사람인가 — 참일 때만 안내 글(HOURLY_COL_ORDER_HINT)을 보인다 */
  canEdit: boolean;
  /** 지금 끌 수 있는가 — 바꿀 수 있고 저장 중이 아닐 때 */
  draggable: boolean;
  /** 저장 결과 안내 글(없으면 빈 글) */
  status: string;
  /** 칸 하나의 머리 칸 속성 */
  headProps: (column: HourlyColumn) => HourlyColHeadProps;
}

interface OrderState {
  url: string | undefined;
  order: readonly HourlyColumn[];
  version: number;
  canEdit: boolean;
}

/** 주소가 없거나 아직 못 읽은 상태 — 기본 순서·끌 수 없음 */
function baseState(url: string | undefined): OrderState {
  return { url, order: DEFAULT_HOURLY_COL_ORDER, version: 0, canEdit: false };
}

/**
 * 칸 순서 연결 장치. url 이 없으면 통로를 부르지 않고 기본 순서·끌 수 없음이다.
 * 화면이 뜰 때(url 이 바뀔 때만) GET 을 한 번 부르고, 읽기에 실패하면 기본 순서·끌 수 없음.
 * 끌어 놓으면 화면 순서를 바로 바꾸고 PUT { colOrder, baseVersion } 으로 저장한다 — 실패하면 바꾸기 전 순서로 되돌린다.
 */
export function useHourlyColOrder(url: string | undefined, options?: UseHourlyColOrderOptions): HourlyColOrderView {
  const target = url || undefined;
  const dark = options?.tone === "dark";
  const [state, setState] = useState<OrderState>(() => baseState(target));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  // 끄는 칸·놓을 자리 칸 — 끄는 칸은 ref 에도 둔다(시험·일부 브라우저의 dataTransfer 는 getData 가 비어 있다)
  const [dragging, setDragging] = useState<HourlyColumn | null>(null);
  const [overColumn, setOverColumn] = useState<HourlyColumn | null>(null);
  const dragRef = useRef<HourlyColumn | null>(null);
  const stateRef = useRef(state);
  const savingRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const apply = useCallback((next: OrderState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  // 순서는 화면을 열 때 한 번만 읽는다 — 통계를 다시 읽어도 여기는 다시 부르지 않는다. 언마운트·주소 변경 뒤에 늦게 온 답은 버린다.
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    // 패널의 통계 요청도 setTimeout 0 으로 나가므로 같은 방식으로 뒤에 선다 — 통계 요청이 먼저 나간다.
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(target, { cache: "no-store" });
          const json: unknown = await res.json().catch(() => null);
          if (cancelled) return;
          const parsed = res.ok ? parseHourlyColOrderGet(json) : null;
          if (parsed) apply({ url: target, order: parsed.colOrder, version: parsed.version, canEdit: parsed.canEdit });
        } catch {
          // 읽지 못하면 기본 순서·끌 수 없음 그대로 — 표는 그대로 보인다
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [target, apply]);

  // 다른 주소의 값이 남아 있으면 쓰지 않는다
  const current = state.url === target ? state : baseState(target);
  const draggable = target !== undefined && current.canEdit && !saving;

  const clearDrag = () => {
    dragRef.current = null;
    setDragging(null);
    setOverColumn(null);
  };

  /** 끌어 놓은 결과를 저장한다 — 먼저 화면 순서를 바꾸고, 서버 답에 따라 맞추거나 되돌린다 */
  const save = async (from: HourlyColumn, to: HourlyColumn) => {
    if (!target || savingRef.current) return;
    const before = stateRef.current;
    if (before.url !== target || !before.canEdit) return;
    const next = moveHourlyColumn(before.order, from, to);
    if (sameHourlyColOrder(next, before.order)) return;
    savingRef.current = true;
    setSaving(true);
    setStatus("");
    apply({ ...before, order: next });
    try {
      const res = await fetch(target, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ colOrder: next, baseVersion: before.version }),
      });
      const json: unknown = await res.json().catch(() => null);
      if (!aliveRef.current) return;
      const result = interpretHourlyColOrderPut(res.status, json);
      if (result.action === "ok") {
        apply({ ...before, order: result.colOrder, version: result.version });
        setStatus(HOURLY_COL_ORDER_SAVED_MESSAGE);
      } else if (result.action === "conflict") {
        // 다른 사람이 먼저 바꿨다 — 최신 순서·세대로 맞춘다
        apply({ ...before, order: result.colOrder, version: result.version });
        setStatus(result.message);
      } else {
        // 권한이 없어졌으면(403) 끌기도 잠근다
        apply({ ...before, canEdit: result.forbidden ? false : before.canEdit });
        setStatus(result.message);
      }
    } catch {
      if (!aliveRef.current) return;
      apply(before);
      setStatus(HOURLY_COL_ORDER_SAVE_FAILED_MESSAGE);
    } finally {
      savingRef.current = false;
      if (aliveRef.current) setSaving(false);
    }
  };

  const headProps = (column: HourlyColumn): HourlyColHeadProps => {
    if (!draggable) return { className: "" };
    const classes = ["cursor-grab select-none"];
    if (dragging === column) classes.push("opacity-60");
    if (dragging !== null && dragging !== column && overColumn === column) {
      // 놓으면 들어갈 쪽에 굵은 선 — 오른쪽으로 끌면 뒤, 왼쪽으로 끌면 앞
      const after = current.order.indexOf(dragging) < current.order.indexOf(column);
      if (after) classes.push(dark ? "border-r-2 border-r-white" : "border-r-2 border-r-wedly-accent");
      else classes.push(dark ? "border-l-2 border-l-white" : "border-l-2 border-l-wedly-accent");
    }
    return {
      draggable: true,
      className: classes.join(" "),
      onDragStart: (e) => {
        if (savingRef.current || !stateRef.current.canEdit) {
          e.preventDefault();
          return;
        }
        dragRef.current = column;
        setDragging(column);
        const dt = e.dataTransfer as DataTransfer | undefined;
        if (dt) {
          dt.effectAllowed = "move";
          dt.setData("text/plain", column);
        }
      },
      onDragOver: (e) => {
        if (dragRef.current === null) return;
        // 막지 않으면 브라우저가 drop 을 주지 않는다
        e.preventDefault();
        const dt = e.dataTransfer as DataTransfer | undefined;
        if (dt) dt.dropEffect = "move";
        setOverColumn(column);
      },
      onDragLeave: () => setOverColumn((prev) => (prev === column ? null : prev)),
      onDrop: (e) => {
        e.preventDefault();
        const from = dragRef.current;
        // drop 뒤 저장이 시작되면 칸이 다시 그려져 dragend 를 못 받을 수 있어 여기서도 끄는 표시를 지운다
        clearDrag();
        if (from === null || from === column) return;
        void save(from, column);
      },
      onDragEnd: () => clearDrag(),
    };
  };

  return { order: current.order, canEdit: current.canEdit, draggable, status, headProps };
}
