"use client";

// NO.775 막대에서 여는 창 셋 — 업무폰 연결·업무폰·오늘 기록. 모두 공용 Modal(Esc·뒤판·X 로 닫힌다)을 쓰고 한 번에 하나만 뜬다.
// 오토콜 설정 창은 앱이 따로 그리거나(AutocallWorkspace 의 renderSettings) 안 주면 보기 전용 창(AutocallRulesDialog)이 뜬다. 통화 결과는 창이 아니라 왼쪽 아래 통화 칸(AutocallCallPanel)에서 저장한다.
import { useEffect, useState } from "react";
import { formatPairingCode, isOutdatedApp, MIN_APP_VERSION_LABEL } from "../rules";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { TableFrame, TD_CELL, TH_CELL } from "../ui/Table";
import { cn } from "../ui/cn";
import { deviceLine, fmtDuration, todayRows, type AutocallDevice, type AutocallScreenState } from "./autocall-view";
import type { PairingData, Reply } from "./use-autocall";

// Button secondary md 와 같은 모양 — 내려받기는 단추가 아니라 링크라서 클래스만 맞춘다.
const LINK_BUTTON =
  "inline-flex h-9 items-center justify-center gap-2 rounded-wedly-btn border border-wedly-bd bg-white px-4 text-sm font-bold text-wedly-t1 transition-colors hover:bg-wedly-bg-gray active:bg-wedly-bg-sidebar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2";

// ── 업무폰 연결 창 ──

interface PairingDialogProps {
  /** 열릴 때마다 새 연결 번호를 받는다 */
  requestPairing: () => Promise<Reply<PairingData>>;
  /** 뒤판·Esc·X */
  onClose: () => void;
  /** 「앱에 넣었어요」 — 창을 닫고 상태를 다시 읽는다 */
  onDone: () => void;
}

export function PairingDialog({ requestPairing, onClose, onDone }: PairingDialogProps) {
  // 연결 번호는 이 창 안 상태에만 둔다 — 창이 닫히면 함께 지워진다.
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    void requestPairing().then((reply) => {
      if (!alive) return;
      if (reply.ok) setCode(reply.data.code);
      else setError(reply.message);
    });
    return () => {
      alive = false;
    };
  }, [requestPairing]);

  return (
    <Modal open onClose={onClose} title="업무폰 연결" widthClass="max-w-md">
      <div className="flex flex-col gap-3.5">
        <ol className="flex list-decimal flex-col gap-1.5 pl-[18px] text-wedly-sub text-wedly-t2">
          <li>업무폰에서 「오토콜 앱 내려받기」를 열어 앱을 설치합니다.</li>
          <li>앱을 열고 「통화 읽기 켜기」를 눌러 허용합니다. 녹음은 삼성 「전화」 앱이 그대로 합니다.</li>
          <li>아래 번호를 앱에 넣습니다. 10분 동안만 쓸 수 있습니다.</li>
        </ol>
        <div
          aria-live="polite"
          className="rounded-2xl border border-dashed border-wedly-bd-blue bg-wedly-bg-page p-3.5 text-center text-[30px] leading-[38px] font-bold tracking-[4px] text-wedly-navy tabular-nums"
        >
          {error !== "" ? (
            <span role="alert" className="block text-wedly-sub font-normal tracking-normal text-wedly-red-ink">{error}</span>
          ) : code === null ? (
            "…"
          ) : (
            // 서버가 이미 4-4 로 나눠 주므로 대시를 뺀 뒤 나눈다(두 번 나누면 대시가 겹친다)
            formatPairingCode(code.replace(/[\s-]/g, ""))
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a href="/api/autocall/app" download className={LINK_BUTTON}>오토콜 앱 내려받기</a>
          <Button type="button" variant="primary" size="md" onClick={onDone}>앱에 넣었어요</Button>
        </div>
      </div>
    </Modal>
  );
}

// ── 업무폰 창 ──

interface DeviceDialogProps {
  device: AutocallDevice;
  serverNowMs: number;
  unlinking: boolean;
  onUnlink: () => Promise<Reply<unknown>>;
  onClose: () => void;
}

export function DeviceDialog({ device, serverNowMs, unlinking, onUnlink, onClose }: DeviceDialogProps) {
  const [error, setError] = useState("");
  // 옛 판(1.3.0 앞)이면 오토콜을 시작할 수 없다 — 새 판을 받을 길을 이 창에 둔다
  const outdated = isOutdatedApp(device.appVersion);

  // 연결 끊기는 시안대로 확인 창 없이 바로 한다 — 끊으면 창을 닫는다
  const unlink = async () => {
    setError("");
    const reply = await onUnlink();
    if (reply.ok) onClose();
    else if (reply.message !== "") setError(reply.message);
  };

  return (
    <Modal open onClose={onClose} title="업무폰" widthClass="max-w-md">
      <div className="flex flex-col gap-3">
        <p className="text-wedly-sub text-wedly-t2">{deviceLine(device, serverNowMs)}</p>
        {outdated && <p className="text-wedly-sub text-wedly-red-ink">옛 판 앱이라 오토콜을 시작할 수 없습니다. 업무폰에서 새 판({MIN_APP_VERSION_LABEL})을 내려받아 설치해 주세요.</p>}
        {error !== "" && <p role="alert" className="text-wedly-sub text-wedly-red-ink">{error}</p>}
        <div className={cn("flex flex-wrap items-center gap-2", outdated ? "justify-between" : "justify-end")}>
          {outdated && <a href="/api/autocall/app" download className={LINK_BUTTON}>오토콜 앱 내려받기</a>}
          <Button type="button" variant="ghost" size="sm" className="text-wedly-accent-ink" loading={unlinking} onClick={() => void unlink()}>연결 끊기</Button>
        </div>
      </div>
    </Modal>
  );
}

// ── 오늘 기록 창 ──

const TABLE_HEADS: { label: string; right: boolean }[] = [
  { label: "시각", right: false },
  { label: "업체", right: false },
  { label: "번호", right: false },
  { label: "결과", right: false },
  { label: "울림", right: true },
  { label: "통화", right: true },
];

export function TodayDialog({ state, onClose }: { state: AutocallScreenState; onClose: () => void }) {
  const rows = todayRows(state);
  const { totals } = state.today;
  // 0.9.14 기계 응답은 값이 있고 0 보다 클 때만 적는다 — 옛 서버(칸 없음)·기계 응답이 없는 날은 지금 문구 그대로.
  const machineText = typeof totals.machine === "number" && totals.machine > 0 ? ` · 기계 응답 ${totals.machine}` : "";
  // 칸은 줄바꿈 없이 한 줄로 두고, 마지막 줄 아래 선은 그리지 않는다
  const td = (last: boolean, extra?: string) => cn(TD_CELL, "whitespace-nowrap", extra, last && "border-b-0");

  return (
    <Modal open onClose={onClose} title="오늘 기록" widthClass="max-w-3xl">
      <div className="flex flex-col gap-3">
        <p className="text-wedly-sub text-wedly-t2 tabular-nums">
          {`오늘 건 통화 ${totals.calls} · 연결 ${totals.connected} · 부재 ${totals.noAnswer} · 걸린 시간 ${fmtDuration(totals.spentSec)}${machineText}`}
        </p>
        <div className="overflow-hidden rounded-wedly-btn border border-wedly-bd">
          <TableFrame>
            <table className="w-full border-collapse">
              <thead className="text-wedly-tablehead">
                <tr>
                  {TABLE_HEADS.map((head) => (
                    <th key={head.label} scope="col" className={cn(TH_CELL, "whitespace-nowrap", head.right ? "text-right" : "text-left")}>{head.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={TABLE_HEADS.length} className={cn(TD_CELL, "border-b-0 p-[18px] text-center text-wedly-muted")}>오늘 오토콜로 건 통화가 아직 없습니다.</td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const last = index === rows.length - 1;
                    return (
                      <tr key={row.id}>
                        <td className={td(last, "tabular-nums")}>{row.time}</td>
                        <td className={td(last)}>{row.companyName}</td>
                        <td className={td(last, "tabular-nums")}>{row.phoneMasked}</td>
                        <td className={td(last)}><Badge variant={row.variant}>{row.result}</Badge></td>
                        <td className={td(last, "text-right tabular-nums")}>{row.ring}</td>
                        <td className={td(last, "text-right tabular-nums")}>{row.talk}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </TableFrame>
        </div>
      </div>
    </Modal>
  );
}
