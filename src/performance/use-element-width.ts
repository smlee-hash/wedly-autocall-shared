"use client";

// NO.965 「성과」 탭 — 상자의 실제 가로 폭을 재서 돌려준다(차트가 폭에 맞춰 다시 그려지도록).
// 처음 그리기 전에 한 번 재고(깜빡임 없이), 이후에는 크기가 바뀔 때마다 다시 잰다.
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

export function useElementWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);

  const read = useCallback(() => {
    const el = ref.current;
    if (el) setWidth(el.clientWidth);
  }, []);

  useLayoutEffect(() => {
    read();
    const el = ref.current;
    if (el && typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(read);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [read]);

  return [ref, width];
}
