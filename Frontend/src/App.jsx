import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Clock3,
  Command,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Gauge,
  Globe2,
  HardDriveUpload,
  Link2,
  ListChecks,
  LoaderCircle,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Timer,
  Upload,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import packageConfig from "../package.json";
import { linkCheckerService } from "./services/api";
import {
  countEntries,
  downloadReport,
  formatDate,
  formatDuration,
  statusInfo,
} from "./utils/report";

const SAMPLE =
  "https://example.com\nhttps://www.google.com\nhttps://github.com\nhttps://httpbin.org/status/404\nhttps://httpbin.org/redirect/1\ninvalid-url\nftp://example.com\nhttps://example.com";
const LIMITS = {
  urls: 50,
  urlLength: 2048,
  bytes: 262144,
  fileLabel: "256 KB",
};
const FILTERS = [
  "ALL",
  "WORKING",
  "FAILED",
  "REDIRECTED",
  "RESTRICTED",
  "INVALID",
  "DUPLICATE",
  "BLOCKED",
  "TIMEOUT",
];
const FILTER_LABELS = {
  ALL: "All",
  WORKING: "Working",
  FAILED: "Failed",
  REDIRECTED: "Redirected",
  RESTRICTED: "Restricted",
  INVALID: "Invalid",
  DUPLICATE: "Duplicate",
  BLOCKED: "Blocked",
  TIMEOUT: "Timed out",
};
const GROUPS = {
  FAILED: [
    "BROKEN",
    "CLIENT_ERROR",
    "SERVER_ERROR",
    "DNS_ERROR",
    "CONNECTION_ERROR",
    "SSL_ERROR",
    "REDIRECT_LOOP",
    "REDIRECT_LIMIT_EXCEEDED",
    "REDIRECT_ERROR",
    "UNKNOWN_ERROR",
  ],
  RESTRICTED: ["AUTH_REQUIRED", "ACCESS_DENIED", "RATE_LIMITED"],
  INVALID: ["INVALID_URL", "UNSUPPORTED_PROTOCOL"],
};
const NAV = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "checker", label: "Link Checker", icon: Link2 },
  {
    id: "report",
    label: "Analysis Report",
    icon: ListChecks,
    needsReport: true,
  },
  { id: "api", label: "API Reference", icon: BookOpen },
];
const STATUS_HELP = {
  AUTH_REQUIRED: "Authentication is required to access this resource.",
  ACCESS_DENIED: "The server refused access to this resource.",
  DNS_ERROR: "The hostname could not be resolved.",
  BLOCKED_URL:
    "The destination was rejected by the backend public-network safety policy.",
  TIMEOUT: "The request exceeded the backend time limit.",
  BROKEN: "The requested resource was not found or is no longer available.",
};
const errorMessage = (error) =>
  error.response?.data?.message ||
  error.response?.data?.error ||
  (error.code === "ERR_CANCELED"
    ? "Analysis cancelled. The backend may still finish processing this request."
    : error.response
      ? `Request failed with HTTP ${error.response.status}.`
      : "Could not reach the backend. Check that it is running and try again.");
const backendEndpoint =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  import.meta.env.VITE_API_PROXY_TARGET?.trim() ||
  "http://localhost:8080";
const hostOf = (value) => {
  try {
    return new URL(value).host;
  } catch {
    return value || "—";
  }
};
const categoryFor = (status) =>
  status === "WORKING"
    ? "WORKING"
    : status === "REDIRECTED"
      ? "REDIRECTED"
      : status === "DUPLICATE"
        ? "DUPLICATE"
        : status === "BLOCKED_URL"
          ? "BLOCKED"
          : status === "TIMEOUT"
            ? "TIMEOUT"
            : GROUPS.RESTRICTED.includes(status)
              ? "RESTRICTED"
              : GROUPS.INVALID.includes(status)
                ? "INVALID"
                : "FAILED";
const compactNumber = (value) => new Intl.NumberFormat().format(value ?? 0);

function App() {
  const [page, setPage] = useState("overview");
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("yuki-theme") || "dark";
    } catch {
      return "dark";
    }
  });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [health, setHealth] = useState("checking");
  const [mode, setMode] = useState("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [inputError, setInputError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sort, setSort] = useState({ key: "index", direction: "asc" });
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [controller, setController] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState("");
  const fileInput = useRef(null);
  const drawerRef = useRef(null);
  const previousFocus = useRef(null);
  const startTime = useRef(0);
  const entryCount = countEntries(text);

  const checkHealth = async () => {
    setHealth("checking");
    try {
      const result = await linkCheckerService.getHealth();
      setHealth(result?.status === "UP" ? "online" : "offline");
    } catch (e) {
      setHealth(e.response ? "offline" : "unavailable");
    }
  };
  useEffect(() => {
    checkHealth();
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#090d14" : "#f5f7fb");
    try {
      localStorage.setItem("yuki-theme", theme);
    } catch {
      /* Theme remains available for this session. */
    }
  }, [theme]);
  useEffect(() => {
    if (!busy) return undefined;
    const timer = window.setInterval(
      () => setElapsed(Date.now() - startTime.current),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (!selected) return undefined;
    previousFocus.current = document.activeElement;
    requestAnimationFrame(() => drawerRef.current?.focus());
    const onKey = (event) => {
      if (event.key === "Escape") {
        setSelected(null);
        return;
      }
      if (event.key === "Tab") {
        const controls = drawerRef.current?.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
        );
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previousFocus.current?.focus?.();
    };
  }, [selected]);
  useEffect(() => {
    const onKey = (event) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Enter" &&
        page === "checker"
      ) {
        event.preventDefault();
        runCheck();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const sayCopied = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setError(
        "Clipboard access is unavailable. Select and copy the value manually.",
      );
    }
  };
  const selectFile = (candidate) => {
    setInputError("");
    if (!candidate) return;
    if (!candidate.name.toLowerCase().endsWith(".txt")) {
      setFile(null);
      setInputError("Choose a .txt file.");
      return;
    }
    if (!candidate.size) {
      setFile(null);
      setInputError("The selected file is empty.");
      return;
    }
    if (candidate.size > LIMITS.bytes) {
      setFile(null);
      setInputError("The file exceeds the 256 KB limit.");
      return;
    }
    setFile(candidate);
  };
  async function runCheck() {
    if (busy) return;
    setError("");
    setInputError("");
    if (mode === "paste" && !entryCount) {
      setInputError("Enter at least one URL to check.");
      return;
    }
    if (mode === "paste" && entryCount > LIMITS.urls) {
      setInputError(
        `The backend accepts up to ${LIMITS.urls} non-empty entries per request.`,
      );
      return;
    }
    if (
      mode === "paste" &&
      new TextEncoder().encode(text).byteLength > LIMITS.bytes
    ) {
      setInputError("The text input exceeds the backend 256 KB limit.");
      return;
    }
    if (mode === "file" && !file) {
      setInputError("Choose a .txt file before checking.");
      return;
    }
    startTime.current = Date.now();
    setElapsed(0);
    setBusy(true);
    const abort = new AbortController();
    setController(abort);
    try {
      const data =
        mode === "file"
          ? await linkCheckerService.checkFile(file, { signal: abort.signal })
          : await linkCheckerService.checkText(text, { signal: abort.signal });
      setReport(data);
      setPage("report");
      setPageNumber(1);
      setSelected(null);
      setCategory("ALL");
      setStatusFilter("ALL");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setController(null);
    }
  }
  const cancel = () => controller?.abort();
  const reset = () => {
    setReport(null);
    setText("");
    setFile(null);
    setError("");
    setInputError("");
    setQuery("");
    setCategory("ALL");
    setStatusFilter("ALL");
    setSelected(null);
    setPage("checker");
    setPageNumber(1);
  };
  const go = (next) => {
    if (next === "report" && !report) return;
    setPage(next);
    setMobileNav(false);
  };

  const summary = report?.summary || {};
  const results = report?.results || [];
  const counts = summary.statusCounts || {};
  const stats = useMemo(() => {
    const timings = results
      .filter((r) => Number.isFinite(r.responseTimeMs))
      .map((r) => r.responseTimeMs)
      .sort((a, b) => a - b);
    const mid = Math.floor(timings.length / 2);
    return {
      average: timings.length
        ? timings.reduce((sum, value) => sum + value, 0) / timings.length
        : null,
      fastest: timings.length ? timings[0] : null,
      slowest: timings.length ? timings.at(-1) : null,
      median: timings.length
        ? timings.length % 2
          ? timings[mid]
          : (timings[mid - 1] + timings[mid]) / 2
        : null,
      timings,
    };
  }, [results]);
  const score =
    summary.uniqueValidUrls > 0
      ? Math.round(
          (((summary.working || 0) + (summary.redirected || 0)) /
            summary.uniqueValidUrls) *
            100,
        )
      : null;
  const rows = useMemo(
    () =>
      results
        .filter((r) => {
          const textMatch =
            `${r.originalUrl || ""} ${r.normalizedUrl || ""} ${r.finalUrl || ""} ${r.status || ""} ${r.message || ""}`
              .toLowerCase()
              .includes(query.toLowerCase());
          return (
            textMatch &&
            (category === "ALL" || categoryFor(r.status) === category) &&
            (statusFilter === "ALL" || r.status === statusFilter)
          );
        })
        .sort((a, b) => {
          const x = a[sort.key] ?? "";
          const y = b[sort.key] ?? "";
          const cmp =
            typeof x === "number" && typeof y === "number"
              ? x - y
              : String(x).localeCompare(String(y));
          return sort.direction === "asc" ? cmp : -cmp;
        }),
    [results, query, category, statusFilter, sort],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visibleRows = rows.slice(
    (pageNumber - 1) * pageSize,
    pageNumber * pageSize,
  );
  const changeCategory = (value) => {
    setCategory(value);
    setStatusFilter("ALL");
    setPageNumber(1);
  };
  const toggleSort = (key) => {
    setSort((old) => ({
      key,
      direction: old.key === key && old.direction === "asc" ? "desc" : "asc",
    }));
    setPageNumber(1);
  };
  const categoryCount = (value) =>
    value === "ALL"
      ? results.length
      : results.filter((r) => categoryFor(r.status) === value).length;
  const pageTitle = NAV.find((item) => item.id === page)?.label || "Overview";
  const healthLabel =
    health === "checking"
      ? "Connecting"
      : health === "online"
        ? "Backend online"
        : health === "offline"
          ? "Backend offline"
          : "Connection unavailable";

  return (
    <div
      className={`app-shell ${mobileNav ? "nav-open" : ""}`}
      data-theme={theme}
    >
      {mobileNav && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        className={`sidebar ${collapsed ? "is-collapsed" : ""}`}
        aria-label="Application navigation"
      >
        <div className="sidebar-brand">
          <div className="product-mark">
            <Link2 size={21} />
          </div>
          {!collapsed && (
            <div className="product-name">
              <strong>YUKI Link Checker</strong>
              <small>URL Diagnostics</small>
            </div>
          )}
          <button
            className="sidebar-collapse"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav">
          {NAV.map(({ id, label, icon: Icon, needsReport }) => (
            <button
              key={id}
              className={`nav-item ${page === id ? "selected" : ""}`}
              onClick={() => go(id)}
              disabled={needsReport && !report}
              title={collapsed ? label : undefined}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon size={17} />
              {!collapsed && <span>{label}</span>}
              {id === "report" && !collapsed && report && (
                <i className="nav-count">{results.length}</i>
              )}
            </button>
          ))}
        </nav>
        {!collapsed && (
          <div className="sidebar-bottom">
            <div className={`backend-card health-${health}`}>
              <span className="status-orb" />
              <div>
                <strong>{healthLabel}</strong>
                <small>
                  {health === "online"
                    ? `API endpoint · ${hostOf(backendEndpoint)}`
                    : health === "checking"
                      ? "Checking health endpoint"
                      : `Backend · ${hostOf(backendEndpoint)}`}
                </small>
              </div>
              <button
                title="Retry connection"
                aria-label="Retry backend connection"
                onClick={checkHealth}
              >
                <RefreshCw size={14} />
              </button>
            </div>
            <div className="sidebar-version">
              <span>APPLICATION</span>
              <code>v{packageConfig.version}</code>
            </div>
            <div className="sidebar-version">
              <span>ENGINE</span>
              <code>HTTP · REST</code>
            </div>
          </div>
        )}
      </aside>

      <div className="workspace">
        <header className="topbar">
          <button
            className="mobile-menu icon-button"
            aria-label="Open navigation"
            onClick={() => setMobileNav(true)}
          >
            <Menu size={18} />
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <b>/</b>
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`top-health health-${health}`}>
              <i />
              {healthLabel}
            </span>
            <button
              className="icon-button header-retry"
              title="Retry connection"
              aria-label="Retry backend connection"
              onClick={checkHealth}
            >
              <RefreshCw size={15} />
            </button>
            <button
              className="icon-button theme-button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            {report && (
              <button className="top-new" onClick={reset}>
                <Plus size={15} /> New Check
              </button>
            )}
          </div>
        </header>

        <main className="main-content">
          {error && (
            <div className="global-alert" role="alert">
              <AlertCircle size={17} />
              <span>{error}</span>
              <button
                className="icon-button"
                aria-label="Dismiss message"
                onClick={() => setError("")}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {page === "overview" && (
            <Overview
              report={report}
              stats={stats}
              score={score}
              health={health}
              onStart={() => go("checker")}
              onReport={() => go("report")}
              onAnalyze={runCheck}
            />
          )}
          {page === "checker" && (
            <Checker
              mode={mode}
              setMode={setMode}
              text={text}
              setText={setText}
              file={file}
              setFile={setFile}
              entryCount={entryCount}
              inputError={inputError}
              setInputError={setInputError}
              dragging={dragging}
              setDragging={setDragging}
              fileInput={fileInput}
              selectFile={selectFile}
              busy={busy}
              elapsed={elapsed}
              onRun={runCheck}
              onCancel={cancel}
              onSample={() => {
                setText(SAMPLE);
                setFile(null);
                setInputError("");
              }}
              onPaste={async () => {
                try {
                  const pasted = await navigator.clipboard.readText();
                  setText(
                    (old) =>
                      `${old}${old && !old.endsWith("\n") ? "\n" : ""}${pasted}`,
                  );
                  setInputError("");
                } catch {
                  setInputError(
                    "Clipboard access was denied. Paste directly into the editor instead.",
                  );
                }
              }}
              onReport={() => report && go("report")}
              health={health}
            />
          )}
          {page === "report" && report && (
            <ReportView
              report={report}
              rows={rows}
              visibleRows={visibleRows}
              stats={stats}
              score={score}
              category={category}
              changeCategory={changeCategory}
              categoryCount={categoryCount}
              statusFilter={statusFilter}
              setStatusFilter={(v) => {
                setStatusFilter(v);
                setPageNumber(1);
              }}
              counts={counts}
              query={query}
              setQuery={(v) => {
                setQuery(v);
                setPageNumber(1);
              }}
              sort={sort}
              toggleSort={toggleSort}
              pageNumber={pageNumber}
              pageCount={pageCount}
              setPageNumber={setPageNumber}
              pageSize={pageSize}
              setPageSize={(v) => {
                setPageSize(Number(v));
                setPageNumber(1);
              }}
              onSelect={setSelected}
              copied={copied}
              onCopy={sayCopied}
              onExport={(type) => downloadReport(report, type)}
              menu={menu}
              setMenu={setMenu}
            />
          )}
          {page === "api" && (
            <ApiReference copied={copied} onCopy={sayCopied} />
          )}
        </main>
        <footer className="app-footer">
          <span>
            <span className="footer-led" />
            YUKI Link Checker <i /> Technical case study
          </span>
          <span>
            React · Vite · Spring Boot API <b>v{packageConfig.version}</b>
          </span>
        </footer>
      </div>
      {selected && (
        <DetailDrawer
          result={selected}
          onClose={() => setSelected(null)}
          drawerRef={drawerRef}
          copied={copied}
          onCopy={sayCopied}
        />
      )}
    </div>
  );
}

function Overview({ report, stats, score, health, onStart, onReport }) {
  const s = report?.summary;
  return (
    <div className="page-stack" id="overview-top">
      <div className="page-heading">
        <div>
          <div className="overline">
            <Activity size={14} /> DIAGNOSTICS WORKSPACE
          </div>
          <h1>Link Diagnostics</h1>
          <p>
            Analyze URL availability, inspect HTTP responses, trace redirects,
            and identify link health issues.
          </p>
        </div>
        {report && (
          <button className="button primary-button" onClick={onReport}>
            <BarChart3 size={16} /> Open latest report
          </button>
        )}
      </div>
      <div className="capability-strip">
        <Capability
          icon={Globe2}
          title="HTTP & HTTPS"
          detail="Protocol checks"
        />
        <Capability
          icon={ListChecks}
          title="Batch analysis"
          detail="Up to 50 entries"
        />
        <Capability
          icon={Activity}
          title="Redirect trace"
          detail="Per-hop history"
        />
        <Capability
          icon={FileJson}
          title="Structured export"
          detail="CSV and JSON"
        />
        <div className={`capability-connection health-${health}`}>
          <span className="status-orb" />
          <span>
            {health === "online"
              ? "API connected"
              : health === "checking"
                ? "Connecting"
                : "API unavailable"}
          </span>
        </div>
      </div>
      {!report ? (
        <div className="overview-empty">
          <div className="empty-visual">
            <div className="empty-ring ring-one" />
            <div className="empty-ring ring-two" />
            <span>
              <Link2 size={27} />
            </span>
            <i className="empty-spark spark-a" />
            <i className="empty-spark spark-b" />
            <i className="empty-spark spark-c" />
          </div>
          <div className="empty-kicker">
            <span /> READY FOR ANALYSIS
          </div>
          <h2>Your diagnostics workspace is ready</h2>
          <p>
            Run a batch check to reveal availability metrics, response-time
            data, status distribution, and individual URL diagnostics.
          </p>
          <button className="button primary-button" onClick={onStart}>
            <Play size={15} fill="currentColor" /> Start a link analysis
          </button>
          <div className="shortcut-hint">
            <kbd>Ctrl</kbd>
            <span>+</span>
            <kbd>Enter</kbd> to run analysis from the editor
          </div>
        </div>
      ) : (
        <>
          <section className="dashboard-metrics">
            <Metric
              label="Total URLs"
              value={s.totalUrls}
              icon={Link2}
              detail="Submitted entries"
              tone="indigo"
            />
            <Metric
              label="Working"
              value={s.working}
              icon={CheckCircle2}
              detail="Accessible directly"
              tone="green"
            />
            <Metric
              label="Failed"
              value={s.failed}
              icon={XCircle}
              detail="HTTP or network error"
              tone="red"
            />
            <Metric
              label="Redirected"
              value={s.redirected}
              icon={ExternalLink}
              detail="Ended at accessible page"
              tone="blue"
            />
          </section>
          <div className="overview-panels">
            <HealthScore score={score} summary={s} />
            <StatusChart summary={s} />
            <ResponseStats stats={stats} bars={report.results} />
          </div>
        </>
      )}
    </div>
  );
}

function Capability({ icon: Icon, title, detail }) {
  return (
    <div className="capability">
      <span className="cap-icon">
        <Icon size={15} />
      </span>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
    </div>
  );
}
function Metric({
  label,
  value,
  icon: Icon,
  detail,
  tone,
  active = false,
  onClick,
}) {
  const Tag = onClick ? "button" : "article";
  return (
    <Tag
      className={`metric-card metric-${tone} ${active ? "metric-active" : ""}`}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
    >
      <div className="metric-top">
        <span>{label}</span>
        <i>
          <Icon size={16} />
        </i>
      </div>
      <strong className="metric-value">{compactNumber(value)}</strong>
      <small>{detail}</small>
    </Tag>
  );
}

function HealthScore({ score, summary }) {
  const accessible = (summary.working || 0) + (summary.redirected || 0);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  return (
    <section className="analysis-card health-score-card">
      <CardHead
        icon={Gauge}
        title="Batch accessibility score"
        tag="CURRENT RUN"
      />
      <div className="score-body">
        <div
          className="score-gauge"
          role="img"
          aria-label={
            score == null
              ? "Batch accessibility score not available"
              : `Batch accessibility score ${score} percent`
          }
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="score-track" cx="60" cy="60" r={radius} />
            {score != null && (
              <circle
                className="score-progress"
                cx="60"
                cy="60"
                r={radius}
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - score / 100)}
              />
            )}
          </svg>
          <div>
            <strong>{score == null ? "N/A" : `${score}%`}</strong>
            <small>accessible</small>
          </div>
        </div>
        <div className="score-copy">
          <div className="score-ratio">
            <strong>{compactNumber(accessible)}</strong>
            <span>of</span>
            <strong>{compactNumber(summary.uniqueValidUrls)}</strong>
            <span>unique valid URLs</span>
          </div>
          <p>
            Accessible URLs ÷ unique valid URLs. This batch score reflects this
            execution only, not historical uptime.
          </p>
          <div className="score-note">
            <ShieldAlert size={14} /> Restricted, blocked, DNS-failed, and other
            inaccessible destinations reduce the score.
          </div>
        </div>
      </div>
    </section>
  );
}
function CardHead({ icon: Icon, title, tag }) {
  return (
    <div className="card-head">
      <div>
        <span className="card-icon">
          <Icon size={15} />
        </span>
        <h2>{title}</h2>
      </div>
      {tag && <span className="card-tag">{tag}</span>}
    </div>
  );
}
function StatusChart({ summary }) {
  const counts = summary.statusCounts || {};
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = summary.totalUrls || 0;
  let offset = 0;
  const colors = {
    success: "var(--success)",
    info: "var(--info)",
    danger: "var(--error)",
    warning: "var(--warning)",
    neutral: "var(--chart-neutral)",
  };
  const arcs = entries.map(([status, count]) => {
    const pct = total ? (count / total) * 100 : 0;
    const arc = {
      status,
      count,
      pct,
      offset,
      color: colors[statusInfo(status)[1]],
    };
    offset += pct;
    return arc;
  });
  return (
    <section className="analysis-card status-card">
      <CardHead
        icon={Activity}
        title="Status distribution"
        tag={`${entries.length} CLASSIFICATIONS`}
      />
      {!entries.length ? (
        <ChartEmpty label="No status data in this report." />
      ) : (
        <div className="status-chart-layout">
          <div className="donut-wrap">
            <svg
              viewBox="0 0 120 120"
              role="img"
              aria-label={`Status distribution across ${total} submitted entries`}
            >
              <circle className="donut-track" cx="60" cy="60" r="46" />
              {arcs.map((arc) => (
                <circle
                  key={arc.status}
                  className="donut-arc"
                  cx="60"
                  cy="60"
                  r="46"
                  pathLength="100"
                  stroke={arc.color}
                  strokeDasharray={`${arc.pct} ${100 - arc.pct}`}
                  strokeDashoffset={-arc.offset}
                  transform="rotate(-90 60 60)"
                />
              ))}
            </svg>
            <div>
              <strong>{compactNumber(total)}</strong>
              <small>entries</small>
            </div>
          </div>
          <div className="status-legend">
            {arcs.map((arc) => (
              <div key={arc.status}>
                <span className="legend-name">
                  <i style={{ "--legend-color": arc.color }} />
                  {statusInfo(arc.status)[0]}
                </span>
                <strong>{compactNumber(arc.count)}</strong>
                <small>{arc.pct.toFixed(1)}%</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
function ResponseStats({ stats, bars }) {
  const valid = bars.filter((r) => Number.isFinite(r.responseTimeMs));
  const max = Math.max(...valid.map((r) => r.responseTimeMs), 1);
  const slow = valid
    .toSorted((a, b) => b.responseTimeMs - a.responseTimeMs)
    .slice(0, 6);
  return (
    <section className="analysis-card response-card">
      <CardHead icon={Timer} title="Response time" tag="CURRENT EXECUTION" />
      <div className="response-metrics">
        <MiniStat label="Average" value={formatDuration(stats.average)} />
        <MiniStat label="Median" value={formatDuration(stats.median)} />
        <MiniStat label="Fastest" value={formatDuration(stats.fastest)} />
        <MiniStat label="Slowest" value={formatDuration(stats.slowest)} />
      </div>
      {!slow.length ? (
        <ChartEmpty label="No HTTP response timings were returned." />
      ) : (
        <div className="response-bars">
          <div className="bars-title">
            Slowest measured responses <span>BACKEND TIMING</span>
          </div>
          {slow.map((r) => (
            <div className="bar-row" key={r.index}>
              <span title={r.originalUrl}>{hostOf(r.originalUrl)}</span>
              <div>
                <i
                  style={{
                    width: `${Math.max(3, (r.responseTimeMs / max) * 100)}%`,
                  }}
                />
              </div>
              <strong>{formatDuration(r.responseTimeMs)}</strong>
            </div>
          ))}
        </div>
      )}
      <p className="chart-caption">
        Measurements are from the backend execution environment, not browser
        page-load performance.
      </p>
    </section>
  );
}
function MiniStat({ label, value }) {
  return (
    <div className="mini-stat">
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
function ChartEmpty({ label }) {
  return (
    <div className="chart-empty">
      <BarChart3 size={18} />
      <span>{label}</span>
    </div>
  );
}

function Checker({
  mode,
  setMode,
  text,
  setText,
  file,
  setFile,
  entryCount,
  inputError,
  setInputError,
  dragging,
  setDragging,
  fileInput,
  selectFile,
  busy,
  elapsed,
  onRun,
  onCancel,
  onSample,
  onPaste,
  onReport,
  health,
}) {
  const lineNumbers = useRef(null);
  const lines = Math.max(1, text.split("\n").length);
  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="overline">
            <Zap size={14} /> URL INGESTION
          </div>
          <h1>Link Checker</h1>
          <p>
            Submit a URL batch and inspect the actual HTTP, network, and
            redirect outcomes.
          </p>
        </div>
        {onReport && (
          <button className="button secondary-button" onClick={onReport}>
            <BarChart3 size={15} /> Latest report
          </button>
        )}
      </div>
      <div className="checker-layout">
        <section className="editor-panel">
          <div className="editor-heading">
            <div>
              <span className="editor-kicker">INPUT SOURCE</span>
              <h2>Configure analysis</h2>
            </div>
            <span className={`connection-chip health-${health}`}>
              <i />
              {health === "online"
                ? "API ready"
                : health === "checking"
                  ? "Connecting"
                  : "API unavailable"}
            </span>
          </div>
          <div
            className="segmented"
            role="tablist"
            aria-label="URL input method"
          >
            <button
              role="tab"
              aria-selected={mode === "paste"}
              className={mode === "paste" ? "active" : ""}
              onClick={() => {
                setMode("paste");
                setInputError("");
              }}
            >
              <FileText size={15} /> Paste URLs
            </button>
            <button
              role="tab"
              aria-selected={mode === "file"}
              className={mode === "file" ? "active" : ""}
              onClick={() => {
                setMode("file");
                setInputError("");
              }}
            >
              <HardDriveUpload size={15} /> Upload file
            </button>
          </div>
          {mode === "paste" ? (
            <div className="editor-wrap">
              <label className="editor-label" htmlFor="url-list">
                URL list <span>one entry per line</span>
              </label>
              <div className="code-editor">
                <div
                  className="line-numbers"
                  aria-hidden="true"
                  ref={lineNumbers}
                >
                  {Array.from({ length: lines }, (_, i) => (
                    <span key={i}>{i + 1}</span>
                  ))}
                </div>
                <textarea
                  id="url-list"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setInputError("");
                  }}
                  placeholder={
                    "https://example.com\nhttps://github.com\nhttps://httpbin.org/status/404"
                  }
                  spellCheck="false"
                  disabled={busy}
                  aria-describedby="editor-help"
                  onScroll={(event) => {
                    if (lineNumbers.current) {
                      lineNumbers.current.scrollTop =
                        event.currentTarget.scrollTop;
                    }
                  }}
                />
              </div>
              <div className="editor-foot" id="editor-help">
                <span>
                  <strong>{entryCount}</strong> / {LIMITS.urls} entries <i />{" "}
                  max URL length {LIMITS.urlLength}
                </span>
                <div>
                  <button
                    className="subtle-action"
                    onClick={onSample}
                    disabled={busy}
                  >
                    <Activity size={13} /> Load sample
                  </button>
                  <button
                    className="subtle-action"
                    onClick={onPaste}
                    disabled={busy}
                  >
                    <Clipboard size={13} /> Paste
                  </button>
                  <button
                    className="subtle-action"
                    onClick={() => {
                      setText("");
                      setInputError("");
                    }}
                    disabled={!text || busy}
                  >
                    <X size={13} /> Clear
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`upload-drop ${dragging ? "is-dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                selectFile(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={fileInput}
                id="file-input"
                type="file"
                accept=".txt,text/plain"
                hidden
                disabled={busy}
                onChange={(e) => {
                  selectFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {file ? (
                <div className="file-preview">
                  <span className="file-preview-icon">
                    <FileText size={19} />
                  </span>
                  <div>
                    <strong>{file.name}</strong>
                    <small>
                      {(file.size / 1024).toFixed(1)} KB · ready for explicit
                      upload
                    </small>
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Remove selected file"
                    onClick={() => setFile(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <>
                  <span className="drop-icon">
                    <Upload size={19} />
                  </span>
                  <strong>Drop a .txt file to stage it</strong>
                  <span>
                    or{" "}
                    <button
                      className="inline-link"
                      onClick={() => fileInput.current?.click()}
                    >
                      browse files
                    </button>
                  </span>
                  <small>
                    UTF-8 text · maximum {LIMITS.fileLabel} · no automatic
                    upload
                  </small>
                </>
              )}
            </div>
          )}
          {inputError && (
            <div className="field-error" role="alert">
              <AlertCircle size={15} />
              {inputError}
            </div>
          )}
          <div className="analysis-action">
            <div>
              <span className="privacy-mark">
                <ShieldCheck size={14} /> Local request · no third-party
                analytics
              </span>
              {busy && (
                <span className="elapsed">
                  <Clock3 size={13} /> {formatDuration(elapsed)}
                </span>
              )}
            </div>
            <div className="action-buttons">
              {busy && (
                <button className="button secondary-button" onClick={onCancel}>
                  <X size={15} /> Cancel
                </button>
              )}
              <button
                className="button primary-button run-button"
                onClick={onRun}
                disabled={busy}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" size={16} /> Analyzing URLs…
                  </>
                ) : (
                  <>
                    <Activity size={16} /> Run Link Analysis{" "}
                    <kbd>
                      <Command size={11} />↵
                    </kbd>
                  </>
                )}
              </button>
            </div>
          </div>
          {busy && (
            <div className="analysis-progress" role="status" aria-live="polite">
              <div className="progress-track">
                <i />
              </div>
              <span>
                Backend is checking{" "}
                {entryCount || (file ? "file entries" : "submitted")}{" "}
                sequentially. No per-URL progress is available.
              </span>
            </div>
          )}
        </section>
        <aside className="context-panel">
          <div className="context-head">
            <span className="context-icon">
              <CircleHelp size={16} />
            </span>
            <div>
              <strong>Analysis context</strong>
              <small>Request constraints & classification</small>
            </div>
          </div>
          <div className="context-specs">
            <ContextSpec label="Protocols" value="HTTP · HTTPS" />
            <ContextSpec
              label="Batch maximum"
              value={`${LIMITS.urls} entries`}
            />
            <ContextSpec
              label="URL length"
              value={`${LIMITS.urlLength} characters`}
            />
            <ContextSpec label="Text / file size" value={LIMITS.fileLabel} />
          </div>
          <div className="context-divider" />
          <div className="context-health">
            <span className={`status-orb health-${health}`} />
            <div>
              <strong>
                {health === "online"
                  ? "Backend responding"
                  : health === "checking"
                    ? "Checking connection"
                    : "Backend unavailable"}
              </strong>
              <small>Spring Boot · {hostOf(backendEndpoint)}</small>
            </div>
          </div>
          <p className="context-copy">
            The report distinguishes accessible, redirected, failed, restricted,
            invalid, duplicate, timed-out, and policy-blocked entries.
          </p>
          <div className="context-note">
            <ShieldAlert size={14} />
            <span>
              Private and non-public destinations are blocked by backend policy.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
function ContextSpec({ label, value }) {
  return (
    <div className="context-spec">
      <span>{label}</span>
      <code>{value}</code>
    </div>
  );
}

function ReportView({
  report,
  rows,
  visibleRows,
  stats,
  score,
  category,
  changeCategory,
  categoryCount,
  statusFilter,
  setStatusFilter,
  counts,
  query,
  setQuery,
  sort,
  toggleSort,
  pageNumber,
  pageCount,
  setPageNumber,
  pageSize,
  setPageSize,
  onSelect,
  copied,
  onCopy,
  onExport,
  menu,
  setMenu,
}) {
  const s = report.summary || {};
  const primary = [
    ["Total URLs", s.totalUrls, "Submitted entries", Link2, "indigo", "ALL"],
    [
      "Working",
      s.working,
      "Accessible directly",
      CheckCircle2,
      "green",
      "WORKING",
    ],
    ["Failed", s.failed, "HTTP or network failure", XCircle, "red", "FAILED"],
    [
      "Redirected",
      s.redirected,
      "Accessible after redirect",
      ExternalLink,
      "blue",
      "REDIRECTED",
    ],
  ];
  const secondary = [
    ["Checked", s.checkedUrls],
    ["Restricted", s.restricted],
    ["Invalid", s.invalid],
    ["Duplicates", s.duplicates],
    ["Timed out", s.timedOut],
    ["Blocked", s.blocked],
  ];
  return (
    <div className="page-stack report-workspace">
      <div className="page-heading report-page-heading">
        <div>
          <div className="overline">
            <Activity size={14} /> EXECUTION REPORT
          </div>
          <h1>Analysis Report</h1>
          <p>
            Generated {formatDate(report.generatedAt)} <i /> completed in{" "}
            {formatDuration(report.totalDurationMs)}
          </p>
        </div>
        <ExportMenu onExport={onExport} menu={menu} setMenu={setMenu} />
      </div>
      <section className="metric-grid">
        {primary.map(([label, value, detail, icon, tone, filter]) => (
          <Metric
            key={label}
            label={label}
            value={value}
            detail={detail}
            icon={icon}
            tone={tone}
            active={category === filter}
            onClick={() => changeCategory(filter)}
          />
        ))}
      </section>
      <div className="report-meta-strip">
        <span>
          <Gauge size={14} /> Batch accessibility{" "}
          <strong>{score == null ? "N/A" : `${score}%`}</strong>
        </span>
        <i />
        <span>
          <Globe2 size={14} /> Unique valid{" "}
          <strong>{compactNumber(s.uniqueValidUrls)}</strong>
        </span>
        <i />
        <span>
          <Clock3 size={14} /> Checked{" "}
          <strong>{compactNumber(s.checkedUrls)}</strong>
        </span>
        <i />
        <span>
          <Timer size={14} /> Duration{" "}
          <strong>{formatDuration(report.totalDurationMs)}</strong>
        </span>
      </div>
      <div className="secondary-metrics">
        {secondary.map(([label, value]) => (
          <button
            key={label}
            onClick={() =>
              changeCategory(
                label === "Checked"
                  ? "ALL"
                  : label === "Restricted"
                    ? "RESTRICTED"
                    : label === "Invalid"
                      ? "INVALID"
                      : label === "Duplicates"
                        ? "DUPLICATE"
                        : label === "Timed out"
                          ? "TIMEOUT"
                          : label === "Blocked"
                            ? "BLOCKED"
                            : "ALL",
              )
            }
          >
            <span>{label}</span>
            <strong>{compactNumber(value)}</strong>
          </button>
        ))}
      </div>
      <div className="report-analytics">
        <HealthScore score={score} summary={s} />
        <StatusChart summary={s} />
        <ResponseStats stats={stats} bars={report.results || []} />
      </div>
      <section className="data-workspace" aria-label="Detailed URL results">
        <div className="data-head">
          <div>
            <div className="data-title">
              <span className="data-title-icon">
                <ListChecks size={16} />
              </span>
              <h2>URL results</h2>
              <span className="result-total">
                {compactNumber(rows.length)} shown
              </span>
            </div>
            <p>Measured outcomes returned by the link-checking backend.</p>
          </div>
          <ExportMenu
            compact
            onExport={onExport}
            menu={menu}
            setMenu={setMenu}
          />
        </div>
        <div
          className="filter-tabs"
          role="tablist"
          aria-label="Filter result category"
        >
          {FILTERS.map((filter) => (
            <button
              key={filter}
              role="tab"
              aria-selected={category === filter}
              className={category === filter ? "active" : ""}
              onClick={() => changeCategory(filter)}
            >
              {FILTER_LABELS[filter]}
              <span>{categoryCount(filter)}</span>
            </button>
          ))}
        </div>
        <div className="table-toolbar">
          <label className="table-search">
            <Search size={15} />
            <input
              aria-label="Search results"
              placeholder="Search URL, host, or message"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={13} />
              </button>
            )}
          </label>
          <label className="status-select">
            <span>Status</span>
            <select
              aria-label="Filter by exact status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All classifications</option>
              {Object.keys(counts)
                .sort()
                .map((value) => (
                  <option key={value} value={value}>
                    {statusInfo(value)[0]} ({counts[value]})
                  </option>
                ))}
            </select>
            <ChevronDown size={13} />
          </label>
          <button
            className="reset-filter"
            onClick={() => {
              setQuery("");
              changeCategory("ALL");
              setStatusFilter("ALL");
            }}
          >
            Reset filters
          </button>
        </div>
        <div className="table-scroll">
          <table className="result-table">
            <thead>
              <tr>
                <th>
                  <SortButton
                    label="#"
                    field="index"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <SortButton
                    label="URL / HOST"
                    field="originalUrl"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <SortButton
                    label="STATUS"
                    field="status"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <SortButton
                    label="HTTP"
                    field="statusCode"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <SortButton
                    label="RESPONSE"
                    field="responseTimeMs"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <SortButton
                    label="REDIRECTS"
                    field="redirectCount"
                    sort={sort}
                    onClick={toggleSort}
                  />
                </th>
                <th>
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => (
                <ResultRow
                  key={`${r.index}-${r.originalUrl}`}
                  result={r}
                  onSelect={onSelect}
                  copied={copied}
                  onCopy={onCopy}
                />
              ))}
              {!visibleRows.length && (
                <tr>
                  <td colSpan="7">
                    <div className="table-empty">
                      <Search size={18} />
                      <strong>No results match these filters</strong>
                      <span>
                        Adjust the status or search criteria to see more
                        entries.
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="data-footer">
          <span>
            Showing {rows.length ? (pageNumber - 1) * pageSize + 1 : 0}–
            {Math.min(pageNumber * pageSize, rows.length)} of {rows.length}
          </span>
          <div className="page-size">
            <label htmlFor="page-size">Rows</label>
            <select
              id="page-size"
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value)}
            >
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
          </div>
          <div className="pagination">
            <button
              aria-label="Previous page"
              disabled={pageNumber <= 1}
              onClick={() => setPageNumber(pageNumber - 1)}
            >
              <ChevronLeft size={15} />
            </button>
            <span>
              {pageNumber} / {pageCount}
            </span>
            <button
              aria-label="Next page"
              disabled={pageNumber >= pageCount}
              onClick={() => setPageNumber(pageNumber + 1)}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>
      <p className="report-disclaimer">
        <ShieldAlert size={14} /> The batch accessibility score measures this
        run only. It is not a security review or an uptime guarantee.
      </p>
    </div>
  );
}
function SortButton({ label, field, sort, onClick }) {
  return (
    <button
      className="sort-button"
      onClick={() => onClick(field)}
      aria-label={`Sort by ${label.toLowerCase()}`}
    >
      {label}
      {sort.key === field &&
        (sort.direction === "asc" ? (
          <ArrowUp size={12} />
        ) : (
          <ArrowDown size={12} />
        ))}
    </button>
  );
}
function ResultRow({ result, onSelect, copied, onCopy }) {
  const [label] = statusInfo(result.status);
  return (
    <tr>
      <td className="index-cell">{result.index}</td>
      <td className="host-cell">
        <div>
          <strong>{hostOf(result.originalUrl)}</strong>
          <button
            className="copy-url"
            onClick={() =>
              onCopy(result.originalUrl || "", `row-${result.index}`)
            }
            aria-label={`Copy URL for entry ${result.index}`}
            title={copied === `row-${result.index}` ? "Copied" : "Copy URL"}
          >
            {copied === `row-${result.index}` ? (
              <Check size={12} />
            ) : (
              <Copy size={12} />
            )}
          </button>
        </div>
        <span title={result.originalUrl}>{result.originalUrl || "—"}</span>
      </td>
      <td>
        <StatusBadge status={result.status} />
      </td>
      <td className="mono-cell">{result.statusCode ?? "—"}</td>
      <td className="mono-cell">{formatDuration(result.responseTimeMs)}</td>
      <td className="mono-cell">{result.redirectCount ?? 0}</td>
      <td>
        <button
          className="inspect-button"
          onClick={() => onSelect(result)}
          aria-label={`Inspect entry ${result.index} · ${label}`}
        >
          Inspect <ChevronRight size={14} />
        </button>
      </td>
    </tr>
  );
}
function StatusBadge({ status }) {
  const [label, color] = statusInfo(status);
  return (
    <span className={`status-pill status-${color}`}>
      <i />
      {label}
    </span>
  );
}
function ExportMenu({ onExport, menu, setMenu, compact = false }) {
  const [open, setOpen] = useState(false);
  const isOpen = menu === "export" && open;
  return (
    <div className={`export-menu ${compact ? "compact" : ""}`}>
      <button
        className="button secondary-button"
        aria-expanded={isOpen}
        onClick={() => {
          setMenu(isOpen ? "" : "export");
          setOpen(!isOpen);
        }}
      >
        <Download size={15} />
        {compact ? "Export" : "Export report"}
        <ChevronDown size={13} />
      </button>
      {isOpen && (
        <div className="export-popover" role="menu">
          <button
            role="menuitem"
            onClick={() => {
              onExport("json");
              setOpen(false);
              setMenu("");
            }}
          >
            <FileJson size={16} />
            <span>
              <strong>Download JSON</strong>
              <small>Full report structure</small>
            </span>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              onExport("csv");
              setOpen(false);
              setMenu("");
            }}
          >
            <FileText size={16} />
            <span>
              <strong>Download CSV</strong>
              <small>Spreadsheet-ready results</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function DetailDrawer({ result, onClose, drawerRef, copied, onCopy }) {
  const [label] = statusInfo(result.status);
  return (
    <div
      className="drawer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="diagnostic-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
        ref={drawerRef}
      >
        <div className="drawer-top">
          <div>
            <span className="drawer-overline">
              URL INSPECTION · ENTRY {result.index}
            </span>
            <h2 id="drawer-title">Diagnostic details</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close diagnostic details"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        <div className="drawer-status">
          <StatusBadge status={result.status} />
          {result.statusCode != null && <code>HTTP {result.statusCode}</code>}
        </div>
        <div className="drawer-primary-url">
          <span>ORIGINAL URL</span>
          <strong>{result.originalUrl || "—"}</strong>
          <button
            className="icon-button"
            aria-label="Copy original URL"
            onClick={() => onCopy(result.originalUrl || "", "url")}
          >
            {copied === "url" ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
        <p className="drawer-message">
          {result.message ||
            STATUS_HELP[result.status] ||
            "No diagnostic message was returned."}
        </p>
        {STATUS_HELP[result.status] &&
          STATUS_HELP[result.status] !== result.message && (
            <p className="drawer-explanation">{STATUS_HELP[result.status]}</p>
          )}
        <div className="drawer-metrics">
          <MiniStat label="HTTP status" value={result.statusCode ?? "—"} />
          <MiniStat
            label="Response time"
            value={formatDuration(result.responseTimeMs)}
          />
          <MiniStat label="Redirects" value={result.redirectCount ?? 0} />
          <MiniStat
            label="Duplicate of"
            value={
              result.duplicateOfIndex ? `Entry ${result.duplicateOfIndex}` : "—"
            }
          />
        </div>
        <div className="drawer-section">
          <h3>URL resolution</h3>
          <DetailValue label="Normalized URL" value={result.normalizedUrl} />
          <DetailValue label="Final URL" value={result.finalUrl} />
        </div>
        {result.redirectHistory?.length > 0 ? (
          <div className="drawer-section">
            <h3>
              Redirect timeline{" "}
              <span>{result.redirectHistory.length} hops</span>
            </h3>
            <div className="redirect-timeline">
              <div className="timeline-node">
                <i />
                <div>
                  <small>START</small>
                  <strong>{result.originalUrl}</strong>
                </div>
              </div>
              {result.redirectHistory.map((step, i) => (
                <div className="timeline-node" key={`${i}-${step.fromUrl}`}>
                  <i />
                  <div>
                    <small>
                      HTTP {step.statusCode ?? "—"} · HOP {i + 1}
                    </small>
                    <strong>{step.toUrl || "—"}</strong>
                  </div>
                </div>
              ))}
              {result.finalUrl && (
                <div className="timeline-node final">
                  <i />
                  <div>
                    <small>FINAL DESTINATION</small>
                    <strong>{result.finalUrl}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="drawer-section">
            <h3>Redirect timeline</h3>
            <div className="no-redirects">
              <Activity size={15} />
              {label === "Redirected"
                ? "No redirect steps were included."
                : "No redirect history was reported for this entry."}
            </div>
          </div>
        )}
        <div className="drawer-policy">
          <ShieldCheck size={15} />
          <span>
            Results reflect the backend&apos;s HTTP check and destination
            policy. No browser session or page rendering was evaluated.
          </span>
        </div>
      </section>
    </div>
  );
}
function DetailValue({ label, value }) {
  return (
    <div className="detail-value">
      <span>{label}</span>
      <code>{value || "—"}</code>
    </div>
  );
}

const API_ITEMS = [
  {
    method: "GET",
    path: "/api/v1/links/health",
    content: "application/json",
    title: "Backend health",
    request: null,
  },
  {
    method: "POST",
    path: "/api/v1/links/check",
    content: "application/json",
    title: "Check URL list",
    request:
      '{\n  "urls": [\n    "https://example.com",\n    "https://github.com"\n  ]\n}',
  },
  {
    method: "POST",
    path: "/api/v1/links/check/text",
    content: "text/plain",
    title: "Check pasted text",
    request: "https://example.com\nhttps://github.com",
  },
  {
    method: "POST",
    path: "/api/v1/links/check/file",
    content: "multipart/form-data · field: file",
    title: "Check uploaded file",
    request: "FormData field `file` containing a UTF-8 .txt file",
  },
];
function ApiReference({ copied, onCopy }) {
  return (
    <div className="page-stack api-page">
      <div className="page-heading">
        <div>
          <div className="overline">
            <BookOpen size={14} /> INTEGRATION CONTRACT
          </div>
          <h1>API Reference</h1>
          <p>
            Available endpoints exposed by the Spring Boot link-checking
            service.
          </p>
        </div>
      </div>
      <div className="api-origin">
        <Globe2 size={16} />
        <span>Base URL</span>
        <code>{backendEndpoint}</code>
        <span className="api-origin-note">
          Health status is checked against the running backend.
        </span>
      </div>
      <div className="endpoint-list">
        {API_ITEMS.map((item) => (
          <article className="endpoint-card" key={item.path}>
            <div className="endpoint-top">
              <span className={`method method-${item.method.toLowerCase()}`}>
                {item.method}
              </span>
              <code>{item.path}</code>
              <button
                className="icon-button copy-endpoint"
                aria-label={`Copy ${item.path}`}
                onClick={() => onCopy(item.path, `path-${item.path}`)}
              >
                {copied === `path-${item.path}` ? (
                  <Check size={15} />
                ) : (
                  <Copy size={15} />
                )}
              </button>
              <span className="endpoint-title">{item.title}</span>
            </div>
            <div className="endpoint-content">
              <div>
                <span>CONTENT TYPE</span>
                <code>{item.content}</code>
              </div>
              {item.request && (
                <div className="request-example">
                  <div>
                    <span>REQUEST EXAMPLE</span>
                    <button
                      onClick={() =>
                        onCopy(item.request, `request-${item.path}`)
                      }
                    >
                      {copied === `request-${item.path}` ? (
                        <Check size={13} />
                      ) : (
                        <Copy size={13} />
                      )}{" "}
                      {copied === `request-${item.path}`
                        ? "Copied"
                        : "Copy example"}
                    </button>
                  </div>
                  <pre>{item.request}</pre>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      <section className="api-report-contract">
        <div>
          <span className="card-icon">
            <FileJson size={15} />
          </span>
          <div>
            <h2>Report response</h2>
            <p>
              Successful checks return generatedAt, totalDurationMs, summary,
              and ordered results. Summary classifications and nullable result
              fields are displayed as returned by the API.
            </p>
          </div>
        </div>
        <code>
          {
            "{ generatedAt, totalDurationMs, summary: { totalUrls, checkedUrls, statusCounts }, results: [...] }"
          }
        </code>
      </section>
    </div>
  );
}

export default App;
