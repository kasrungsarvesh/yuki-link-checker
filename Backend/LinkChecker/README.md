# Yuki Link Checker

Stateless Spring Boot API that checks batches of HTTP(S) links and returns an ordered report with accessibility, restrictions, redirects, errors, duplicates and summary counts. It is scoped to the backend assignment and does not use a database or persist submitted URLs.

## Features

- Accept URL lists as JSON, pasted text or a UTF-8 `.txt` upload.
- Validate and conservatively normalize HTTP(S) URLs; reject missing schemes and unsupported protocols.
- Check unique URLs sequentially with GET and manually validated redirects.
- Identify duplicate entries within one request without rechecking them.
- Classify working, redirected, missing, restricted, server, connection, DNS, timeout, TLS, unsafe and malformed links.
- Isolate link failures so an individual error does not stop the batch.
- Apply public-destination checks, request/input limits, consistent API errors and configurable local-development CORS.
- Keep request/report state in memory only; there is no database, authentication, or cross-request cache.

## Technology and compatibility

- Java 17 language/API and bytecode target (the current machine's installed JDK is Temurin 21.0.12; `--release 17` enforces the Java 17 API surface).
- Spring Boot 4.2.1, Gradle Wrapper 9.9.4, dependency-management plugin 1.1.7.
- Spring WebMVC, Spring Boot Validation, Jackson 3 (via the Boot 4 Jackson starter), Boot-managed JUnit Jupiter, Mockito and MockMvc.
- Java `HttpClient` with TLS verification enabled.

The existing Spring Boot and Gradle versions resolved from Maven Central and passed the Gradle build, so they were retained. The untouched initial build failed because only JDK 21 was installed while the Gradle Java toolchain demanded a local JDK 17 and had no toolchain download repository. Rather than changing Java level or requiring another JDK, the project now uses Java 17 source/target compatibility plus `options.release = 17`; compilation and tests pass with the installed JDK 21. Gradle remains Gradle; the project was not converted to Maven.

## Architecture and structure

```text
src/main/java/com/yuki/linkchecker/
├── LinkCheckerApplication.java
├── client/LinkHttpClient.java
├── config/                    # typed settings, HTTP client, input-size filter
├── controller/LinkCheckerController.java
├── dto/                        # immutable request, result, report and error records
├── enums/LinkStatus.java
├── exception/                  # request/network exception mapping
├── service/LinkCheckerService.java
└── util/                        # URI normalization and destination policy
src/main/resources/application.properties
src/test/java/com/yuki/linkchecker/
├── client/                     # controlled local HTTP redirect test
├── controller/                 # MockMvc endpoint tests
├── service/                    # Mockito-backed classification and batch tests
└── util/                       # URL and destination policy tests
samples/sample-input.txt
samples/sample-report.json
```

## Prerequisites and startup

Run these commands from the `Backend/LinkChecker` directory. A JDK 17+ is needed to run Gradle; compilation targets Java 17.

```powershell
.\gradlew.bat clean test
.\gradlew.bat build
.\gradlew.bat bootRun
```

The executable JAR is `build\libs\LinkChecker-0.0.1-SNAPSHOT.jar`:

```powershell
java -jar .\build\libs\LinkChecker-0.0.1-SNAPSHOT.jar
```

The server listens on port 8080 by default. Set `SERVER_PORT` to override it.

## API

Base path: `/api/v1/links`

| Method | Path | Content type | Purpose |
|---|---|---|---|
| POST | `/api/v1/links/check` | `application/json` | Check a JSON `urls` array |
| POST | `/api/v1/links/check/text` | `text/plain` | Check pasted URLs, one per line |
| POST | `/api/v1/links/check/file` | `multipart/form-data` | Check `.txt` file in field `file` |
| GET | `/api/v1/links/health` | — | Basic `UP` health response |

A syntactically valid batch returns HTTP 200 even when individual links fail. Request-level problems return a structured 4xx response; unexpected server errors return a generic 500 response without stack traces.

### JSON example

```powershell
$body = @{
    urls = @(
        "https://example.com",
        "https://httpbin.org/status/404",
        "invalid-url",
        "https://example.com"
    )
} | ConvertTo-Json

Invoke-RestMethod `
    -Uri "http://localhost:8080/api/v1/links/check" `
    -Method Post `
    -ContentType "application/json" `
    -Body $body
```

### Pasted text example

```powershell
$text = "https://example.com`r`ninvalid-url`r`nhttps://example.com"
Invoke-RestMethod `
    -Uri "http://localhost:8080/api/v1/links/check/text" `
    -Method Post `
    -ContentType "text/plain; charset=utf-8" `
    -Body $text
```

### File upload example

```powershell
curl.exe -X POST `
    -F "file=@.\samples\sample-input.txt;type=text/plain" `
    http://localhost:8080/api/v1/links/check/file
```

Uploads are read as UTF-8 in memory, a leading BOM is removed, malformed UTF-8 is rejected, and no file is stored. Only `.txt` extensions are accepted.

### Report shape

A report contains UTC `generatedAt`, `totalDurationMs`, `summary`, and ordered `results`. Each result reports one-based index, original and normalized URLs, final URL when known, enum status, HTTP code when available, a human-readable message, response time when available, redirect count/history and `duplicateOfIndex` for duplicates. Status counts omit statuses that did not occur.

`summary.totalUrls` equals the sum of the mutually exclusive categories `working`, `redirected`, `failed`, `restricted`, `invalid`, `duplicates`, `timedOut` and `blocked`. `checkedUrls` counts unique input entries whose initial HTTP request was issued. `uniqueValidUrls` counts distinct syntactically valid HTTP(S) inputs, including URLs later rejected by network policy.

### Status classification

- HTTP 2xx: `WORKING`, or `REDIRECTED` if one or more redirects ended in 2xx.
- 401: `AUTH_REQUIRED`; 403: `ACCESS_DENIED`; 429: `RATE_LIMITED`.
- 404/410: `BROKEN`; other 4xx: `CLIENT_ERROR`; 5xx: `SERVER_ERROR`.
- Redirect loops, limits, malformed/missing Location and unsupported 3xx responses have dedicated redirect statuses.
- DNS, timeout, connection, TLS and public-network policy failures are reported separately.

A 401, 403, rate limit or temporary 5xx is not assumed to be permanently broken. A site that presents a login page with HTTP 200 cannot reliably be identified as requiring authentication without site-specific knowledge.

## Configuration

Configured in `src/main/resources/application.properties` and bound to validated `LinkCheckerProperties`:

| Property | Default | Meaning |
|---|---|---|
| `server.port` / `SERVER_PORT` | `8080` | HTTP server port |
| `link-checker.connect-timeout` | `5s` | Java HttpClient connection timeout |
| `link-checker.request-timeout` | `10s` | Monotonic per-URL deadline, shared by DNS checks and redirects |
| `link-checker.max-redirects` | `5` | Maximum redirects followed |
| `link-checker.max-urls` | `50` | Maximum nonblank batch entries |
| `link-checker.max-url-length` | `2048` | Maximum URL characters |
| `link-checker.max-input-bytes` | `262144` | JSON and pasted-text body cap, enforced by a bounded request filter |
| `link-checker.max-file-bytes` | `262144` | Uploaded file cap |
| `link-checker.user-agent` | `YukiLinkChecker/1.0` | Outbound User-Agent |
| `link-checker.allowed-origins` / `CORS_ALLOWED_ORIGINS` | localhost and 127.0.0.1 Vite origins | Explicit comma-separated CORS allowlist |

Multipart request size is capped at 300 KB and file size at 256 KB. CORS allows only GET, POST and OPTIONS and the Content-Type/Accept headers; credentials and wildcard origins are not allowed. Do not set a wildcard origin.

## Decisions and assumptions

- Only absolute `http://` and `https://` URLs are accepted. A missing scheme is not auto-corrected; users must enter one explicitly.
- A final HTTP 2xx defines accessibility. A successful redirect is distinguished as `REDIRECTED`; a redirect ending in a 404 remains `BROKEN`.
- GET is used because servers may reject or treat HEAD differently. The tool checks HTTP accessibility and does not run JavaScript or confirm that all browser-rendered page elements work.
- Requests use a shared Java HttpClient, a five-second connection timeout and a ten-second overall per-URL deadline including DNS checks and redirects. Redirects are manual, limited to five, and HTTPS-to-HTTP downgrade redirects are not followed.
- Redirect locations are resolved against the prior URI and independently checked. No cookies, credentials, caller-supplied headers, automatic retries or user-configurable proxies are sent.
- Duplicate detection is request-local and preserves input order. Scheme/host case and default ports are normalized; fragments are removed; empty root paths become `/`; path case, raw reserved characters, query parameters and query order are preserved. Repeated malformed/unsupported entries remain invalid rather than duplicates.
- Batches are sequential. This is predictable but a large group of slow destinations can take a while.
- Authentication credentials are not supported or sent.
- Local, private, link-local, reserved, metadata, multicast and other non-public destinations, along with ports other than 80/443, are blocked. Every DNS answer is checked and any non-public answer blocks the host.

## Security considerations and limitations

SSRF defenses reject non-public IP ranges, credentials in URLs, noncanonical numeric addresses, non-default ports, and unsafe redirect targets. DNS resolution is bounded by the URL deadline and uses a bounded resolver executor. However, Java HttpClient may perform its own DNS lookup after pre-validation; pre-validation alone cannot prevent DNS rebinding or guarantee that the socket connects to the inspected address. This implementation is not fully SSRF-proof. Production deployment should enforce network-level egress restrictions and destination controls, and add abuse/rate controls. Results and logs can contain input URLs; logs intentionally do not record complete URLs or query values. Avoid sharing reports if their submitted URLs are sensitive.

Other limitations include no browser session/cookies, JavaScript, CAPTCHA solving, VPN/proxy simulation, persistent history, retries, or concurrent batch execution. A website may behave differently in a browser because of authentication, cookies, bot protection, DNS/network location, user agent, temporary throttling, or browser rendering. Intentional private-network blocking can also disagree with an organization's internal browser access.

## Tests and sample artifacts

Run the deterministic suite with:

```powershell
.\gradlew.bat clean test
```

The final `gradlew clean build` run passed all 27 test cases with zero failures or errors. Coverage includes URI normalization and invalid schemes/credentials, loopback/private/link-local and ambiguous IP forms, prohibited ports, batch order/deduplication/summary invariant, HTTP status classification, DNS failure continuation, relative redirects, loop detection, redirect limits and missing Location handling using a controlled local HTTP server, MockMvc JSON/text/file/health paths, malformed/missing requests, blank input, unsupported file extensions, malformed UTF-8 and oversized text/file uploads. Tests do not call public websites. The sample input and actual JSON response obtained from the running API are `samples/sample-input.txt` and `samples/sample-report.json`; external site results and timing can change between runs.

## Optional Docker image

The multi-stage `Dockerfile` builds the executable JAR with Java 17 and runs it as a non-root user. Build and run with Docker installed:

```powershell
docker build -t yuki-link-checker .
docker run --rm -p 8080:8080 yuki-link-checker
```

Docker was not installed in the implementation environment, so the image build and container startup were not verified. Gradle/JVM build and API execution were verified separately.

## Assignment questions

### 1. What questions would you ask before starting?

- How many URLs should a normal and maximum batch contain?
- Should a redirect count as working, or should reports distinguish it?
- How should sites requiring login or returning 401/403 be represented?
- Are intranet/private-network destinations ever required, and what security boundary applies?
- What response timeout and redirect limit are acceptable?
- Is JSON sufficient, or is CSV/PDF export required?
- Is sequential processing adequate, or is bounded concurrency needed?

### 2. What assumptions did you make?

HTTP and HTTPS only, explicit schemes required, final 2xx means accessible, and successful redirects receive a separate status. Authentication is not supplied; 401/403/rate-limit are restricted rather than automatically broken. Timeouts are 5 seconds for connection and 10 seconds overall, with at most five redirects. URL deduplication uses the normalization rules above. Processing is sequential, batches contain at most 50 nonblank items, and only public destinations on ports 80/443 are allowed. No report or URL is stored in a database.

### 3. Which edge cases did you test?

The executed suite verifies scheme/host errors, unsupported protocols, credentials and whitespace, default-port/host-case/fragment normalization while preserving path/query, prohibited loopback/private/link-local and ports, duplicate suppression/order and summary invariants, representative 2xx/4xx/5xx classification, DNS error continuation, relative redirects using a local fixture, JSON/text/file/health endpoints, blank batches, unsupported file extensions and oversized text. The test suite uses a controlled local HTTP server and mocks; it does not rely on public websites. The latest verified test count is recorded by `gradlew clean test` in the Gradle report.

### 4. Can a link fail in your tool but still work in someone's browser? Why?

Yes. A browser may have an authenticated session or cookies, execute JavaScript, pass bot checks/CAPTCHA, use a different User-Agent, VPN/proxy, DNS resolver or network route, or wait longer. A server can rate-limit this tool while allowing a browser. Browser rendering behavior is outside an HTTP accessibility check. This tool also intentionally blocks internal/private destinations even if an employee can access them on a trusted network.

### 5. What would you improve with more time?

Add bounded concurrency and carefully scoped retries for transient failures, CSV export, scheduled checks, optional report history, stronger production destination/socket enforcement and DNS-rebinding defenses, rate limiting/abuse controls, CI/CD integration, and operational metrics/monitoring.

## AI usage disclosure

GitHub Copilot was used to inspect the existing project, help interpret the assignment, implement and refine backend code, develop tests, debug build/runtime issues, and draft this documentation. The implementation, security policy and test results should receive independent developer review before submission; this disclosure does not claim that another person has reviewed the work.
