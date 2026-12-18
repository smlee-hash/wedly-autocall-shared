"use client";

// NO.1014 오토콜 응대 코칭 — 「반론 응대 모음 · 유형별 응대」(시안 #sub-type).
// 왼쪽 유형 목록(자주 나온 순) + 오른쪽 검색칸·유형별 카드(pickExamples 로 본인 응대를 빼고 최대 3개).
import { useMemo } from "react";
import { cn } from "../ui/cn";
import CoachExampleCard from "./CoachExampleCard";
import { filterLibrary, pickExamples } from "./coaching-view";
import { OBJECTION_KIND_LABEL, type ObjectionKind, type ObjectionLibrary } from "./types";

export interface ObjectionLibraryByKindProps {
  library: ObjectionLibrary;
  viewerUserId: string;
  selectedKind: ObjectionKind | "all";
  onSelectKind: (kind: ObjectionKind | "all") => void;
  query: string;
  onQueryChange: (query: string) => void;
  clipUrl: (exampleId: string) => string;
}

export default function ObjectionLibraryByKind({
  library,
  viewerUserId,
  selectedKind,
  onSelectKind,
  query,
  onQueryChange,
  clipUrl,
}: ObjectionLibraryByKindProps) {
  const sortedKinds = useMemo(() => [...library.kinds].sort((a, b) => b.count30d - a.count30d), [library.kinds]);
  const totalCount = useMemo(() => sortedKinds.reduce((sum, item) => sum + item.count30d, 0), [sortedKinds]);
  const filtered = useMemo(() => filterLibrary(library.kinds, selectedKind, query), [library.kinds, selectedKind, query]);
  const hasQuery = query.trim() !== "";

  return (
    <div className="grid grid-cols-[220px_minmax(0,1fr)] items-start gap-3 max-[980px]:grid-cols-1">
      <nav aria-label="반론 유형" className="rounded-2xl border border-wedly-bd bg-white p-2">
        <p className="mb-1.5 ml-2.5 mr-2.5 mt-1 text-xs leading-[18px] text-wedly-t2">최근 30일 · 자주 나온 순</p>
        <button
          type="button"
          aria-pressed={selectedKind === "all"}
          onClick={() => onSelectKind("all")}
          className={cn(
            "flex h-9 w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 text-left text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
            selectedKind === "all" ? "bg-wedly-bg-blue font-bold text-wedly-navy" : "bg-transparent text-wedly-t1 hover:bg-wedly-bg-page",
          )}
        >
          <span>전체</span>
          <span className="font-normal text-wedly-t2 tabular-nums">{totalCount}</span>
        </button>
        {sortedKinds.map((item) => {
          const active = selectedKind === item.kind;
          return (
            <button
              key={item.kind}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectKind(item.kind)}
              className={cn(
                "flex h-9 w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 text-left text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
                active ? "bg-wedly-bg-blue font-bold text-wedly-navy" : "bg-transparent text-wedly-t1 hover:bg-wedly-bg-page",
              )}
            >
              <span>{OBJECTION_KIND_LABEL[item.kind]}</span>
              <span className="font-normal text-wedly-t2 tabular-nums">{item.count30d}</span>
            </button>
          );
        })}
      </nav>

      <div>
        <div className="mb-2.5 flex gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="고객이 한 말로 찾기 — 예: 비싸요, 바빠요, 어디서 번호"
            aria-label="반론 찾기"
            className="h-9 flex-1 rounded-[10px] border border-wedly-bd bg-white px-3 text-sm text-wedly-t1 placeholder:text-wedly-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="inline-flex h-9 cursor-pointer items-center justify-center whitespace-nowrap rounded-[14px] border border-wedly-bd bg-white px-3 text-sm font-bold text-wedly-t1 hover:bg-wedly-bg-gray focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
            >
              지우기
            </button>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-wedly-bd bg-white px-4 py-3.5">
            <h3 className="m-0 text-wedly-sub font-bold text-wedly-t1">맞는 반론이 아직 없습니다</h3>
            <p className="mb-0 mt-1.5 text-xs text-wedly-t2">
              다른 낱말로 찾아보세요. 새 반론은 통화가 쌓이면 하루 한 번 더해집니다.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const picked = pickExamples(item.examples, item.kind, viewerUserId, 3);
            return (
              <article key={item.kind} className="mb-2.5 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 last:mb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-5 items-center rounded-full bg-wedly-bg-yellow px-2 text-[11px] font-bold text-wedly-gold-ink">
                    {OBJECTION_KIND_LABEL[item.kind]}
                  </span>
                  <h3 className="m-0 text-wedly-sub font-bold text-wedly-t1">“{item.quote}”</h3>
                  <span className="ml-auto text-xs text-wedly-t2 tabular-nums">최근 30일 {item.count30d}회</span>
                </div>
                {picked.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-2">
                    {picked.map((example, idx) => (
                      <CoachExampleCard key={example.id} example={example} clipSrc={clipUrl(example.id)} top={idx === 0} />
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
