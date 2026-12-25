// 0.9.3 1차 DB 오토콜 화면의 Esc 순서가 실제로 보이는 맨 위 창과 어긋나지 않게 잠근다.
// 같은 z-50 창은 화면 코드(PrimaryAutocallScreen.tsx)에서 나중에 그려진 것이 위에 보인다. 그런데 pickEscapeLayer 순서가 이 그리기 순서와 다르면
// 첫 Esc 가 보이는 작은 창이 아니라 그 아래 통화 결과 창을 닫는다(0.9.2 리뷰 지적). 그림 순서를 바꾸거나 새 창을 더하면서 순서 표를 안 맞추면 여기서 실패한다.
// 0.9.4 한 바퀴 끝 창(roundDone)도 같은 표에 넣었다 — 이 창은 업무폰·오늘 통화·접근 권한·페어링 창보다 먼저 그려져 그 창들에 덮이므로 맨 위가 아니다(0.9.3 리뷰 지적).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickEscapeLayer, type EscapeLayer } from "./primary-autocall-view";

const screen = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
const resultModal = readFileSync(new URL("./PrimaryResultModal.tsx", import.meta.url), "utf8");
// 한 바퀴 끝 창(AutocallRoundDialog)은 공용 창(ui/Modal)이라 그 바깥 막이 z-50 이다
const sharedModal = readFileSync(new URL("../ui/Modal.tsx", import.meta.url), "utf8");
const drawer = readFileSync(new URL("./PrimaryDetailDrawer.tsx", import.meta.url), "utf8");

const NONE: Record<EscapeLayer, boolean> = {
  redial: false, roundDone: false, result: false, calling: false, directVisit: false, pairing: false, device: false, today: false, access: false, drawer: false,
};

/** 그리는 자리 표시 — 화면 코드에서 이 창을 그리는 조건식의 첫 글자 위치. 한 곳만 있어야 한다 */
const DRAW_MARKERS: Array<{ layers: EscapeLayer[]; marker: string }> = [
  { layers: ["result", "calling"], marker: "{windowTarget && (" },
  { layers: ["directVisit"], marker: "{directVisitRow && (" },
  { layers: ["roundDone"], marker: "{roundSnap && (" },
  { layers: ["redial"], marker: "{redialSnap && (" },
  { layers: ["pairing"], marker: "{pairingInfo && (" },
  { layers: ["device"], marker: "{deviceModalOpen && engine?.device && (" },
  { layers: ["today"], marker: "{todayModalOpen && (" },
  { layers: ["access"], marker: "{accessOpen &&" },
];

function drawPosition(marker: string): number {
  const first = screen.indexOf(marker);
  expect(first, `${marker} 를 화면 코드에서 찾지 못했습니다`).toBeGreaterThan(-1);
  expect(screen.indexOf(marker, first + 1), `${marker} 가 두 곳에 있습니다`).toBe(-1);
  return first;
}

describe("Esc 순서 = 화면에 그려진 순서(나중에 그린 것이 위)", () => {
  const drawn = DRAW_MARKERS.map((entry) => ({ ...entry, at: drawPosition(entry.marker) })).sort((a, b) => a.at - b.at);

  it("통화 창 → 방문접수 → 한 바퀴 끝 → 다시 걸기 확인 → 페어링 → 업무폰 → 오늘 통화 → 접근 권한 차례로 그려진다", () => {
    expect(drawn.map((entry) => entry.layers[0])).toEqual(["result", "directVisit", "roundDone", "redial", "pairing", "device", "today", "access"]);
  });

  it("위에 그려진 창이 Esc 에서도 먼저 뽑힌다 — 그려진 순서를 거꾸로 훑어 모든 짝을 확인", () => {
    const topToBottom = drawn.flatMap((entry) => entry.layers).reverse();
    // result·calling 은 같은 자리의 두 단계라 둘 중 하나만 열린다 — 어느 쪽이든 위에 그려진 창에 밀린다
    for (let i = 0; i < topToBottom.length; i += 1) {
      for (let j = i + 1; j < topToBottom.length; j += 1) {
        const upper = topToBottom[i];
        const lower = topToBottom[j];
        const sameSlot = (upper === "result" && lower === "calling") || (upper === "calling" && lower === "result");
        if (sameSlot) continue;
        expect(pickEscapeLayer({ ...NONE, [upper]: true, [lower]: true }), `${upper} 위 · ${lower} 아래`).toBe(upper);
      }
    }
  });

  it("모두 열려 있으면 맨 나중에 그린 접근 권한이 먼저 뽑히고, 상세 패널은 맨 아래", () => {
    const everything = Object.fromEntries(Object.keys(NONE).map((layer) => [layer, true])) as Record<EscapeLayer, boolean>;
    expect(pickEscapeLayer(everything)).toBe("access");
    for (const layer of Object.keys(NONE) as EscapeLayer[]) {
      if (layer === "drawer") continue;
      expect(pickEscapeLayer({ ...NONE, [layer]: true, drawer: true }), `${layer} 위 · drawer 아래`).toBe(layer);
    }
  });

  it("한 바퀴 끝 창은 통화 창·방문접수 위, 페어링·업무폰·오늘 통화·접근 권한 아래 — 그 네 창이 떠 있으면 한 바퀴 끝 창은 Esc 를 받지 않는다", () => {
    for (const above of ["pairing", "device", "today", "access"] as const) {
      expect(pickEscapeLayer({ ...NONE, roundDone: true, [above]: true }), `${above} 위 · roundDone 아래`).toBe(above);
    }
    for (const below of ["directVisit", "result", "calling", "drawer"] as const) {
      expect(pickEscapeLayer({ ...NONE, roundDone: true, [below]: true }), `roundDone 위 · ${below} 아래`).toBe("roundDone");
    }
  });

  it("NO.1090 다시 걸기 확인 창은 통화 창·한 바퀴 끝 창 위, 페어링·업무폰·오늘 통화·접근 권한 아래", () => {
    for (const above of ["pairing", "device", "today", "access"] as const) {
      expect(pickEscapeLayer({ ...NONE, redial: true, [above]: true }), `${above} 위 · redial 아래`).toBe(above);
    }
    for (const below of ["roundDone", "directVisit", "result", "calling", "drawer"] as const) {
      expect(pickEscapeLayer({ ...NONE, redial: true, [below]: true }), `redial 위 · ${below} 아래`).toBe("redial");
    }
  });

  it("같은 z-50 인 창들끼리만 그리기 순서로 가려진다 — 통화 창·작은 창은 z-50, 상세 패널은 z-40 이라 항상 아래", () => {
    expect(resultModal).toContain("fixed inset-0 z-50");
    expect(sharedModal).toContain("fixed inset-0 z-50");
    expect(drawer).toContain("fixed inset-0 z-40");
    for (const marker of ["{pairingInfo && (", "{deviceModalOpen && engine?.device && (", "{todayModalOpen && ("]) {
      const at = drawPosition(marker);
      expect(screen.slice(at, at + 200), `${marker} 의 바깥 막`).toContain("fixed inset-0 z-50");
    }
  });
});
