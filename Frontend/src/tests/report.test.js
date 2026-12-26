import { describe, expect, it } from "vitest";
import {
  countEntries,
  csvEscape,
  formatDuration,
  statusInfo,
} from "../utils/report";

describe("report helpers", () => {
  it("counts non-empty entries across Windows and Unix line endings", () => {
    expect(
      countEntries("https://a.test\r\n\nnot a url\n https://b.test "),
    ).toBe(3);
  });
  it("maps known statuses and gives unknown statuses a readable fallback", () => {
    expect(statusInfo("TIMEOUT")).toEqual(["Timed out", "warning"]);
    expect(statusInfo("FUTURE_STATUS")[0]).toBe("FUTURE STATUS");
  });
  it("formats null timing safely and escapes CSV quotes and formulas", () => {
    expect(formatDuration(null)).toBe("—");
    expect(csvEscape('A "quoted" value')).toBe('"A ""quoted"" value"');
    expect(csvEscape("  =1+1")).toBe('"\'  =1+1"');
  });
});
