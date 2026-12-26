export const STATUS = {
  WORKING: ["Working", "success"],
  REDIRECTED: ["Redirected", "info"],
  BROKEN: ["Broken", "danger"],
  AUTH_REQUIRED: ["Authentication required", "warning"],
  ACCESS_DENIED: ["Access denied", "warning"],
  RATE_LIMITED: ["Rate limited", "warning"],
  CLIENT_ERROR: ["Client error", "danger"],
  SERVER_ERROR: ["Server error", "danger"],
  INVALID_URL: ["Invalid URL", "neutral"],
  UNSUPPORTED_PROTOCOL: ["Unsupported protocol", "neutral"],
  DUPLICATE: ["Duplicate", "neutral"],
  TIMEOUT: ["Timed out", "warning"],
  DNS_ERROR: ["DNS error", "danger"],
  CONNECTION_ERROR: ["Connection error", "danger"],
  SSL_ERROR: ["SSL error", "danger"],
  REDIRECT_LOOP: ["Redirect loop", "danger"],
  REDIRECT_LIMIT_EXCEEDED: ["Redirect limit exceeded", "danger"],
  REDIRECT_ERROR: ["Redirect error", "danger"],
  BLOCKED_URL: ["Blocked URL", "warning"],
  UNKNOWN_ERROR: ["Unknown error", "neutral"],
};
export const statusInfo = (status) =>
  STATUS[status] || [
    String(status || "Unknown status").replaceAll("_", " "),
    "neutral",
  ];
export const countEntries = (text) =>
  text.split(/\r?\n/).filter((line) => line.trim()).length;
export const formatDuration = (value) =>
  value == null
    ? "—"
    : value < 1000
      ? `${value} ms`
      : `${(value / 1000).toFixed(2)} s`;
export const formatDate = (value) =>
  value ? new Date(value).toLocaleString() : "—";
export const csvEscape = (value) => {
  const text = String(value ?? "");
  const safe = /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};
export function downloadReport(report, type) {
  const rows =
    type === "json"
      ? JSON.stringify(report, null, 2)
      : [
          [
            "Index",
            "Original URL",
            "Status",
            "HTTP status",
            "Response time (ms)",
            "Final URL",
            "Message",
          ],
          ...report.results.map((r) => [
            r.index,
            r.originalUrl,
            r.status,
            r.statusCode,
            r.responseTimeMs,
            r.finalUrl,
            r.message,
          ]),
        ]
          .map((row) => row.map(csvEscape).join(","))
          .join("\r\n");
  const blob = new Blob([rows], {
    type: type === "json" ? "application/json" : "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `yuki-link-report.${type}`;
  link.click();
  URL.revokeObjectURL(url);
}
