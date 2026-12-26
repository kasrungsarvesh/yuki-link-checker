package com.yuki.linkchecker.service;

import com.yuki.linkchecker.client.LinkHttpClient;
import com.yuki.linkchecker.client.LinkHttpClient.HttpCheckOutcome;
import com.yuki.linkchecker.client.LinkHttpClient.HttpCheckFailure;
import com.yuki.linkchecker.config.LinkCheckerProperties;
import com.yuki.linkchecker.dto.LinkCheckReport;
import com.yuki.linkchecker.dto.LinkCheckResult;
import com.yuki.linkchecker.dto.LinkCheckSummary;
import com.yuki.linkchecker.enums.LinkStatus;
import com.yuki.linkchecker.exception.DnsResolutionException;
import com.yuki.linkchecker.exception.UnsafeUrlException;
import com.yuki.linkchecker.util.UrlValidator;
import com.yuki.linkchecker.util.UrlValidator.UnsupportedUrlSchemeException;
import java.io.IOException;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class LinkCheckerService {
    private static final Logger logger = LoggerFactory.getLogger(LinkCheckerService.class);
    private final UrlValidator urlValidator;
    private final LinkHttpClient httpClient;
    private final LinkCheckerProperties properties;

    public LinkCheckerService(UrlValidator urlValidator, LinkHttpClient httpClient, LinkCheckerProperties properties) {
        this.urlValidator = urlValidator;
        this.httpClient = httpClient;
        this.properties = properties;
    }

    public LinkCheckReport check(List<String> input) {
        if (input == null) {
            throw new IllegalArgumentException("A URL list is required.");
        }
        List<String> entries = input.stream().filter(value -> value == null || !value.isBlank()).toList();
        if (entries.isEmpty()) {
            throw new IllegalArgumentException("At least one non-blank URL is required.");
        }
        if (entries.size() > properties.maxUrls()) {
            throw new IllegalArgumentException("A batch cannot contain more than " + properties.maxUrls() + " non-blank URLs.");
        }

        long started = System.nanoTime();
        logger.info("Link check batch started: {} entries", entries.size());
        List<LinkCheckResult> results = new ArrayList<>(entries.size());
        Map<String, Integer> firstIndexes = new LinkedHashMap<>();
        Set<String> uniqueValid = new HashSet<>();
        int checked = 0;

        for (int offset = 0; offset < entries.size(); offset++) {
            String original = entries.get(offset);
            int index = offset + 1;
            if (original == null) {
                results.add(result(index, null, null, null, LinkStatus.INVALID_URL,
                        "The URL must contain a valid HTTP or HTTPS scheme and hostname.", null, List.of(), null, null));
                continue;
            }
            String trimmed = original.trim();
            if (trimmed.length() > properties.maxUrlLength()) {
                results.add(result(index, original, null, null, LinkStatus.INVALID_URL,
                        "The URL exceeds the configured length limit.", null, List.of(), null, null));
                continue;
            }
            UrlValidator.ValidatedUrl validated;
            try {
                validated = urlValidator.validate(trimmed);
            } catch (UnsupportedUrlSchemeException exception) {
                results.add(result(index, original, null, null, LinkStatus.UNSUPPORTED_PROTOCOL,
                        "Only HTTP and HTTPS URLs are supported.", null, List.of(), null, null));
                continue;
            } catch (Exception exception) {
                results.add(result(index, original, null, null, LinkStatus.INVALID_URL,
                        "The URL must contain a valid HTTP or HTTPS scheme and hostname.", null, List.of(), null, null));
                continue;
            }
            String normalized = validated.normalizedUrl();
            if (!uniqueValid.add(normalized)) {
                results.add(result(index, original, normalized, null, LinkStatus.DUPLICATE,
                        "This URL was already processed at entry " + firstIndexes.get(normalized) + ".",
                        null, List.of(), firstIndexes.get(normalized), null));
                continue;
            }
            firstIndexes.put(normalized, index);
            boolean[] requestAttempted = {false};
            try {
                URI requestUri = URI.create(normalized);
                HttpCheckOutcome outcome = httpClient.check(requestUri, () -> requestAttempted[0] = true);
                if (requestAttempted[0]) checked++;
                LinkStatus status = outcome.forcedStatus() == null
                        ? classify(outcome.statusCode(), !outcome.redirectHistory().isEmpty()) : outcome.forcedStatus();
                String message = outcome.forcedMessage() == null ? message(status, outcome.statusCode()) : outcome.forcedMessage();
                results.add(new LinkCheckResult(index, original, normalized, outcome.finalUrl(), status,
                        outcome.statusCode(), message, outcome.responseTimeMs(), outcome.redirectHistory().size(),
                        outcome.redirectHistory(), null));
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Link checking was interrupted.", exception);
            } catch (Exception exception) {
                if (requestAttempted[0]) checked++;
                LinkStatus status = classifyException(exception);
                HttpCheckFailure failure = findFailure(exception);
                if (failure == null) {
                    results.add(result(index, original, normalized, null, status, message(status, null), null,
                            List.of(), null, null));
                } else {
                    results.add(new LinkCheckResult(index, original, normalized, failure.finalUrl(), status,
                            failure.statusCode(), message(status, failure.statusCode()), null,
                            failure.redirectHistory().size(), failure.redirectHistory(), null));
                }
            }
        }
        long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
        LinkCheckSummary summary = summarize(results, uniqueValid.size(), checked);
        logger.info("Link check batch completed: {} entries, {} unique valid URLs, {} requests, {} ms",
                results.size(), uniqueValid.size(), checked, durationMs);
        return new LinkCheckReport(Instant.now(), durationMs, summary, results);
    }

    private LinkStatus classify(Integer code, boolean redirected) {
        if (code >= 200 && code < 300) return redirected ? LinkStatus.REDIRECTED : LinkStatus.WORKING;
        if (code == 401) return LinkStatus.AUTH_REQUIRED;
        if (code == 403) return LinkStatus.ACCESS_DENIED;
        if (code == 404 || code == 410) return LinkStatus.BROKEN;
        if (code == 429) return LinkStatus.RATE_LIMITED;
        if (code >= 400 && code < 500) return LinkStatus.CLIENT_ERROR;
        if (code >= 500 && code < 600) return LinkStatus.SERVER_ERROR;
        return LinkStatus.UNKNOWN_ERROR;
    }

    private String message(LinkStatus status, Integer code) {
        return switch (status) {
            case WORKING -> "The URL is accessible and returned HTTP " + code + ".";
            case REDIRECTED -> "The URL redirected to an accessible page (HTTP " + code + ").";
            case BROKEN -> "The requested page was not found (HTTP " + code + ").";
            case AUTH_REQUIRED -> "Authentication is required to access this resource.";
            case ACCESS_DENIED -> "The server refused access. The link may still work in a browser.";
            case RATE_LIMITED -> "The server rate-limited this request.";
            case CLIENT_ERROR -> "The server returned a client error (HTTP " + code + ").";
            case SERVER_ERROR -> "The server is temporarily unavailable (HTTP " + code + ").";
            case TIMEOUT -> "The server did not respond within the configured timeout.";
            case DNS_ERROR -> "The hostname could not be resolved.";
            case CONNECTION_ERROR -> "A network connection to the destination could not be established.";
            case SSL_ERROR -> "The SSL certificate could not be verified.";
            case REDIRECT_LOOP -> "A redirect loop was detected.";
            case REDIRECT_LIMIT_EXCEEDED -> "The redirect limit was reached.";
            case REDIRECT_ERROR -> "The server returned an unusable redirect.";
            case BLOCKED_URL -> "The destination is blocked by the public-network safety policy.";
            case UNSUPPORTED_PROTOCOL -> "Only HTTP and HTTPS URLs are supported.";
            case DUPLICATE -> "This URL has already been checked in the current request.";
            case INVALID_URL -> "The URL must contain a valid HTTP or HTTPS scheme and hostname.";
            case UNKNOWN_ERROR -> "The URL could not be checked because of an unexpected network error.";
        };
    }

    private LinkStatus classifyException(Throwable cause) {
        boolean ioFailure = false;
        for (Throwable current = cause; current != null; current = current.getCause()) {
            if (current instanceof UnsafeUrlException) return LinkStatus.BLOCKED_URL;
            if (current instanceof DnsResolutionException || current instanceof UnknownHostException) return LinkStatus.DNS_ERROR;
            if (current instanceof HttpTimeoutException || current instanceof HttpConnectTimeoutException
                    || current instanceof SocketTimeoutException || current instanceof java.util.concurrent.TimeoutException
                    || current instanceof CancellationException) return LinkStatus.TIMEOUT;
            if (current instanceof SSLException) return LinkStatus.SSL_ERROR;
            if (current instanceof ConnectException || current instanceof NoRouteToHostException
                    || current instanceof java.nio.channels.UnresolvedAddressException) return LinkStatus.CONNECTION_ERROR;
            ioFailure |= current instanceof IOException;
            if (current.getCause() == current) break;
        }
        if (ioFailure) return LinkStatus.CONNECTION_ERROR;
        return LinkStatus.UNKNOWN_ERROR;
    }

    private HttpCheckFailure findFailure(Throwable cause) {
        for (Throwable current = cause; current != null; current = current.getCause()) {
            if (current instanceof HttpCheckFailure failure) return failure;
            if (current.getCause() == current) break;
        }
        return null;
    }

    private LinkCheckResult result(int index, String original, String normalized, String finalUrl, LinkStatus status,
                                   String message, Integer code, List<com.yuki.linkchecker.dto.RedirectInfo> history,
                                   Integer duplicateOf, Long responseTime) {
        return new LinkCheckResult(index, original, normalized, finalUrl, status, code, message, responseTime,
                history.size(), history, duplicateOf);
    }

    private LinkCheckSummary summarize(List<LinkCheckResult> results, int uniqueValid, int checked) {
        Map<LinkStatus, Integer> counts = new EnumMap<>(LinkStatus.class);
        int working = 0, redirected = 0, failed = 0, restricted = 0, invalid = 0, duplicates = 0, timedOut = 0, blocked = 0;
        for (LinkCheckResult result : results) {
            LinkStatus status = result.status();
            counts.merge(status, 1, Integer::sum);
            switch (status) {
                case WORKING -> working++;
                case REDIRECTED -> redirected++;
                case AUTH_REQUIRED, ACCESS_DENIED, RATE_LIMITED -> restricted++;
                case INVALID_URL, UNSUPPORTED_PROTOCOL -> invalid++;
                case DUPLICATE -> duplicates++;
                case TIMEOUT -> timedOut++;
                case BLOCKED_URL -> blocked++;
                default -> failed++;
            }
        }
        return new LinkCheckSummary(results.size(), uniqueValid, checked, working, redirected, failed, restricted,
                invalid, duplicates, timedOut, blocked, counts);
    }
}
