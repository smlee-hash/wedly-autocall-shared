"use client";

// NO.965 1차 DB 「성과」 탭 — 탭 한 개의 입구(ERP 1차 DB·일루아 1차 DB 오토콜이 같이 쓴다).
// 성과 자료를 읽어 와서(GET endpoint — ERP `/api/primary-db/performance`, 일루아 `/api/primary-autocall/performance`)
// 받으면 PerformanceBoard 에 넘긴다.
//  · 읽는 동안: 「성과를 불러오는 중입니다」
//  · 실패: 「성과를 불러오지 못했습니다」 + 「다시 시도」
//  · refreshKey(탭이 다시 보일 때마다 바뀜)가 바뀌면 화면은 그대로 두고 숫자만 새로 읽는다(use-visit-performance).
import PerfCard from "./PerfCard";
import PerformanceBoard, { type PerformanceBoardSlots } from "./PerformanceBoard";
import { useVisitPerformance } from "./use-visit-performance";

export interface PrimaryPerformanceTabProps extends PerformanceBoardSlots {
  /** 성과 자료 주소 — 응답은 { success:true, data: VisitPerformanceData } */
  endpoint: string;
  /** 탭이 다시 보일 때마다 바꾸는 번호 — 바뀌면 화면은 그대로 두고 숫자만 새로 읽는다 */
  refreshKey?: number;
}

export default function PrimaryPerformanceTab({ endpoint, refreshKey = 0, Select, renderDrawer }: PrimaryPerformanceTabProps) {
  const [load, retry] = useVisitPerformance(endpoint, refreshKey);

  if (load.kind === "loading") {
    return (
      <PerfCard role="status" aria-busy="true" data-perf-state="loading">
        <p className="py-6 text-center text-wedly-sub text-wedly-t2">성과를 불러오는 중입니다…</p>
      </PerfCard>
    );
  }

  if (load.kind === "error") {
    return (
      <PerfCard role="alert" data-perf-state="error">
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <p className="text-wedly-section font-bold text-wedly-navy">성과를 불러오지 못했습니다</p>
          <p className="text-wedly-sub text-wedly-t2">잠시 뒤에 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-1 h-[30px] cursor-pointer rounded-lg border border-wedly-accent bg-wedly-bg-blue px-3 text-xs font-semibold text-wedly-accent-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent"
          >
            다시 시도
          </button>
        </div>
      </PerfCard>
    );
  }

  return <PerformanceBoard data={load.data} Select={Select} renderDrawer={renderDrawer} />;
}
