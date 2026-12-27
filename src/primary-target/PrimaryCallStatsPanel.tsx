"use client";

// 컨설턴트 앱 「1차 DB 오토콜」 콜 통계 대시보드 — 콜라이저 통계와 동일한 지표 전체를 기간별·날짜별·담당자별로 보여 준다.
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { CALL_GAP_BREAKS_KST } from "../rules/call-gaps";
import { STAFF_HANGUP_COLUMN_LABEL, STAFF_HANGUP_NOTE } from "../rules/ended-by";
import { formatReasonSplit } from "../rules/end-reason";
import { formatPerHour } from "../rules/hourly";
import { onAutocallResultEdited } from "../screen/result-edited";
import type { AutocallSelect } from "../settings/types";
import { TD_CELL, TH_CELL } from "../ui/Table";
import { cn } from "../ui/cn";
import { createLatestOnly } from "./blocked-view";
import DefaultSelect from "./DefaultSelect";
import { DEFAULT_PRIMARY_TARGET_TEXTS } from "./endpoints";
import {
  HOURLY_COL_ORDER_HINT,
  hourlyByStaffCells,
  hourlyCellsInOrder,
  hourlyColumnEmphasis,
  sortHourlyByVisits,
} from "./hourly-by-staff-view";
import {
  applyStatsDateChange,
  formatCallSpan as fmtSpan,
  mergeStaffOptions,
  staffOptionLabel,
  type StaffOption,
} from "./primary-autocall-view";
import type { PrimaryCallSource, PrimaryCallStatsData } from "./types";
import { useHourlyColOrder } from "./use-hourly-col-order";

type PresetKey = "today" | "yesterday" | "7d" | "30d";
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
/**
 * 표 칸 수 — 빈 줄·날짜 머리 colSpan 이 함께 따른다. 0.9.14 「기계 응답」·「기계 응답 허비 시간」·「실근무 시간」 세 칸(NO.975),
 * 0.9.44 「영업자 선끊기」 한 칸(NO.976)이 늘어 22칸.
 */
const STAT_COLS = 22;
/** 간격에서 빼는 시간 안내 — 값은 rules 의 CALL_GAP_BREAKS_KST 한 곳에서 온다(NO.967). */
const GAP_BREAKS_TEXT = CALL_GAP_BREAKS_KST.map((b) => `${b.label}(${b.start}~${b.end})`).join("·");
/** 기계 응답 셈 안내(NO.975) — 응답에 기계 응답 칸이 있을 때만 바닥글에 붙인다. */
const MACHINE_NOTE_TEXT =
  "총 전화 건 수 = 실제 연결 + 미연결(부재·거절) + 기계 응답 · 기계 응답은 실제 연결·연결률·실제 통화 시간·평균 통화·방문접수 전환율에서 빼고 총 발신 시간에는 넣음 · 기계 응답 허비 시간 = 기계 응답 통화의 울린 시간 + 연결 시간(끝난 시각 − 건 시각)";

/** 건수 칸 — 값이 없는 옛 응답은 「-」(NO.975). */
function countText(n: number | undefined): string {
  return typeof n === "number" ? n.toLocaleString("ko-KR") : "-";
}

/** 발신 대비 비율 — 소수 1자리, 발신이 0 이면 「-」(NO.975). */
function ratioText(part: number, total: number): string {
  return total > 0 ? `${((part / total) * 100).toFixed(1)}%` : "-";
}

function kstTodayStr(offsetDays = 0): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000 + offsetDays * 86_400_000);
  return kst.toISOString().slice(0, 10);
}

function fmtClock(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

function dayLabel(day: string): string {
  const [, m, d] = day.split("-");
  const w = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";
  return `${Number(m)}/${Number(d)}(${w})`;
}

/**
 * 표의 담당자 칸 — WEDLY 직원 줄이 섞인 응답(includesWedly, 컨설턴트 앱 최고 관리자)일 때만 이름 뒤에 출처 딱지(리플로·WEDLY)를 붙인다(NO.924).
 * 아닐 때는 이름만 그려 지금 화면과 똑같다. 딱지는 이 화면 「통화 결과별 분포」 알약(WEDLY=파랑 옅은 바탕, 리플로=회색 옅은 바탕)을 본떴다.
 */
export function StatNameCell({
  name,
  source,
  includesWedly,
}: {
  name: string;
  source?: PrimaryCallSource;
  includesWedly?: boolean;
}) {
  if (!includesWedly) return <>{name}</>;
  const isWedly = source === "wedly";
  return (
    // 좁은 칸에서 이름과 딱지가 두 줄로 갈라지지 않게 한 묶음으로 둔다.
    <span className="inline-flex items-center whitespace-nowrap">
      {name}
      {/* 글자 크기(text-wedly-label)는 이 폴더 규칙대로 cn 밖에서 잇는다 — 층을 모르는 그냥 twMerge 로 합치면 뒤의 글자 색에 밀려 지워진다(primary-autocall-view.test 「cn(twMerge)으로 합치지 않는다」). */}
      <span
        className={`text-wedly-label ${cn(
          "ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 align-middle font-semibold",
          isWedly ? "bg-wedly-bg-blue text-wedly-accent-ink" : "bg-wedly-bg-gray text-wedly-t2",
        )}`}
      >
        {isWedly ? "WEDLY" : "리플로"}
      </span>
    </span>
  );
}

/**
 * 업무폰 칸(NO.967) — 건수, 시간을 주면 그 아래 작은 회색 줄로 통화 시간.
 * 새 칸이 없는 옛 응답(undefined)·업무폰 기록이 없는 사람(null → undefined)은 「-」.
 */
export function WorkPhoneCell({ count, sec }: { count: number | undefined; sec?: number }) {
  if (count === undefined) return <>-</>;
  return (
    <>
      {count.toLocaleString("ko-KR")}
      {sec !== undefined && count > 0 && <span className="block text-wedly-hint text-wedly-muted">{fmtSpan(sec)}</span>}
    </>
  );
}

interface PrimaryCallStatsPanelProps {
  /** 통계 주소(`endpoints.stats`) */
  statsUrl: string;
  /** 「전체 담당자」 고르기 칸(`slots.Select`) — 안 주면 기본 `<select>` */
  Select?: AutocallSelect;
  onNotify?: (msg: string) => void;
  /** 고른 기간에 통화 기록이 없을 때 표 안 글(0.9.5, `texts.statsEmpty`) — 안 주면 일루아 글자 그대로 */
  emptyText?: string;
  /** 「영업자별 시간당 통화」 표 칸 순서 통로(0.9.20, `endpoints.statsColOrder`) — GET 순서·바꿀 권한 / PUT `{ colOrder, baseVersion }`. 없으면 기본 순서·끌 수 없음 */
  colOrderUrl?: string;
}

export default function PrimaryCallStatsPanel({
  statsUrl,
  Select = DefaultSelect,
  onNotify,
  emptyText = DEFAULT_PRIMARY_TARGET_TEXTS.statsEmpty,
  colOrderUrl,
}: PrimaryCallStatsPanelProps) {
  const [preset, setPreset] = useState<PresetKey | null>("today");
  const [from, setFrom] = useState(() => kstTodayStr(0));
  const [to, setTo] = useState(() => kstTodayStr(0));
  const [staffFilter, setStaffFilter] = useState("");
  const [data, setData] = useState<PrimaryCallStatsData | null>(null);
  // 담당자를 고르면 ERP 가 그 사람만 돌려주므로, 받은 담당자를 모아 두어 다른 담당자로 다시 바꿀 수 있게 한다.
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const applyPreset = (p: PresetKey) => {
    setPreset(p);
    if (p === "today") {
      const d = kstTodayStr(0);
      setFrom(d);
      setTo(d);
    } else if (p === "yesterday") {
      const d = kstTodayStr(-1);
      setFrom(d);
      setTo(d);
    } else if (p === "7d") {
      setFrom(kstTodayStr(-6));
      setTo(kstTodayStr(0));
    } else {
      setFrom(kstTodayStr(-29));
      setTo(kstTodayStr(0));
    }
  };

  // 시안: 값이 있을 때만 반영하고, 오늘 뒤는 오늘로, 시작일이 종료일보다 늦으면 바꾼 쪽에 맞춰 준다.
  const changeDate = (which: "from" | "to", value: string) => {
    const nextRange = applyStatsDateChange({ from, to }, which, value, kstTodayStr(0));
    if (!nextRange) return;
    setPreset(null);
    setFrom(nextRange.from);
    setTo(nextRange.to);
  };

  // 마지막으로 보낸 요청의 답만 받는다 — 기간·담당자를 빨리 바꿔 요청이 겹치면 늦게 온 옛 답(숫자·오류·불러오는 중 꺼짐)은 버린다.
  const gateRef = useRef(createLatestOnly());

  const load = useCallback(async (): Promise<boolean> => {
    const gate = gateRef.current;
    const ticket = gate.begin();
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ from, to });
      if (staffFilter) params.set("userId", staffFilter);
      const res = await fetch(`${statsUrl}?${params.toString()}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!gate.isLatest(ticket)) return false;
      if (!res.ok || !json?.success || !json.data) {
        setError(json?.error?.message || "콜 통계를 불러오지 못했습니다.");
        return false;
      }
      const next = json.data as PrimaryCallStatsData;
      setData(next);
      setStaffOptions((prev) => mergeStaffOptions(prev, next.staffList ?? [], next.includesWedly === true));
      return true;
    } catch {
      if (gate.isLatest(ticket)) setError("콜 통계를 불러오지 못했습니다.");
      return false;
    } finally {
      if (gate.isLatest(ticket)) setLoading(false);
    }
  }, [statsUrl, from, to, staffFilter]);

  useEffect(() => {
    const gate = gateRef.current;
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      // 조건이 바뀌었거나 화면을 떠났으면 나가 있는 요청의 답은 모두 버린다
      gate.cancel();
    };
  }, [load]);

  // 녹음 목록에서 결과를 고쳐 저장하면(NO.975) 지금 고른 기간·담당 그대로 다시 읽는다 — 숨겨 둔 탭이어도 숫자가 맞게.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  useEffect(() => onAutocallResultEdited(() => void loadRef.current()), []);

  // 「영업자별 시간당 통화」 칸 순서(0.9.20) — 통계를 읽는 위 효과들보다 뒤에 둔다(통계 요청이 먼저 나간다). 통계를 다시 읽어도 순서 통로는 다시 부르지 않는다.
  const colOrder = useHourlyColOrder(colOrderUrl);

  const s = data?.summary;
  const resultEntries = Object.entries(s?.byResult ?? {}).sort((a, b) => b[1] - a[1]);
  // 0.9.14 기계 응답 칸이 있는 응답만(옛 서버는 칸이 없다) 기계 응답 카드·미연결 보조 글·바닥글 안내를 그린다.
  const machineCalls = typeof s?.machineCalls === "number" ? s.machineCalls : undefined;
  // 0.9.44 영업자 선끊기(NO.976) — 칸이 있는 응답만 연결 카드 한 줄·바닥글 안내를 그린다.
  const staffHangups = typeof s?.staffHangups === "number" ? s.staffHangups : undefined;
  // 0.9.17 미연결 끝난 이유별 건수 한 줄(NO.989) — 빈 글이면 카드 아래에 그리지 않는다.
  const summaryReasonSplit = formatReasonSplit(s?.notConnectedByReason);

  return (
    <div className="flex flex-col gap-4">
      {/* 기간·담당자 필터 막대 */}
      <section className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-wedly-bd bg-white px-4 py-3 shadow-sm">
        <div className="inline-flex rounded-xl border border-wedly-bd bg-wedly-bg-gray p-0.5 max-[560px]:w-full">
          {(
            [
              ["today", "오늘"],
              ["yesterday", "어제"],
              ["7d", "최근 7일"],
              ["30d", "최근 30일"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => applyPreset(k)}
              className={`text-wedly-hint ${cn(
                "rounded-lg px-3 py-1 font-semibold transition-colors duration-150 max-[560px]:flex-1 max-[560px]:px-1.5",
                preset === k ? "bg-wedly-accent text-white shadow-sm" : "text-wedly-t2 hover:text-wedly-navy",
              )}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="조회 시작일"
            value={from}
            max={kstTodayStr(0)}
            onChange={(e) => changeDate("from", e.target.value)}
            className="h-9 rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-sub tabular-nums text-wedly-t1"
          />
          <span className="text-wedly-sub text-wedly-t2">~</span>
          <input
            type="date"
            aria-label="조회 종료일"
            value={to}
            max={kstTodayStr(0)}
            onChange={(e) => changeDate("to", e.target.value)}
            className="h-9 rounded-lg border border-wedly-bd bg-white px-2.5 text-wedly-sub tabular-nums text-wedly-t1"
          />
        </div>

        {data?.scope === "all" && staffOptions.length > 0 && (
          <div className="min-w-[150px]">
            <Select
              value={staffFilter}
              onChange={(val) => setStaffFilter(val)}
              options={[
                { value: "", label: "전체 담당자" },
                ...staffOptions.map((st) => ({ value: st.userId, label: staffOptionLabel(st, data.includesWedly) })),
              ]}
              placeholder="전체 담당자"
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            void load().then((ok) => {
              if (ok) onNotify?.("콜 통계를 새로 고쳤습니다.");
            });
          }}
          className="ml-auto h-8 rounded-xl border border-wedly-bd bg-white px-3 text-wedly-hint font-semibold text-wedly-t1 transition-colors duration-150 hover:bg-wedly-bg-gray"
        >
          새로고침
        </button>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-wedly-bd-red bg-white px-4 py-3 text-wedly-sub font-semibold text-wedly-red-ink">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-wedly-bd bg-white px-4 py-14 text-center text-wedly-sub text-wedly-muted shadow-sm">
          콜 통계를 집계하는 중입니다…
        </div>
      ) : s ? (
        <>
          {/* 핵심 지표 6카드 (콜라이저 전체 항목) + 기계 응답 칸이 있으면 기계 응답 카드(NO.975, 실제 전화 받은 수 다음) + 시간당 통화 값이 있으면 시간당 통화 카드(다음 통화까지 평균 대기 다음) + 업무폰 기록이 있으면 업무폰 카드(NO.967) */}
          <section aria-label="콜 통계 핵심 지표" className="grid grid-cols-1 gap-3 min-[561px]:grid-cols-2 min-[961px]:grid-cols-3">
            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-navy text-xs font-bold text-white">
                발
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">총 전화 건 수</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">
                  {s.calls.toLocaleString("ko-KR")}건
                </p>
                {machineCalls === undefined ? (
                  <p className="text-wedly-hint text-wedly-t2">미연결(부재·거절) {s.notConnected.toLocaleString("ko-KR")}건</p>
                ) : (
                  <p className="text-wedly-hint text-wedly-t2">
                    실제 연결 {s.connectedCalls.toLocaleString("ko-KR")} · 미연결(부재·거절) {s.notConnected.toLocaleString("ko-KR")} · 기계 응답{" "}
                    {machineCalls.toLocaleString("ko-KR")}
                  </p>
                )}
                {summaryReasonSplit !== "" && (
                  <p className="text-wedly-hint text-wedly-t2">미연결 내역: {summaryReasonSplit}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-green text-xs font-bold text-white">
                연
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">실제 전화 받은 수</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-green-ink">
                  {s.connectedCalls.toLocaleString("ko-KR")}건
                </p>
                <p className="text-wedly-hint text-wedly-t2">
                  통화 연결률 {s.connectRate !== null ? `${s.connectRate}%` : "-"}
                </p>
                {staffHangups !== undefined && (
                  <p className="text-wedly-hint text-wedly-t2">
                    {STAFF_HANGUP_COLUMN_LABEL} {staffHangups.toLocaleString("ko-KR")}건
                  </p>
                )}
              </div>
            </div>

            {machineCalls !== undefined && (
              <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
                {/* 칩 색은 옆(연결=초록·걸=남색)·아래(대=보라) 카드와 겹치지 않는 주황 */}
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-orange text-xs font-bold text-white">
                  기
                </div>
                <div>
                  <p className="text-wedly-hint font-semibold text-wedly-muted">기계 응답</p>
                  <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">{machineCalls.toLocaleString("ko-KR")}건</p>
                  <p className="text-wedly-hint text-wedly-t2">
                    허비 시간 {fmtSpan(s.machineSec)} · 발신 대비 {ratioText(machineCalls, s.calls)}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-navy text-xs font-bold text-white">
                걸
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">총 발신 시간 (울림+통화)</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">{fmtSpan(s.dialSec ?? s.totalSec)}</p>
                <p className="text-wedly-hint text-wedly-t2">업무폰 발신 총 소요 시간</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-accent text-xs font-bold text-white">
                통
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">실제 통화한 시간</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-accent-ink">{fmtSpan(s.talkSec)}</p>
                <p className="text-wedly-hint text-wedly-t2">평균 실제 통화 {fmtSpan(s.avgTalkSec)}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-purple text-xs font-bold text-white">
                대
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">다음 통화까지 평균 대기</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-navy">{fmtSpan(s.avgGapSec)}</p>
                <p className="text-wedly-hint text-wedly-t2">가장 긴 공백 {fmtSpan(s.maxGapSec)}</p>
              </div>
            </div>

            {/* 시간당 통화(NO.975 추가 요청) — 응답에 hourly 가 있을 때만. 여러 명이면 한 사람이 한 시간에 건 평균(1명 기준) */}
            {s.hourly && (
              <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-accent text-xs font-bold text-white">
                  시
                </div>
                <div>
                  <p className="text-wedly-hint font-semibold text-wedly-muted">시간당 통화 (1명 기준)</p>
                  <p className="text-wedly-value font-bold tabular-nums text-wedly-accent-ink">
                    {s.hourly.callsPerHour === null ? "-" : `${formatPerHour(s.hourly.callsPerHour)}건`}
                  </p>
                  <p className="text-wedly-hint text-wedly-t2">
                    {`연결 ${formatPerHour(s.hourly.connectedPerHour)} · 미연결 ${formatPerHour(s.hourly.notConnectedPerHour)} · 기계 ${formatPerHour(s.hourly.machinePerHour)}`}
                  </p>
                  <p className="text-wedly-hint text-wedly-t2">{`실근무 ${fmtSpan(s.hourly.activeSec)} 기준`}</p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-gold text-xs font-bold text-wedly-navy">
                방
              </div>
              <div>
                <p className="text-wedly-hint font-semibold text-wedly-muted">방문접수 전환</p>
                <p className="text-wedly-value font-bold tabular-nums text-wedly-accent-ink">
                  {s.visitCount.toLocaleString("ko-KR")}건
                </p>
                <p className="text-wedly-hint text-wedly-t2">
                  연결 대비 전환율 {s.visitRate !== null ? `${s.visitRate}%` : "-"}
                </p>
              </div>
            </div>

            {s.workPhone && (
              <div className="flex items-center gap-3 rounded-2xl border border-wedly-bd bg-white px-4 py-3.5 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-wedly-green text-xs font-bold text-white">
                  폰
                </div>
                <div>
                  <p className="text-wedly-hint font-semibold text-wedly-muted">업무폰 받은 전화</p>
                  <p className="text-wedly-value font-bold tabular-nums text-wedly-green-ink">
                    {s.workPhone.inCalls.toLocaleString("ko-KR")}건
                  </p>
                  <p className="text-wedly-hint text-wedly-t2">
                    부재중 {s.workPhone.missed.toLocaleString("ko-KR")}건 · 거절 {s.workPhone.rejected.toLocaleString("ko-KR")}건 · 직접 건
                    전화 {s.workPhone.manualOut.toLocaleString("ko-KR")}건
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* 통화 결과별 집계 */}
          {resultEntries.length > 0 && (
            <section className="flex flex-wrap items-center gap-2 rounded-xl border border-wedly-bd bg-wedly-bg-gray px-4 py-2.5">
              <span className="text-wedly-hint font-semibold text-wedly-navy">통화 결과별 분포</span>
              {resultEntries.map(([label, cnt]) => (
                <span
                  key={label}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                    label === "방문접수"
                      ? "bg-wedly-bg-blue text-wedly-accent-ink"
                      : "border border-wedly-bd bg-white text-wedly-t1",
                  )}
                >
                  {label} {cnt.toLocaleString("ko-KR")}건
                </span>
              ))}
            </section>
          )}

          {/* 날짜 × 담당자별 상세 표 (콜라이저 동일 열) */}
          <section className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-wedly-bd px-4 py-3">
              <h2 className="text-wedly-section font-semibold text-wedly-navy">날짜별 · 담당자별 콜 통계</h2>
              <span className="text-wedly-hint text-wedly-t2">
                {data.range.from} ~ {data.range.to}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1700px] border-collapse">
                <thead className="bg-wedly-accent text-wedly-tablehead text-white">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold">담당자</th>
                    <th className="px-3 py-2.5 text-right font-semibold">첫 통화</th>
                    <th className="px-3 py-2.5 text-right font-semibold">마지막 통화</th>
                    <th
                      className="px-3 py-2.5 text-right font-semibold"
                      title="첫 통화부터 마지막 통화가 끝날 때까지에서 점심·쉬는 시간·휴가를 뺀 시간"
                    >
                      실근무 시간
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">전화 건 수</th>
                    <th className="px-3 py-2.5 text-right font-semibold">실제 연결</th>
                    <th className="px-3 py-2.5 text-right font-semibold" title={STAFF_HANGUP_NOTE}>
                      {STAFF_HANGUP_COLUMN_LABEL}
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">미연결</th>
                    <th className="px-3 py-2.5 text-right font-semibold">기계 응답</th>
                    <th className="px-3 py-2.5 text-right font-semibold">기계 응답 허비 시간</th>
                    <th className="px-3 py-2.5 text-right font-semibold">연결률</th>
                    <th className="px-3 py-2.5 text-right font-semibold">총 발신 시간</th>
                    <th className="px-3 py-2.5 text-right font-semibold">실제 통화 시간</th>
                    <th className="px-3 py-2.5 text-right font-semibold">평균 통화</th>
                    <th className="px-3 py-2.5 text-right font-semibold">다음 통화 대기</th>
                    <th className="px-3 py-2.5 text-right font-semibold">가장 긴 공백</th>
                    <th className="px-3 py-2.5 text-right font-semibold">방문접수</th>
                    <th className="px-3 py-2.5 text-right font-semibold">받은 전화</th>
                    <th className="px-3 py-2.5 text-right font-semibold">부재중</th>
                    <th className="px-3 py-2.5 text-right font-semibold">거절</th>
                    <th className="px-3 py-2.5 text-right font-semibold">직접 건 전화</th>
                    <th className="px-3 py-2.5 text-left font-semibold">휴가</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-wedly-bd/70 text-wedly-sub text-wedly-t1">
                  {data.rows.length === 0 ? (
                    <tr>
                      <td colSpan={STAT_COLS} className="px-4 py-12 text-center text-wedly-muted">
                        {emptyText}
                      </td>
                    </tr>
                  ) : (
                    data.rows.map((r, i) => (
                      <Fragment key={`${r.day}|${r.userId}`}>
                        {(i === 0 || data.rows[i - 1].day !== r.day) && (
                          <tr>
                            <th
                              colSpan={STAT_COLS}
                              scope="colgroup"
                              className="bg-wedly-bg-gray px-3 py-1.5 text-left text-wedly-label font-semibold text-wedly-navy"
                            >
                              {dayLabel(r.day)}
                            </th>
                          </tr>
                        )}
                        <tr className="hover:bg-wedly-bg-gray/50">
                          <td className="px-3 py-2.5 font-semibold text-wedly-navy">
                            <StatNameCell name={r.name} source={r.source} includesWedly={data.includesWedly} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtClock(r.firstCallAt)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtClock(r.lastCallAt)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.activeSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{r.calls.toLocaleString("ko-KR")}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-wedly-green-ink">
                            {r.connectedCalls.toLocaleString("ko-KR")}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{countText(r.staffHangups)}</td>
                          <td
                            className={
                              formatReasonSplit(r.notConnectedByReason)
                                ? "px-3 py-2.5 text-right tabular-nums cursor-help"
                                : "px-3 py-2.5 text-right tabular-nums"
                            }
                            title={formatReasonSplit(r.notConnectedByReason) || undefined}
                          >
                            {r.notConnected.toLocaleString("ko-KR")}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{countText(r.machineCalls)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.machineSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {r.connectRate !== null ? `${r.connectRate}%` : "-"}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.dialSec ?? r.totalSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-wedly-accent-ink">
                            {fmtSpan(r.talkSec)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.avgTalkSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.avgGapSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtSpan(r.maxGapSec)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-wedly-accent-ink">
                            {r.visitCount.toLocaleString("ko-KR")}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <WorkPhoneCell count={r.workPhone?.inCalls} sec={r.workPhone?.inSec} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <WorkPhoneCell count={r.workPhone?.missed} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <WorkPhoneCell count={r.workPhone?.rejected} />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <WorkPhoneCell count={r.workPhone?.manualOut} sec={r.workPhone?.manualOutSec} />
                          </td>
                          <td className="px-3 py-2.5 text-left">{r.leave || "-"}</td>
                        </tr>
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-wedly-bd px-4 py-2.5 text-wedly-hint text-wedly-t2">
              총 발신 시간 = 울린 시간 + 실제 통화 시간{machineCalls !== undefined && " + 기계 응답 연결 시간"} · 평균 통화 = 실제 통화 시간 ÷ 실제 연결 수 · {machineCalls !== undefined && `${MACHINE_NOTE_TEXT} · `}다음 통화 대기/가장 긴 공백 = 같은 날 앞 통화 종료 ~ 다음 통화 시작 간격에서 {GAP_BREAKS_TEXT}·휴가 시간을 뺀 값 · 받은 전화·부재중·거절·직접 건 전화 = 오토콜 앱이 올린 업무폰 통화 기록(오토콜로 건 전화는 직접 건 전화에서 뺌){staffHangups !== undefined && ` · ${STAFF_HANGUP_NOTE}`}
            </div>
          </section>

          {/* 영업자별 시간당 통화(NO.975 추가 요청) — 고른 기간 합산. 0.9.18: 칸 순서는 대표님 지시 순서(hourly-by-staff-view.ts), 줄은 방문 접수 수 많은 순. 칸이 없는 옛 응답은 그리지 않는다.
              0.9.20: 바꿀 수 있는 사람은 칸 제목을 끌어 순서를 바꾼다(저장은 colOrderUrl 한 곳). 「영업자」 칸은 맨 앞에 고정. */}
          {Array.isArray(data.hourlyByStaff) && (
            <section aria-label="영업자별 시간당 통화" className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-wedly-bd px-4 py-3">
                <h2 className="text-wedly-section font-semibold text-wedly-navy">영업자별 시간당 통화</h2>
                <span className="text-wedly-hint text-wedly-t2">
                  {data.range.from} ~ {data.range.to}
                </span>
              </div>
              {colOrder.canEdit && data.hourlyByStaff.length > 0 && (
                <p className="border-b border-wedly-bd px-4 py-2 text-wedly-hint text-wedly-t2">{HOURLY_COL_ORDER_HINT}</p>
              )}
              {/* 저장 결과 안내 — 빈 글일 때는 화면 낭독기용으로만 두어 자리를 차지하지 않는다 */}
              {(colOrder.canEdit || colOrder.status !== "") && (
                <p
                  role="status"
                  aria-live="polite"
                  className={
                    colOrder.status !== ""
                      ? "border-b border-wedly-bd px-4 py-2 text-wedly-hint font-semibold text-wedly-navy"
                      : "sr-only"
                  }
                >
                  {colOrder.status}
                </p>
              )}
              {data.hourlyByStaff.length === 0 ? (
                <p className="px-4 py-8 text-center text-wedly-sub text-wedly-muted">기간 안에 통화한 영업자가 없습니다</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1380px] border-collapse">
                    <thead className="text-wedly-tablehead">
                      <tr>
                        <th className={`${TH_CELL} text-left`}>영업자</th>
                        {colOrder.order.map((column) => {
                          const { className: dragClass, ...dragProps } = colOrder.headProps(column);
                          const headClass = `${TH_CELL} whitespace-nowrap text-right`;
                          return (
                            <th key={column} {...dragProps} className={dragClass ? `${headClass} ${dragClass}` : headClass}>
                              {column}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {sortHourlyByVisits(data.hourlyByStaff).map((h) => {
                        const cells = hourlyCellsInOrder(hourlyByStaffCells(h, data.range.from !== data.range.to), colOrder.order);
                        return (
                          <tr key={`${h.source}|${h.userId}`}>
                            <td className={`${TD_CELL} whitespace-nowrap font-semibold`}>
                              <StatNameCell name={h.name} source={h.source} includesWedly />
                            </td>
                            {cells.map(({ column, text }) => {
                              // 방문 접수 수(정렬 기준)·시간당 전화 수는 굵게 — 자리가 아니라 칸 이름을 따른다
                              const { bold, accent } = hourlyColumnEmphasis(column);
                              return (
                                <td
                                  key={column}
                                  className={cn(
                                    `${TD_CELL} whitespace-nowrap text-right tabular-nums`,
                                    bold && "font-semibold",
                                    accent && "text-wedly-accent-ink",
                                  )}
                                >
                                  {text}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="border-t border-wedly-bd px-4 py-2.5 text-wedly-hint text-wedly-t2">
                방문 접수 수 많은 순. 실 근무 시간 = 그날 첫 통화를 건 시각부터 마지막 통화가 끝난 시각까지에서 {GAP_BREAKS_TEXT}·휴가를 뺀 시간. 시간당 = 건수 ÷ 실 근무 시간. 실 근무가 30분이 안 되면 「-」. 연결률 = 실제 연결 ÷ 전화 건 수(기계 응답은 실제 연결에 넣지 않음). 전화 건 시간 = 울린 시간 + 통화 시간(기계 응답 포함). 1콜당 평균 통화 시간 = 실제 통화 시간 ÷ 실제 연결 수. 다음 통화 대기 시간 = 같은 날 앞 통화 끝 ~ 다음 통화 시작 평균. 여러 날을 고르면 첫 통화·마지막 통화에 날짜가 붙습니다.
              </div>
            </section>
          )}

          {/* 영업자별 기계 응답 현황(NO.975) — 고른 기간 합산, 서버가 허비 시간 많은 순으로 보낸 순서 그대로. 칸이 없는 옛 응답은 그리지 않는다 */}
          {Array.isArray(data.machineByStaff) && (
            <section aria-label="영업자별 기계 응답 현황" className="overflow-hidden rounded-2xl border border-wedly-bd bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-wedly-bd px-4 py-3">
                <h2 className="text-wedly-section font-semibold text-wedly-navy">영업자별 기계 응답 현황</h2>
                <span className="text-wedly-hint text-wedly-t2">
                  {data.range.from} ~ {data.range.to}
                </span>
              </div>
              {data.machineByStaff.length === 0 ? (
                <p className="px-4 py-8 text-center text-wedly-sub text-wedly-muted">고른 기간에 기계 응답이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse">
                    <thead className="text-wedly-tablehead">
                      <tr>
                        <th className={`${TH_CELL} text-left`}>영업자</th>
                        <th className={`${TH_CELL} text-left`}>출처</th>
                        <th className={`${TH_CELL} text-right`}>총 발신</th>
                        <th className={`${TH_CELL} text-right`}>기계 응답</th>
                        <th className={`${TH_CELL} text-right`}>허비 시간</th>
                        <th className={`${TH_CELL} text-right`}>비율</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.machineByStaff.map((m) => (
                        <tr key={`${m.source}|${m.userId}`}>
                          <td className={`${TD_CELL} font-semibold`}>{m.name}</td>
                          <td className={TD_CELL}>{m.source === "wedly" ? "WEDLY" : "리플로"}</td>
                          <td className={`${TD_CELL} text-right tabular-nums`}>{m.calls.toLocaleString("ko-KR")}</td>
                          <td className={`${TD_CELL} text-right tabular-nums`}>{m.machineCalls.toLocaleString("ko-KR")}</td>
                          <td className={`${TD_CELL} text-right tabular-nums`}>{fmtSpan(m.machineSec)}</td>
                          <td className={`${TD_CELL} text-right tabular-nums`}>
                            {typeof m.machineRate === "number" ? `${m.machineRate.toFixed(1)}%` : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="border-t border-wedly-bd px-4 py-2.5 text-wedly-hint text-wedly-t2">
                허비 시간 = 기계 응답 통화의 울린 시간 + 연결 시간(끝난 시각 − 건 시각) · 비율 = 기계 응답 ÷ 총 발신 · 허비 시간 많은 순
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
