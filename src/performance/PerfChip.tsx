"use client";

// NO.965 1차 DB 「성과」 탭 — 기간·거르기에 쓰는 알약 단추(시안 v2 .chip). 눌린 단추는 aria-pressed 로 알린다.
import type { ReactNode } from "react";
import { cn } from "../ui/cn";

export function PerfChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "h-[30px] cursor-pointer rounded-lg border px-[11px] text-[12.5px] focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
        pressed
          ? "border-wedly-accent bg-wedly-bg-blue font-semibold text-wedly-accent-ink"
          : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
      )}
    >
      {children}
    </button>
  );
}
