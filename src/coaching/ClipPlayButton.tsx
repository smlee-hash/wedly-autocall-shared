"use client";

// NO.1014 오토콜 응대 코칭 — 원본 반론 대목 듣기 단추(시안 .play).
// 한 화면에서 동시에 하나만 재생한다(모듈 안 공유 참조). 다른 단추를 누르면 앞의 것을 멈추고,
// 끝나거나 실패하거나 화면에서 사라지면 처음 글자로 돌아간다. clipSec 이 null 이면 그리지 않는다.
import { useEffect, useRef, useState } from "react";
import { cn } from "../ui/cn";

interface ActiveAudio {
  audio: HTMLAudioElement;
  stop: () => void;
}

let activeAudio: ActiveAudio | null = null;

export interface ClipPlayButtonProps {
  /** 듣기 조각 주소(endpoints.clip(example.id)) */
  src: string;
  /** 조각 길이(초). null 이면 단추를 그리지 않는다 */
  clipSec: number | null;
  className?: string;
}

export default function ClipPlayButton({ src, clipSec, className }: ClipPlayButtonProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const hasClip = clipSec !== null;
  const clipKey = `${src}\0${hasClip ? "1" : "0"}`;
  const [prevKey, setPrevKey] = useState(clipKey);

  if (clipKey !== prevKey) {
    setPrevKey(clipKey);
    if (playing) setPlaying(false);
  }

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio && activeAudio?.audio === audio) {
        audio.pause();
        activeAudio = null;
      }
    };
  }, [src, hasClip]);

  if (clipSec === null) return null;

  function handleStop() {
    const audio = audioRef.current;
    if (audio && activeAudio?.audio === audio) activeAudio = null;
    setPlaying(false);
  }

  function handleClick() {
    const audio = audioRef.current;
    if (!audio) return;

    if (playing) {
      audio.pause();
      if (activeAudio?.audio === audio) activeAudio = null;
      setPlaying(false);
      return;
    }

    if (activeAudio && activeAudio.audio !== audio) {
      activeAudio.stop();
    }

    const stop = () => {
      audio.pause();
      if (activeAudio?.audio === audio) activeAudio = null;
      setPlaying(false);
    };

    activeAudio = { audio, stop };
    setPlaying(true);

    const playResult = audio.play();
    if (playResult && typeof playResult.catch === "function") {
      playResult.catch(() => {
        if (activeAudio?.stop !== stop) return;
        activeAudio = null;
        setPlaying(false);
      });
    }
  }

  return (
    <>
      <button
        type="button"
        aria-pressed={playing}
        onClick={handleClick}
        className={cn(
          "inline-flex h-[26px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent",
          playing
            ? "border-wedly-accent bg-wedly-accent text-white"
            : "border-wedly-bd bg-white text-wedly-accent-ink hover:bg-wedly-bg-gray",
          className,
        )}
      >
        {playing ? "❚❚ 재생 중" : `▶ ${clipSec}초 듣기`}
      </button>
      <audio ref={audioRef} preload="none" src={src} onEnded={handleStop} onError={handleStop} />
    </>
  );
}
