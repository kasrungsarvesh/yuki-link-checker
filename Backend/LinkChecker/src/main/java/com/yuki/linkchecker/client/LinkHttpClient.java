package com.yuki.linkchecker.client;

import com.yuki.linkchecker.config.LinkCheckerProperties;
import com.yuki.linkchecker.dto.RedirectInfo;
import com.yuki.linkchecker.enums.LinkStatus;
import com.yuki.linkchecker.exception.DnsResolutionException;
import com.yuki.linkchecker.exception.UnsafeUrlException;
import com.yuki.linkchecker.util.DestinationPolicy;
import com.yuki.linkchecker.util.UrlValidator;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;

@Component
public class LinkHttpClient {
    private final HttpClient httpClient;
    private final LinkCheckerProperties properties;
    private final UrlValidator urlValidator;
    private final DestinationPolicy destinationPolicy;

    public LinkHttpClient(HttpClient linkHttpClient, LinkCheckerProperties properties,
                          UrlValidator urlValidator, DestinationPolicy destinationPolicy) {
        this.httpClient = linkHttpClient;
        this.properties = properties;
        this.urlValidator = urlValidator;
        this.destinationPolicy = destinationPolicy;
    }

    public HttpCheckOutcome check(URI startUri) throws Exception {
        return check(startUri, () -> { });
    }

    public HttpCheckOutcome check(URI startUri, Runnable onRequestAttempted) throws Exception {
        long started = System.nanoTime();
        long deadline = started + properties.requestTimeout().toNanos();
        URI current = startUri;
        List<RedirectInfo> history = new ArrayList<>();
        Set<String> visited = new HashSet<>();
        visited.add(urlValidator.validate(current.toString()).normalizedUrl());
        Integer latestStatus = null;
        boolean destinationValidated = false;

        while (true) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                throw new TimeoutException("Request deadline exceeded");
            }
            if (!destinationValidated) {
                destinationPolicy.validate(current, Duration.ofNanos(remaining));
            }
            destinationValidated = false;
            remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                throw new TimeoutException("Request deadline exceeded");
            }
            HttpRequest request = HttpRequest.newBuilder(current)
                    .timeout(Duration.ofNanos(remaining))
                    .header("User-Agent", properties.userAgent())
                    .header("Accept", "*/*")
                    .GET()
                    .build();
            onRequestAttempted.run();
            var future = httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream());
            HttpResponse<InputStream> response;
            try {
                response = future.get(remaining, TimeUnit.NANOSECONDS);
            } catch (InterruptedException exception) {
                future.cancel(true);
                throw exception;
            } catch (TimeoutException | ExecutionException | CancellationException exception) {
                future.cancel(true);
                throw new HttpCheckFailure(current.toString(), latestStatus, history, exception);
            }
            try (InputStream body = response.body()) {
                latestStatus = response.statusCode();
            }

            int code = latestStatus;
            if (!isRedirect(code)) {
                LinkStatus redirectError = code >= 300 && code < 400 ? LinkStatus.REDIRECT_ERROR : null;
                return new HttpCheckOutcome(current.toString(), code, history, elapsedMillis(started), redirectError,
                        redirectError == null ? null : "The server returned an unsupported or unusable redirect response.");
            }

            String location = response.headers().firstValue("Location").orElse(null);
            if (location == null || location.isBlank()) {
                history.add(new RedirectInfo(current.toString(), null, code));
                return outcome(current, code, history, started, LinkStatus.REDIRECT_ERROR,
                        "The redirect response did not include a Location header.");
            }
            URI next;
            UrlValidator.ValidatedUrl validated;
            try {
                next = current.resolve(new URI(location.trim()));
                validated = urlValidator.validate(next.toString());
                next = URI.create(validated.normalizedUrl());
            } catch (RuntimeException | java.net.URISyntaxException exception) {
                history.add(new RedirectInfo(current.toString(), location, code));
                return outcome(current, code, history, started, LinkStatus.REDIRECT_ERROR,
                        "The server supplied an invalid or unsupported redirect destination.");
            }
            history.add(new RedirectInfo(current.toString(), next.toString(), code));
            try {
                long remainingForRedirect = deadline - System.nanoTime();
                if (remainingForRedirect <= 0) {
                    throw new TimeoutException("Redirect deadline exceeded");
                }
                destinationPolicy.validate(next, Duration.ofNanos(remainingForRedirect));
                destinationValidated = true;
            } catch (UnsafeUrlException exception) {
                return outcome(next, code, history, started, LinkStatus.BLOCKED_URL,
                        "The redirect destination is blocked by the public-network safety policy.");
            } catch (DnsResolutionException exception) {
                return outcome(next, code, history, started, LinkStatus.DNS_ERROR,
                        "The redirect destination hostname could not be resolved.");
            } catch (TimeoutException exception) {
                return outcome(next, code, history, started, LinkStatus.TIMEOUT,
                        "The server did not respond within the configured timeout.");
            }
            if (history.size() > properties.maxRedirects()) {
                return outcome(current, code, history, started, LinkStatus.REDIRECT_LIMIT_EXCEEDED,
                        "The redirect limit was reached.");
            }
            if ("https".equalsIgnoreCase(current.getScheme()) && "http".equalsIgnoreCase(next.getScheme())) {
                return outcome(current, code, history, started, LinkStatus.REDIRECT_ERROR,
                        "HTTPS-to-HTTP downgrade redirects are not followed.");
            }
            if (!visited.add(validated.normalizedUrl())) {
                return outcome(next, code, history, started, LinkStatus.REDIRECT_LOOP,
                        "A redirect loop was detected.");
            }
            current = next;
        }
    }

    private HttpCheckOutcome outcome(URI current, int code, List<RedirectInfo> history, long started,
                                    LinkStatus status, String message) {
        return new HttpCheckOutcome(current.toString(), code, history, elapsedMillis(started), status, message);
    }

    private boolean isRedirect(int code) {
        return code == 301 || code == 302 || code == 303 || code == 307 || code == 308;
    }

    private long elapsedMillis(long started) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
    }

    public record HttpCheckOutcome(String finalUrl, Integer statusCode, List<RedirectInfo> redirectHistory,
                                   Long responseTimeMs, LinkStatus forcedStatus, String forcedMessage) {
        public HttpCheckOutcome {
            redirectHistory = List.copyOf(redirectHistory);
        }
    }

    public static class HttpCheckFailure extends Exception {
        private final String finalUrl;
        private final Integer statusCode;
        private final List<RedirectInfo> redirectHistory;

        public HttpCheckFailure(String finalUrl, Integer statusCode, List<RedirectInfo> redirectHistory, Throwable cause) {
            super(cause);
            this.finalUrl = finalUrl;
            this.statusCode = statusCode;
            this.redirectHistory = List.copyOf(redirectHistory);
        }

        public String finalUrl() { return finalUrl; }
        public Integer statusCode() { return statusCode; }
        public List<RedirectInfo> redirectHistory() { return redirectHistory; }
    }
}
