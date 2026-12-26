# YUKI Link Checker

YUKI Link Checker is a full stack application for checking batches of HTTP and HTTPS URLs. It accepts URLs as JSON, pasted text, or a UTF-8 text file, then returns an ordered report with HTTP status classification, redirect history, duplicate detection, timing, and summary counts.

The repository is a monorepo containing a React/Vite frontend and a Java/Spring Boot backend. Requests and reports are held in memory; the application has no database or cross-request history.

## Features

- Check URL lists through JSON, plain text, or `.txt` upload.
- Follow and record a limited number of redirects, with redirect-loop and downgrade protection.
- Detect duplicate normalized URLs within each request.
- Classify working, redirected, broken, restricted, invalid, timed out, blocked, and network-error results.
- View searchable, filterable reports and export JSON or CSV from the frontend.
- Apply input size, URL count, URL length, timeout, and public-destination limits.

## Technology and prerequisites

| Component | Technology | Minimum / version in project |
|---|---|---|
| Backend | Java, Spring Boot, Gradle | JDK 17 or later; Java compilation target 17; Spring Boot 4.2.1; Gradle Wrapper 9.9.4 |
| Frontend | React, Vite, JavaScript | Node.js 20.19 or later; React 18.3.1; Vite 6.0.7 |
| Frontend checks | npm, ESLint, Vitest | npm is included with Node.js; exact dependencies are pinned in `package-lock.json` |
| Optional containers | Dockerfiles for both apps | Docker Engine or Docker Desktop, if using the container instructions |

The Gradle wrapper downloads its configured Gradle distribution the first time it runs, so an internet connection or a pre-populated Gradle cache is required. A JDK with Java 17 compatibility is required to build and run the backend.

## Architecture

```text
Browser
  React + Vite frontend :5173
       | /api proxy during local development
       v
  Spring Boot REST API :8080
       |
       +-- URL validation and request-local duplicate detection
       +-- public destination checks before each URL and redirect
       +-- Java HttpClient GET requests and HTTP status classification
```

Local Vite development and preview proxy `/api` to `http://localhost:8080` by default. The backend checks destinations sequentially. It does not persist URLs or reports.

## Repository layout

```text
.
├── Backend/
│   └── LinkChecker/
│       ├── gradle/wrapper/       # Gradle wrapper configuration and JAR
│       ├── src/main/             # Spring Boot API implementation
│       ├── src/test/             # JUnit, Mockito, and MockMvc tests
│       ├── samples/              # Example input and report
│       ├── build.gradle
│       ├── Dockerfile
│       └── gradlew[.bat]
├── Frontend/
│   ├── src/                      # React app, API client, utilities, tests
│   ├── public/
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── Dockerfile
│   └── nginx.conf
├── .gitignore
└── README.md
```

Eclipse workspace metadata under `Backend/.metadata` is local IDE state and is excluded from Git.

## Local development

Start the backend in one terminal from the repository root.

### Windows PowerShell

```powershell
cd Backend\LinkChecker
.\gradlew.bat bootRun
```

### Linux or macOS

```bash
cd Backend/LinkChecker
./gradlew bootRun
```

Start the frontend in another terminal:

```bash
cd Frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. The API listens on port 8080 by default. The Vite development server uses port 5173, and preview uses port 4173; both use strict ports and fail if their port is already occupied.

## Configuration

Backend settings are declared in `Backend/LinkChecker/src/main/resources/application.properties`.

| Setting | Default | Purpose |
|---|---:|---|
| `SERVER_PORT` | `8080` | Spring Boot server port |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,https://yuki-link-checker.vercel.app` | Explicit comma-separated browser origins allowed by backend CORS |
| `link-checker.connect-timeout` | `5s` | HTTP client connection timeout |
| `link-checker.request-timeout` | `10s` | Overall per-URL deadline, shared by DNS checks and redirects |
| `link-checker.max-redirects` | `5` | Maximum redirect hops followed |
| `link-checker.max-urls` | `50` | Maximum nonblank entries per request |
| `link-checker.max-url-length` | `2048` | Maximum URL length in characters |
| `link-checker.max-input-bytes` | `262144` | JSON and pasted-text body limit (256 KiB) |
| `link-checker.max-file-bytes` | `262144` | Uploaded file limit (256 KiB) |
| `link-checker.user-agent` | `YukiLinkChecker/1.0` | Outbound HTTP User-Agent |

The frontend includes [`Frontend/.env.example`](Frontend/.env.example). Copy it to `.env.local` when you need a browser-visible API base URL or a different Vite proxy target. The template leaves `VITE_API_BASE_URL` blank so local requests use the Vite `/api` proxy. `VITE_API_PROXY_TARGET` changes the proxy destination for both development and preview. For direct cross-origin browser requests, configure the backend `CORS_ALLOWED_ORIGINS` to include the frontend origin. Do not put secrets in Vite variables: `VITE_*` values are exposed to browser code.

### Production deployment CORS

The backend CORS allowlist is configured by `CORS_ALLOWED_ORIGINS`. Set this Render environment variable to the comma-separated, exact browser origins below (no trailing slash):

```text
CORS_ALLOWED_ORIGINS=https://yuki-link-checker.vercel.app,http://localhost:5173,http://127.0.0.1:5173
```

In Vercel, set `VITE_API_BASE_URL` to `https://yuki-link-checker-backend.onrender.com` for the Production deployment. Redeploy the Vercel frontend after changing this build-time variable. Redeploy/restart the Render backend after setting its environment variable. Keep the local origins in the Render list so localhost development remains allowed. Add each Vercel Preview origin explicitly to `CORS_ALLOWED_ORIGINS` if previews also need backend access; do not use a wildcard. CORS is applied to `/api/**`; GET, POST, and OPTIONS are allowed with `Content-Type` and `Accept` request headers. The exact Vercel origin must match the deployed frontend URL.

Backend configuration can be overridden with standard Spring Boot environment/property binding. Keep private local overrides out of Git; `.env` files are ignored except for `.env.example` templates.

## API

Base path: `/api/v1/links`. A syntactically accepted batch returns HTTP 200 even if individual links fail. Request-level errors return a structured response with `timestamp`, `status`, `error`, `message`, and `path`.

| Method | Path | Request | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/links/health` | None | Health response |
| `POST` | `/api/v1/links/check` | JSON `{ "urls": [...] }` | Check a list of URLs |
| `POST` | `/api/v1/links/check/text` | `text/plain`, one URL per line | Check pasted text |
| `POST` | `/api/v1/links/check/file` | Multipart field `file` containing `.txt` | Check a UTF-8 text file |

Health request:

```bash
curl http://localhost:8080/api/v1/links/health
```

Example response:

```json
{"status":"UP","application":"yuki-link-checker"}
```

JSON check request:

```bash
curl -X POST http://localhost:8080/api/v1/links/check \
  -H 'Content-Type: application/json' \
  -d '{"urls":["https://example.com","https://example.com","not-a-url"]}'
```

Example report (timings and `generatedAt` vary):

```json
{
  "generatedAt": "2026-01-01T12:00:00Z",
  "totalDurationMs": 40,
  "summary": {
    "totalUrls": 3,
    "uniqueValidUrls": 1,
    "checkedUrls": 1,
    "working": 1,
    "redirected": 0,
    "failed": 0,
    "restricted": 0,
    "invalid": 1,
    "duplicates": 1,
    "timedOut": 0,
    "blocked": 0,
    "statusCounts": {"WORKING": 1, "DUPLICATE": 1, "INVALID_URL": 1}
  },
  "results": [
    {
      "index": 1,
      "originalUrl": "https://example.com",
      "normalizedUrl": "https://example.com/",
      "finalUrl": "https://example.com/",
      "status": "WORKING",
      "statusCode": 200,
      "message": "The URL is accessible and returned HTTP 200.",
      "responseTimeMs": 35,
      "redirectCount": 0,
      "redirectHistory": [],
      "duplicateOfIndex": null
    }
  ]
}
```

The report has one result per nonblank input entry. The example abbreviates `results`; a real response includes the duplicate and invalid entries too. `statusCounts` only contains statuses present in the report.

Text request:

```bash
curl -X POST http://localhost:8080/api/v1/links/check/text \
  -H 'Content-Type: text/plain; charset=utf-8' \
  --data-binary $'https://example.com\nhttps://example.org'
```

File request:

```bash
curl -X POST http://localhost:8080/api/v1/links/check/file \
  -F 'file=@Backend/LinkChecker/samples/sample-input.txt;type=text/plain'
```

Useful sample inputs include `https://example.com`, `https://example.org`, a repeated URL to observe `DUPLICATE`, and a deliberately malformed value such as `not-a-url`. A network result for an external host can vary over time and by network.

### Working link and status classification

An HTTP 2xx response is considered accessible and classified as `WORKING`; a URL that reaches a 2xx response after one or more followed redirects is `REDIRECTED`. This is an HTTP-level check and does not prove that browser-rendered content or every page feature works.

- 2xx: `WORKING`, or `REDIRECTED` after a redirect chain.
- 401: `AUTH_REQUIRED`; 403: `ACCESS_DENIED`; 429: `RATE_LIMITED`.
- 404 and 410: `BROKEN`; other 4xx: `CLIENT_ERROR`; 5xx: `SERVER_ERROR`.
- Invalid HTTP(S) URL syntax: `INVALID_URL`; other schemes: `UNSUPPORTED_PROTOCOL`.
- Network outcomes include `TIMEOUT`, `DNS_ERROR`, `CONNECTION_ERROR`, and `SSL_ERROR`.
- Redirect outcomes include `REDIRECT_LOOP`, `REDIRECT_LIMIT_EXCEEDED`, and `REDIRECT_ERROR`.
- Public-destination policy rejection: `BLOCKED_URL`; repeated normalized input: `DUPLICATE`.
- Other failures are reported as `UNKNOWN_ERROR`.

Only 301, 302, 303, 307, and 308 redirects are followed. At most five hops are followed by default; loops, missing or invalid `Location`, unsupported 3xx responses, and HTTPS-to-HTTP downgrade redirects are classified as redirect errors. Every redirect destination is validated before the next request.

The configured connect timeout is 5 seconds. The 10-second request deadline applies to one URL across its DNS validation and redirect chain. URLs are checked sequentially, so a batch of slow hosts can take longer than one URL’s deadline multiplied by the batch size.

Authentication credentials and cookies are not sent. HTTP 401 and 403 are classified separately because a resource may require login or deny this client while remaining accessible in a browser. A login page returning HTTP 200 cannot be reliably recognized as requiring authentication without site-specific behavior.

Blank lines are removed from batch processing. Duplicate detection applies to valid normalized URLs in the current request only; duplicates are not sent again. Invalid or unsupported entries are reported individually. JSON and text bodies are limited to 256 KiB; upload size is limited to 256 KiB, multipart request size to 300 KiB, and only `.txt` uploads with valid UTF-8 are accepted.

## Security and limitations

The backend rejects URL credentials, non-HTTP(S) schemes, non-default ports, localhost, and non-public IP destinations. It resolves hostnames and rejects them if any resolved address is non-public; checks are repeated for redirect targets. This reduces SSRF exposure, but is not a complete network isolation boundary: the HTTP client performs its own DNS lookup after validation, so DNS rebinding or resolution differences cannot be ruled out. Production deployments should apply network-level egress restrictions and suitable abuse/rate controls. Do not expose this service as an unrestricted public proxy.

The checker uses GET requests without browser cookies, caller-provided credentials, JavaScript execution, CAPTCHA handling, or retries. Sites may return different results to a browser, or rate-limit or block automated requests. Reports are not persisted; avoid sharing report exports if submitted URLs contain sensitive information. The sample report is an example artifact and its external status/timing may not remain current.

## Tests and builds

Backend build and tests (from `Backend/LinkChecker`):

```bash
./gradlew clean test
./gradlew build
```

On Windows PowerShell, use `\.\gradlew.bat clean test` and `\.\gradlew.bat build` from that directory.

Frontend checks (from `Frontend`):

```bash
npm ci
npm run lint
npm test
npm run build
```

Backend tests cover URL validation, destination policy, classification, redirects, duplicate handling, and API endpoints. Frontend tests use Vitest and mocked API responses.

## Docker

The backend Dockerfile builds and runs the Spring Boot JAR. From `Backend/LinkChecker`:

```bash
docker build -t yuki-link-checker-api .
docker run --rm -p 8080:8080 yuki-link-checker-api
```

The frontend Dockerfile builds static assets and serves them through Nginx. Its `/api` proxy defaults to `host.docker.internal:8080`:

```bash
docker build -t yuki-link-checker-web ./Frontend
docker run --rm -p 5173:80 yuki-link-checker-web
```

On Linux, configure a host gateway or update the Nginx upstream as needed. For remote deployment, build with `VITE_API_BASE_URL` set to a browser-reachable API origin and allow that frontend origin in backend CORS. Docker is optional; container builds and runtime need to be verified in an environment with Docker available.

## Author

Sarvesh Kasrung
