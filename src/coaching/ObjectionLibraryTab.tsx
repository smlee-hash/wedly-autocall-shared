"use client";

// NO.1014 오토콜 응대 코칭 — 「반론 응대 모음」 탭 입구(유형별 응대 · 내 통화 코칭).
// 「내 통화 코칭」은 처음 고를 때 읽으며, 새 결과 알림·숫자 표시·주기적 다시 읽기는 두지 않는다.
import { useState, type ComponentType } from "react";
import PerfCard from "../performance/PerfCard";
import { cn } from "../ui/cn";
import MyCoachCallsPanel from "./MyCoachCallsPanel";
import ObjectionLibraryByKind, { type ObjectionLibraryByKindProps } from "./ObjectionLibraryByKind";
import type { CoachingEndpoints, ObjectionKind } from "./types";
import { useMyCoachCalls, useObjectionLibrary } from "./use-coaching-data";

export interface ObjectionLibraryTabProps {
  endpoints: CoachingEndpoints;
  viewerUserId: string;
  refreshKey?: number;
  /** 「유형별 응대」를 앱 모양으로 갈아 끼운다. 주지 않으면 지금 화면 그대로다(ERP 새 화면) */
  TypeView?: ComponentType<ObjectionLibraryByKindProps>;
}

type SubView = "type" | "mine";

function LoadingCard() {
  return (
    <PerfCard role="status" aria-busy="true">
      <p className="py-6 text-center text-wedly-sub text-wedly-t2">반론 응대 모음을 불러오는 중입니다…</p>
    </PerfCard>
  );
}

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <PerfCard role="alert">
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <p className="text-wedly-section font-bold text-wedly-navy">반론 응대 모음을 불러오지 못했습니다</p>
        <p className="text-wedly-sub text-wedly-t2">잠시 뒤에 다시 시도해 주세요.</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 h-[30px] cursor-pointer rounded-lg border border-wedly-accent bg-wedly-bg-blue px-3 text-xs font-semibold text-wedly-accent-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
        >
          다시 시도
        </button>
      </div>
    </PerfCard>
  );
}

export default function ObjectionLibraryTab({
  endpoints,
  viewerUserId,
  refreshKey = 0,
  TypeView = ObjectionLibraryByKind,
}: ObjectionLibraryTabProps) {
  const [view, setView] = useState<SubView>("type");
  const [mineOpened, setMineOpened] = useState(false);
  const [selectedKind, setSelectedKind] = useState<ObjectionKind | "all">("all");
  const [query, setQuery] = useState("");

  const [libraryLoad, retryLibrary] = useObjectionLibrary(endpoints.library, refreshKey);
  const myCalls = useMyCoachCalls(mineOpened ? endpoints.myCalls : null, endpoints.feedback, refreshKey);

  function handleViewKind(kind: ObjectionKind) {
    setSelectedKind(kind);
    setQuery("");
    setView("type");
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label="모음 보기" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={view === "type"}
            onClick={() => setView("type")}
            className={cn(
              "h-7 cursor-pointer rounded-full border px-3 text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
              view === "type"
                ? "border-wedly-navy bg-wedly-navy text-white"
                : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
            )}
          >
            유형별 응대
          </button>
          <button
            type="button"
            aria-pressed={view === "mine"}
            onClick={() => {
              setMineOpened(true);
              setView("mine");
            }}
            className={cn(
              "h-7 cursor-pointer rounded-full border px-3 text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
              view === "mine"
                ? "border-wedly-navy bg-wedly-navy text-white"
                : "border-wedly-bd bg-white text-wedly-t2 hover:bg-wedly-bg-gray",
            )}
          >
            내 통화 코칭
          </button>
        </div>
        <span className="ml-auto text-xs leading-[18px] text-wedly-t2">
          {view === "type"
            ? "최근 30일 · 우수 응대자의 실제 응대 · 하루 한 번 새로 고름"
            : "최근 30일 · 반론이 나온 내 통화만 · 최근 순"}
        </span>
      </div>

      {view === "type" ? (
        libraryLoad.kind === "loading" ? (
          <LoadingCard />
        ) : libraryLoad.kind === "error" ? (
          <ErrorCard onRetry={retryLibrary} />
        ) : (
          <TypeView
            library={libraryLoad.data}
            viewerUserId={viewerUserId}
            selectedKind={selectedKind}
            onSelectKind={setSelectedKind}
            query={query}
            onQueryChange={setQuery}
            clipUrl={endpoints.clip}
          />
        )
      ) : myCalls.load.kind === "loading" ? (
        <LoadingCard />
      ) : myCalls.load.kind === "error" ? (
        <ErrorCard onRetry={myCalls.retry} />
      ) : (
        <MyCoachCallsPanel calls={myCalls.load.data.calls} onVote={myCalls.vote} onViewKind={handleViewKind} clipUrl={endpoints.clip} />
      )}
    </section>
  );
}
