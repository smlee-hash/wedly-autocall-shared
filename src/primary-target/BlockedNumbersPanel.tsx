"use client";

// 「수신거부·없는 번호」 탭 — 오토콜이 걸지 않는 번호(수신거부·결번)를 모아 보기만 한다.
// 이 목록에는 전화 걸기·방문접수 단추를 두지 않는다. 오토콜 차례는 ERP 가 이 번호를 늘 빼고 정한다.
import { useEffect, useRef, useState } from "react";
import { cn } from "../ui/cn";
import { resolvePrimaryTargetTexts, type PrimaryTargetTexts } from "./endpoints";
import {
  blockedBodyState,
  blockedReasonText,
  createLatestOnly,
  loadBlockedPage,
  type BlockedBodyState,
} from "./blocked-view";
import {
  formatPageRange,
  progressStatusDotClass,
  primaryDateColumn,
  SHEET_FIRST_AT_UNKNOWN,
} from "./primary-autocall-view";
import type { ExternalPrimaryRow, ExternalPrimaryRowsData } from "./types";

const PAGE_SIZE = 50;
const SEARCH_MAX_LENGTH = 50;
const SEARCH_DELAY_MS = 300;

interface BlockedNumbersPanelProps {
  /** 목록 주소(`endpoints.rows`) — 이 탭은 `?view=blocked` 를 붙여 묻는다 */
  rowsUrl: string;
  /** 앱마다 다른 글자(연동 꺼짐 안내) — 안 주면 일루아 글자 그대로. 화면이 받은 값을 그대로 넘긴다. */
  texts?: PrimaryTargetTexts;
  /** NO.1062 지정 DB 직원인지 — 이 탭의 첫 답이 오기 전 날짜 칸 이름에만 쓴다. */
  uploadList?: boolean;
}

export default function BlockedNumbersPanel({ rowsUrl, texts, uploadList = false }: BlockedNumbersPanelProps) {
  const [data, setData] = useState<ExternalPrimaryRowsData | null>(null);
  // 효과 안에서 곧바로 상태를 바꾸지 않도록, 「불러오는 중」은 마지막으로 읽은 쪽·검색어와 지금 값을 견주어 정한다.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  // 「다시 불러오기」를 누를 때마다 하나씩 올려 같은 쪽·검색어도 다시 묻는다
  const [reload, setReload] = useState(0);
  const loading = loadedKey !== `${page}|${query}|${reload}`;
  const gateRef = useRef(createLatestOnly());

  // 쪽·검색어가 바뀔 때마다 한 번 묻는다. 상태는 응답을 받은 뒤에만 바꾸고,
  // 그 사이 쪽·검색어가 또 바뀌었거나 창을 닫았으면 늦게 온 응답은 버린다.
  useEffect(() => {
    const gate = gateRef.current;
    const ticket = gate.begin();
    const key = `${page}|${query}|${reload}`;
    void loadBlockedPage(fetch, rowsUrl, page, query, PAGE_SIZE).then((result) => {
      if (!gate.isLatest(ticket)) return;
      if (result.ok) {
        setData(result.data);
        setError("");
      } else {
        // 실패하면 옛 쪽의 줄·쪽 정보를 버린다 — 옛 줄이나 「없습니다」가 오류와 함께 보이지 않고, 「이전」으로 돌아갈 수 있게
        setData(null);
        setError(result.message);
      }
      setLoadedKey(key);
    });
    return () => gate.cancel();
  }, [rowsUrl, page, query, reload]);

  // 검색어는 잠깐 멈춘 뒤 한 번만 묻고, 첫 쪽부터 다시 본다.
  useEffect(() => {
    const trimmed = searchInput.trim().slice(0, SEARCH_MAX_LENGTH);
    if (trimmed === query) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(trimmed);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, query]);

  const rows = data?.rows ?? [];
  const uploaded = data ? Boolean(data.filterSummary?.assignedDb) : uploadList;
  const pageInfo = data?.page ?? {
    number: page,
    size: PAGE_SIZE,
    total: 0,
    pages: 1,
    query,
  };
  const bodyState = blockedBodyState({
    loading,
    hasData: data !== null,
    error,
    disabled: Boolean(data?.filterSummary && !data.filterSummary.enabled),
    rowCount: rows.length,
  });

  return (
    <section
      aria-label="수신거부·없는 번호 목록"
      className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-wedly-bd px-4 py-3">
        <input
          type="search"
          aria-label="수신거부·없는 번호 검색"
          value={searchInput}
          maxLength={SEARCH_MAX_LENGTH}
          onChange={(e) => setSearchInput(e.target.value.slice(0, SEARCH_MAX_LENGTH))}
          placeholder="상호명·대표자·연락처·주소 검색"
          className="h-9 w-64 max-w-full rounded-lg border border-wedly-bd bg-white px-3 text-wedly-sub text-wedly-t1 placeholder:text-wedly-muted focus:border-wedly-accent focus:outline-none focus:ring-2 focus:ring-wedly-accent"
        />
        {data && (
          <span className="inline-flex items-center rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-wedly-t1">
            {query ? "검색 결과" : "모두"} {pageInfo.total.toLocaleString("ko-KR")}건
          </span>
        )}
        <span className="ml-auto text-wedly-hint text-wedly-t2 max-[560px]:ml-0">
          이 목록의 번호는 오토콜이 걸지 않습니다
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse">
          <thead className="bg-wedly-accent text-wedly-tablehead text-white">
            <tr>
              <th className="w-28 px-3 py-2.5 text-left font-semibold whitespace-nowrap">걸지 않는 까닭</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">{primaryDateColumn(uploaded).label}</th>
              <th className="w-40 px-3 py-2.5 text-left font-semibold whitespace-nowrap">상호명</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">대표자명</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">연락처</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">사업장 주소</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">진행상태</th>
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">최근 통화·메모</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-wedly-bd/70 text-wedly-sub text-wedly-t1">
            <BlockedRowsBody
              state={bodyState}
              rows={rows}
              query={query}
              error={error}
              onRetry={() => setReload((n) => n + 1)}
              integrationOff={resolvePrimaryTargetTexts(texts).integrationOff}
              uploadList={uploaded}
            />
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-wedly-bd bg-wedly-bg-gray/40 px-4 py-2.5">
        <span className="text-wedly-hint font-semibold tabular-nums text-wedly-t2">{formatPageRange(pageInfo)}</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || pageInfo.number <= 1}
            onClick={() => setPage(Math.max(1, pageInfo.number - 1))}
            className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-40"
          >
            이전
          </button>
          <span className="min-w-[56px] text-center text-wedly-hint font-semibold tabular-nums text-wedly-navy">
            {pageInfo.number} / {pageInfo.pages}
          </span>
          <button
            type="button"
            disabled={loading || pageInfo.number >= pageInfo.pages}
            onClick={() => setPage(pageInfo.number + 1)}
            className="h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray disabled:opacity-40"
          >
            다음
          </button>
        </div>
      </div>
    </section>
  );
}

/** 목록 칸 — 보기만 한다. 줄마다 전화 걸기·방문접수 같은 단추를 두지 않는다(오토콜이 걸지 않는 번호다). */
export function BlockedRowsBody({
  state,
  rows,
  query,
  error,
  onRetry,
  integrationOff = resolvePrimaryTargetTexts(undefined).integrationOff,
  uploadList = false,
}: {
  state: BlockedBodyState;
  rows: ExternalPrimaryRow[];
  query: string;
  error: string;
  onRetry: () => void;
  /** 연동 꺼짐 안내 글 — 안 주면 일루아 글자 그대로 */
  integrationOff?: string;
  /** 지정 DB 면 날짜 칸이 「DB 올린 날」 값이다 */
  uploadList?: boolean;
}) {
  const dateColumn = primaryDateColumn(uploadList);
  return (
    <>
      {state === "loading" ? (
        <tr>
          <td colSpan={8} className="px-4 py-12 text-center text-wedly-muted">
            수신거부·없는 번호를 불러오는 중입니다…
          </td>
        </tr>
      ) : state === "error" ? (
        <tr>
          <td colSpan={8} role="alert" className="px-4 py-12 text-center">
            <p className="text-wedly-sub font-semibold text-wedly-red">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 h-8 rounded-lg border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
            >
              다시 불러오기
            </button>
          </td>
        </tr>
      ) : state === "disabled" ? (
        <tr>
          <td colSpan={8} className="px-4 py-12 text-center">
            <p className="text-wedly-section font-semibold text-wedly-navy">{integrationOff}</p>
          </td>
        </tr>
      ) : state === "empty" ? (
        <tr>
          <td colSpan={8} className="px-4 py-12 text-center">
            <p className="text-wedly-section font-semibold text-wedly-navy">
              {query ? "검색 결과가 없습니다" : "수신거부·없는 번호가 없습니다"}
            </p>
          </td>
        </tr>
      ) : (
        rows.map((row) => (
          <tr key={row.id} className="transition-colors duration-150 hover:bg-wedly-bg-gray/60">
            <td className="px-3 py-2.5 whitespace-nowrap">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-0.5 text-xs font-semibold",
                  row.skipReason === "dead-number"
                    ? "border-wedly-bd text-wedly-t2"
                    : "border-wedly-bd-red text-wedly-red",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    row.skipReason === "dead-number" ? "bg-wedly-muted" : "bg-wedly-red",
                  )}
                />
                {blockedReasonText(row)}
              </span>
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
              {dateColumn.value(row) === SHEET_FIRST_AT_UNKNOWN ? (
                <span className="text-wedly-muted">{SHEET_FIRST_AT_UNKNOWN}</span>
              ) : (
                dateColumn.value(row)
              )}
            </td>
            <td className="min-w-[160px] px-3 py-2.5 font-bold text-wedly-navy">
              {row.companyName || "(상호명 없음)"}
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap">{row.ceoName || "—"}</td>
            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{row.phone || "—"}</td>
            <td className="px-3 py-2.5 whitespace-nowrap">
              <span
                className="inline-block max-w-[240px] truncate align-bottom"
                title={row.businessAddress || undefined}
              >
                {row.businessAddress || "—"}
              </span>
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-wedly-bd bg-white px-2.5 py-0.5 text-xs font-semibold text-wedly-t1">
                <span
                  className={cn("h-1.5 w-1.5 rounded-full", progressStatusDotClass(row.progressStatus, row.visited))}
                />
                {row.visited ? "방문접수" : row.progressStatus || "대기"}
              </span>
            </td>
            <td className="max-w-[240px] truncate px-3 py-2.5 text-wedly-t2" title={row.latestMemo}>
              {row.latestMemo || "—"}
            </td>
          </tr>
        ))
      )}
    </>
  );
}
