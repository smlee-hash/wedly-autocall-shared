"use client";

// NO.943 오토콜 통화 녹음 칸 — 「통화 녹음」 카드(ERP 1차 DB 관리 › 오토콜·일루아 1차 DB 오토콜)와 ERP 세일즈 진단 › 오토콜 통화 표가 같이 쓴다.
// 재생 가능이면 「재생」(그 자리에서 재생기가 열림)과 「내려받기」, 그 밖의 상태는 상태 글자만 보인다.
// 단추·링크·재생기를 눌러도 표 줄 누르기(onSelect)가 같이 일어나지 않게 막는다.
// 열린 재생기 상태는 이 부품 안에 있다 — 목록이 다시 읽혀도 부모가 key=통화 번호로 그리면 재생이 끊기지 않는다.
//
// 쓰는 법: <CallRecordingCell attemptId={row.attemptId} state={row.state} audioUrl={ENDPOINTS.audio} />
//   audioUrl 은 앱의 녹음 파일 주소를 만드는 함수다(ERP·일루아 주소 묶음 `ERP_/APP_CALL_RECORDING_ENDPOINTS.audio`).
import { useState, type MouseEvent } from "react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { CALL_RECORDING_STATE_LABEL, type CallRecordingState } from "../rules/recordings";

export interface CallRecordingCellProps {
  attemptId: string;
  state: CallRecordingState;
  /** 녹음 파일 주소 — `download` 가 참이면 내려받기(attachment), 아니면 그 자리 재생(inline·구간 이동). */
  audioUrl: (attemptId: string, download: boolean) => string;
}

const stop = (e: MouseEvent) => e.stopPropagation();

export function CallRecordingCell({ attemptId, state, audioUrl }: CallRecordingCellProps) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  if (state !== "ready") {
    const label = CALL_RECORDING_STATE_LABEL[state];
    if (state === "uploading") {
      return (
        <Badge variant="blue" className="motion-safe:animate-pulse">
          {label}
        </Badge>
      );
    }
    return <span className="whitespace-nowrap text-wedly-label text-wedly-muted">{label}</span>;
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            setFailed(false);
            setOpen((v) => !v);
          }}
        >
          {open ? "닫기" : "재생"}
        </Button>
        <a
          href={audioUrl(attemptId, true)}
          download
          onClick={stop}
          className={cn(
            "inline-flex h-7 items-center rounded-wedly-btn px-1.5 text-xs font-medium text-wedly-accent-ink underline-offset-2 hover:underline",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2",
          )}
        >
          내려받기
        </a>
      </div>
      {open &&
        (failed ? (
          <span role="alert" className="text-wedly-hint text-wedly-red-ink">
            재생하지 못했습니다
          </span>
        ) : (
          <audio
            controls
            autoPlay
            preload="none"
            src={audioUrl(attemptId, false)}
            aria-label="통화 녹음 재생기"
            data-call-recording=""
            onClick={stop}
            onPlay={(e) => {
              // 다른 줄의 녹음이 재생 중이면 멈춘다 — 두 녹음이 겹쳐 들리지 않게.
              const me = e.currentTarget;
              document.querySelectorAll<HTMLAudioElement>("audio[data-call-recording]").forEach((a) => {
                if (a !== me && !a.paused) a.pause();
              });
            }}
            onError={() => setFailed(true)}
            className="h-9 w-64 max-w-full"
          />
        ))}
    </div>
  );
}
