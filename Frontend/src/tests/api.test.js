import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("axios", () => ({ default: { create: vi.fn(() => http) } }));

import { linkCheckerService } from "../services/api";

describe("link checker API service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    http.get.mockResolvedValue({ data: { status: "UP" } });
    http.post.mockResolvedValue({ data: { results: [] } });
  });
  it("uses the health and JSON endpoints with expected payloads", async () => {
    await linkCheckerService.getHealth();
    await linkCheckerService.checkUrls(["https://example.com"], {
      signal: "abort-signal",
    });
    expect(http.get).toHaveBeenCalledWith("/api/v1/links/health", {});
    expect(http.post).toHaveBeenCalledWith(
      "/api/v1/links/check",
      { urls: ["https://example.com"] },
      { signal: "abort-signal" },
    );
  });
  it("sends pasted content as plain text and uploads the original file as field file", async () => {
    await linkCheckerService.checkText("bad-url\nhttps://example.com");
    expect(http.post.mock.calls[0][0]).toBe("/api/v1/links/check/text");
    expect(http.post.mock.calls[0][1]).toBe("bad-url\nhttps://example.com");
    expect(http.post.mock.calls[0][2].headers["Content-Type"]).toContain(
      "text/plain",
    );
    const file = new File(["https://example.com"], "links.txt", {
      type: "text/plain",
    });
    await linkCheckerService.checkFile(file);
    expect(http.post.mock.calls[1][0]).toBe("/api/v1/links/check/file");
    expect(http.post.mock.calls[1][1].get("file")).toBe(file);
  });
});
