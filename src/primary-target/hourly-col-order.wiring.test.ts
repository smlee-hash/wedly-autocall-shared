// 「영업자별 시간당 통화」 칸 순서(2026-12-16) — 앱 주소 묶음·화면 연결·내보내기를 소스 계약으로 잠근다.
// 화면 전체를 띄우지 않는다. 끌어 놓기 동작은 PrimaryCallStatsPanel.col-order.test.tsx 가 실제로 띄워 본다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_PRIMARY_TARGET_ENDPOINTS } from "./endpoints";
import * as entry from "./index";
import * as hourly from "./hourly-by-staff-view";

const screen = readFileSync(new URL("./PrimaryAutocallScreen.tsx", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

describe("칸 순서 연결", () => {
  it("앱(일루아) 주소 묶음에 칸 순서 주소가 있다", () => {
    expect(APP_PRIMARY_TARGET_ENDPOINTS.statsColOrder).toBe("/api/primary-autocall/stats/col-order");
  });

  it("공용 화면은 콜 통계 패널에 칸 순서 주소를 넘긴다", () => {
    const start = screen.indexOf("<PrimaryCallStatsPanel");
    expect(start).toBeGreaterThan(-1);
    const block = screen.slice(start, screen.indexOf("/>", start) + 2);
    expect(block).toContain("statsUrl={endpoints.stats}");
    expect(block).toContain("colOrderUrl={endpoints.statsColOrder}");
  });

  it("앱이 쓰는 이름을 입구(index)에서 내보낸다", () => {
    for (const name of [
      "useHourlyColOrder",
      "DEFAULT_HOURLY_COL_ORDER",
      "HOURLY_COL_ORDER_HINT",
      "HOURLY_COL_ORDER_SAVED_MESSAGE",
      "HOURLY_COL_ORDER_CONFLICT_MESSAGE",
      "hourlyCellsInOrder",
      "hourlyColumnEmphasis",
      "moveHourlyColumn",
      "sanitizeHourlyColOrder",
      "readHourlyColOrderPutBody",
    ]) {
      expect(entry, name).toHaveProperty(name);
    }
  });

  it("서버용 순수 경로(primary-target/hourly)는 React 연결 장치를 싣지 않는다", () => {
    expect(hourly).not.toHaveProperty("useHourlyColOrder");
    expect(hourly).toHaveProperty("readHourlyColOrderPutBody");
    expect(hourly).toHaveProperty("sanitizeHourlyColOrder");
  });

  it("판 번호를 올렸다(0.9.19 다음)", () => {
    const [major, minor, patch] = pkg.version.split(".").map(Number);
    expect(major * 10000 + minor * 100 + patch).toBeGreaterThan(919);
  });
});
