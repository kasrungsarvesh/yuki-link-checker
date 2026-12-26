# YUKI Link Checker — Frontend

A URL diagnostics workspace for the YUKI Link Checker technical case study. The frontend submits batches to the Spring Boot API and displays the API's ordered results and report summaries. This is a case-study application and is not presented as an official YUKI Technology product.

## Product features

- Dark theme by default, with a persisted light theme, collapsible desktop navigation, and a mobile navigation drawer.
- Paste URLs with line numbers, entry count, clipboard paste, sample loading, and Ctrl+Enter / Cmd+Enter submission. Upload `.txt` files by picker or drag and drop; selection does not upload until analysis is started.
- Live API health status and retry, analysis cancellation, elapsed time, validation, and structured request errors.
- Summary metrics, batch accessibility score, status distribution, and response-time average, median, fastest, slowest, and measured URL bars. All analytics use values from the current backend report; no trend or uptime data is synthesized.
- Category and individual status filters, search, sortable results, page-size selection, pagination, URL copying, and a diagnostic side drawer with redirect timeline.
- JSON and CSV export. CSV values are quoted and formula-like values are protected. A print stylesheet is available through the browser's print action.
- An API reference for the four implemented backend endpoints.

## Technology and compatibility

React 18.3, Vite 6, JavaScript, Axios, Lucide React, ESLint 9, Vitest, and React Testing Library. Bootstrap was removed from the UI bundle; layout and styling use the local custom design system. Node.js 20.19+ is documented as the minimum and Node.js 24.14.0 was used for verification. npm 10+ is recommended.

```text
src/
  services/api.js       Axios client and backend endpoint methods
  utils/report.js       status mapping, formatting, safe report exports
  tests/                deterministic component and utility tests
  App.jsx               navigation, input, analytics and report interactions
  main.jsx              React entry point
  styles.css            dark/light tokens and responsive custom design
```

## Start locally

Start the backend from the extracted project root in one terminal:

```powershell
cd Backend\LinkChecker
.\gradlew.bat bootRun
```

```bash
cd Backend/LinkChecker
./gradlew bootRun
```

Start the frontend from `Frontend` in another terminal:

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. Vite requires port 5173 and fails if it is occupied. The default `/api` Vite proxy forwards to `http://localhost:8080` and strips the browser `Origin` header on that same-origin server-side request. This avoids browser CORS differences between `localhost` and `127.0.0.1` and supports the preview port without changing backend CORS. Set `VITE_API_PROXY_TARGET` to use another development backend host. The backend must allow cross-origin calls only when using an absolute API URL instead of the proxy.

## API configuration and endpoints

`.env.example` leaves `VITE_API_BASE_URL` blank so the browser uses the same-origin `/api` proxy. Copy it to `.env.local` if needed. Set `VITE_API_BASE_URL` to an absolute backend origin only when that backend has a matching CORS allowlist. `VITE_API_PROXY_TARGET` changes the Vite development and preview proxy destination.

| Method | Endpoint                   | Content type                   |
| ------ | -------------------------- | ------------------------------ |
| GET    | `/api/v1/links/health`     | JSON                           |
| POST   | `/api/v1/links/check`      | JSON (`{ "urls": [...] }`)     |
| POST   | `/api/v1/links/check/text` | Plain text, one entry per line |
| POST   | `/api/v1/links/check/file` | Multipart field `file`         |

The backend currently accepts up to 50 entries, URLs up to 2,048 characters, and request or file payloads up to 256 KB. URL syntax, destination restrictions, result classifications, and summary totals are enforced by the backend. The UI does not auto-correct, remove, or deduplicate submitted entries.

## Verify and preview

```bash
npm run lint
npm run test
npm run build
npm run preview
```

Preview is served on <http://localhost:4173> and uses the configured `/api` proxy. Tests use deterministic mocked responses and never call public sites. The frontend stores only the selected theme preference in local storage; reports and submitted URLs are not persisted.

## Docker

The Docker image serves the built frontend through Nginx and proxies `/api` to `host.docker.internal:8080`:

```bash
docker build -t yuki-link-checker-frontend .
docker run --rm -p 5173:80 yuki-link-checker-frontend
```

On Docker Desktop, `host.docker.internal` resolves to the host machine. On Linux, configure the equivalent host gateway or change the Nginx upstream for the deployment. For a remote deployment, set `VITE_API_BASE_URL` at build time to the browser-reachable API origin and configure backend CORS for the frontend origin. Docker execution has not been verified in this environment.

## Reliability, security, and limitations

The frontend calls only the supplied Spring Boot service. It does not navigate to submitted URLs, execute page JavaScript, supply browser cookies, or send URL data to analytics services. The backend remains responsible for public-destination safety checks and HTTP classification. Cancellation aborts the browser request; it does not guarantee that backend processing stops. The batch accessibility score is `(working + redirected) / uniqueValidUrls`; it is a current-run access ratio, not security coverage or historical uptime. Response timings come from the backend execution environment, not browser page-load measurements.

For a submission archive, retain source, backend Gradle Wrapper files and samples, Docker/Nginx configuration, package manifests, lockfile, and `.env.example`. Exclude `node_modules/`, `dist/`, `coverage/`, local `.env` files, logs, and IDE/OS caches.
