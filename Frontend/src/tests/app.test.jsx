import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import App from "../App";
import { linkCheckerService } from "../services/api";

vi.mock("../services/api", () => ({
  linkCheckerService: {
    getHealth: vi.fn(),
    checkText: vi.fn(),
    checkFile: vi.fn(),
  },
}));

const makeReport = (overrides = {}) => ({
  generatedAt: "2026-12-26T10:05:50Z",
  totalDurationMs: 820,
  summary: {
    totalUrls: 3,
    uniqueValidUrls: 2,
    checkedUrls: 2,
    working: 1,
    redirected: 1,
    failed: 0,
    restricted: 0,
    invalid: 0,
    duplicates: 1,
    timedOut: 0,
    blocked: 0,
    statusCounts: { WORKING: 1, REDIRECTED: 1, DUPLICATE: 1 },
    ...overrides.summary,
  },
  results: [
    {
      index: 1,
      originalUrl: "https://example.com",
      normalizedUrl: "https://example.com/",
      finalUrl: "https://example.com/",
      status: "WORKING",
      statusCode: 200,
      message: "Accessible.",
      responseTimeMs: 42,
      redirectCount: 0,
      redirectHistory: [],
      duplicateOfIndex: null,
    },
    {
      index: 2,
      originalUrl: "https://example.org/start",
      normalizedUrl: "https://example.org/start",
      finalUrl: "https://example.org/final",
      status: "REDIRECTED",
      statusCode: 200,
      message: "Redirected successfully.",
      responseTimeMs: 82,
      redirectCount: 1,
      redirectHistory: [
        {
          fromUrl: "https://example.org/start",
          toUrl: "https://example.org/final",
          statusCode: 301,
        },
      ],
      duplicateOfIndex: null,
    },
    {
      index: 3,
      originalUrl: "https://example.com",
      normalizedUrl: "https://example.com/",
      finalUrl: null,
      status: "DUPLICATE",
      statusCode: null,
      message: "Already checked.",
      responseTimeMs: null,
      redirectCount: 0,
      redirectHistory: [],
      duplicateOfIndex: 1,
    },
  ],
  ...overrides,
});
const openChecker = () =>
  fireEvent.click(screen.getByRole("button", { name: "Link Checker" }));
const runSample = (data = makeReport()) => {
  linkCheckerService.checkText.mockResolvedValue(data);
  fireEvent.change(screen.getByLabelText("URL list one entry per line"), {
    target: { value: "https://example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Run Link Analysis/ }));
};

describe("YUKI Link Checker premium workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    linkCheckerService.getHealth.mockResolvedValue({
      status: "UP",
      application: "yuki-link-checker",
    });
  });

  it("shows the real health state, workspace navigation, and persists the selected theme", async () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Link Diagnostics" }),
    ).toBeInTheDocument();
    expect(
      (await screen.findAllByText("Backend online")).length,
    ).toBeGreaterThan(0);
    fireEvent.click(
      screen.getByRole("button", { name: "Switch to light theme" }),
    );
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem("yuki-theme")).toBe("light");
    openChecker();
    expect(
      screen.getByRole("heading", { name: "Configure analysis" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(
      screen.getByRole("heading", { name: "Link Diagnostics" }),
    ).toBeInTheDocument();
  });

  it("validates empty input, loads a sample, and renders report analytics", async () => {
    render(<App />);
    openChecker();
    fireEvent.click(screen.getByRole("button", { name: /Run Link Analysis/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter at least one URL",
    );
    fireEvent.click(screen.getByRole("button", { name: /Load sample/ }));
    expect(
      screen.getByLabelText("URL list one entry per line").value,
    ).toContain("ftp://example.com");
    runSample();
    expect(
      await screen.findByRole("heading", { name: "Analysis Report" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Accessible directly")).toBeInTheDocument();
    expect(screen.getByText("Batch accessibility")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Batch accessibility score 100 percent"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Status distribution across 3 submitted entries",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Median")).toBeInTheDocument();
    expect(
      screen.getByText("Duplicate", { selector: ".status-pill" }),
    ).toBeInTheDocument();
    expect(linkCheckerService.checkText).toHaveBeenCalledOnce();
  });

  it("filters results, opens an accessible redirect timeline drawer, and closes it with Escape", async () => {
    render(<App />);
    openChecker();
    runSample();
    await screen.findByRole("heading", { name: "Analysis Report" });
    const redirectedTab = screen.getByRole("tab", { name: /Redirected/ });
    fireEvent.click(redirectedTab);
    expect(screen.getByText("https://example.org/start")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Inspect entry 2/ }));
    const drawer = screen.getByRole("dialog", { name: "Diagnostic details" });
    expect(within(drawer).getByText("Redirect timeline")).toBeInTheDocument();
    expect(
      within(drawer).getAllByText("https://example.org/final").length,
    ).toBeGreaterThanOrEqual(2);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("searches and sorts results, filters an exact status, and paginates", async () => {
    render(<App />);
    openChecker();
    const largeReport = makeReport();
    largeReport.results = [
      ...largeReport.results,
      ...Array.from({ length: 9 }, (_, i) => ({
        ...largeReport.results[0],
        index: i + 4,
        originalUrl: `https://site-${i}.example`,
        normalizedUrl: `https://site-${i}.example/`,
        finalUrl: `https://site-${i}.example/`,
        responseTimeMs: 90 + i,
      })),
    ];
    largeReport.summary = {
      ...largeReport.summary,
      totalUrls: 12,
      uniqueValidUrls: 11,
      checkedUrls: 11,
      working: 10,
      statusCounts: { WORKING: 10, REDIRECTED: 1, DUPLICATE: 1 },
    };
    runSample(largeReport);
    await screen.findByRole("heading", { name: "Analysis Report" });
    const search = screen.getByLabelText("Search results");
    fireEvent.change(search, { target: { value: "example.org" } });
    expect(screen.getByText("1 shown")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "" } });
    const status = screen.getByLabelText("Filter by exact status");
    fireEvent.change(status, { target: { value: "DUPLICATE" } });
    expect(
      screen.getByText("Duplicate", { selector: ".status-pill" }),
    ).toBeInTheDocument();
    fireEvent.change(status, { target: { value: "ALL" } });
    fireEvent.click(screen.getByRole("button", { name: "Sort by response" }));
    expect(screen.getAllByText("example.org").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "5" } });
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("cancels an in-flight request and explains that backend work may continue", async () => {
    linkCheckerService.checkText.mockImplementation((_text, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject({ code: "ERR_CANCELED" }));
      }),
    );
    render(<App />);
    openChecker();
    fireEvent.change(screen.getByLabelText("URL list one entry per line"), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run Link Analysis/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Cancel/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "backend may still finish processing",
    );
    expect(
      screen.getByRole("button", { name: /Run Link Analysis/ }),
    ).toBeEnabled();
  });

  it("uses the keyboard shortcut to submit a batch and handles a zero-score denominator", async () => {
    render(<App />);
    openChecker();
    fireEvent.change(screen.getByLabelText("URL list one entry per line"), {
      target: { value: "bad-url" },
    });
    linkCheckerService.checkText.mockResolvedValue(
      makeReport({
        summary: {
          totalUrls: 1,
          uniqueValidUrls: 0,
          checkedUrls: 0,
          working: 0,
          redirected: 0,
          failed: 0,
          restricted: 0,
          invalid: 1,
          duplicates: 0,
          timedOut: 0,
          blocked: 0,
          statusCounts: { INVALID_URL: 1 },
        },
        results: [
          {
            index: 1,
            originalUrl: "bad-url",
            normalizedUrl: null,
            finalUrl: null,
            status: "INVALID_URL",
            statusCode: null,
            message: "Invalid URL.",
            responseTimeMs: null,
            redirectCount: 0,
            redirectHistory: [],
            duplicateOfIndex: null,
          },
        ],
      }),
    );
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });
    expect((await screen.findAllByText("N/A")).length).toBeGreaterThan(0);
    expect(
      screen.getByLabelText("Batch accessibility score not available"),
    ).toBeInTheDocument();
  });

  it("rejects unsupported and empty files and submits a valid file only on explicit action", async () => {
    render(<App />);
    openChecker();
    fireEvent.click(screen.getByRole("tab", { name: "Upload file" }));
    const input = document.querySelector("input[type=file]");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "links.csv", { type: "text/csv" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose a .txt file",
    );
    fireEvent.change(input, {
      target: { files: [new File([], "empty.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("file is empty");
    const file = new File(["https://example.com"], "links.txt", {
      type: "text/plain",
    });
    fireEvent.change(input, { target: { files: [file] } });
    expect(linkCheckerService.checkFile).not.toHaveBeenCalled();
    linkCheckerService.checkFile.mockResolvedValue(makeReport());
    fireEvent.click(screen.getByRole("button", { name: /Run Link Analysis/ }));
    await screen.findByRole("heading", { name: "Analysis Report" });
    expect(linkCheckerService.checkFile).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("opens API reference and copies the actual health endpoint", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "API Reference" }));
    expect(
      screen.getByRole("heading", { name: "API Reference" }),
    ).toBeInTheDocument();
    expect(screen.getByText("http://localhost:8080")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Copy /api/v1/links/health" }),
    );
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("/api/v1/links/health"),
    );
  });

  it("keeps failed health checks visible as offline or unavailable", async () => {
    linkCheckerService.getHealth.mockRejectedValueOnce({
      response: { status: 503 },
    });
    render(<App />);
    expect(
      (await screen.findAllByText("Backend offline")).length,
    ).toBeGreaterThan(0);
  });
});
