package com.yuki.linkchecker.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.yuki.linkchecker.client.LinkHttpClient;
import com.yuki.linkchecker.client.LinkHttpClient.HttpCheckOutcome;
import com.yuki.linkchecker.config.LinkCheckerProperties;
import com.yuki.linkchecker.dto.RedirectInfo;
import com.yuki.linkchecker.enums.LinkStatus;
import com.yuki.linkchecker.util.UrlValidator;
import java.net.URI;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CompletionException;
import java.net.UnknownHostException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class LinkCheckerServiceTest {
    @Mock private LinkHttpClient httpClient;
    private LinkCheckerService service;

    @BeforeEach
    void setUp() {
        LinkCheckerProperties properties = new LinkCheckerProperties(Duration.ofSeconds(5), Duration.ofSeconds(10),
                5, 50, 2048, 262144, 262144, List.of("http://localhost:5173"), "YukiLinkChecker/1.0");
        service = new LinkCheckerService(new UrlValidator(properties), httpClient, properties);
    }

    @Test
    void detectsNormalizedDuplicatesAndPreservesOrder() throws Exception {
        when(httpClient.check(any(URI.class), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            return new HttpCheckOutcome("https://example.com/", 200,
                    List.<RedirectInfo>of(), 12L, null, null);
        });

        var report = service.check(List.of("https://example.com", "HTTPS://EXAMPLE.COM:443/#fragment", "invalid"));

        assertEquals(List.of(LinkStatus.WORKING, LinkStatus.DUPLICATE, LinkStatus.INVALID_URL),
                report.results().stream().map(result -> result.status()).toList());
        assertEquals(1, report.results().get(1).duplicateOfIndex());
        assertEquals(1, report.summary().checkedUrls());
        assertEquals(1, report.summary().duplicates());
        assertEquals(report.summary().totalUrls(), report.summary().working() + report.summary().redirected()
                + report.summary().failed() + report.summary().restricted() + report.summary().invalid()
                + report.summary().duplicates() + report.summary().timedOut() + report.summary().blocked());
        verify(httpClient, times(1)).check(any(URI.class), any(Runnable.class));
    }

    @Test
    void classifies404AndContinuesAfterInvalidInput() throws Exception {
        when(httpClient.check(any(URI.class), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            return new HttpCheckOutcome("https://example.org/missing", 404,
                    List.<RedirectInfo>of(), 8L, null, null);
        });

        var report = service.check(Arrays.asList("https://example.org/missing", null, "https://example.org/missing"));

        assertEquals(LinkStatus.BROKEN, report.results().get(0).status());
        assertEquals(LinkStatus.INVALID_URL, report.results().get(1).status());
        assertEquals(LinkStatus.DUPLICATE, report.results().get(2).status());
        assertEquals(1, report.summary().failed());
    }

    @ParameterizedTest
    @CsvSource({"204,WORKING", "401,AUTH_REQUIRED", "403,ACCESS_DENIED", "404,BROKEN",
            "410,BROKEN", "429,RATE_LIMITED", "500,SERVER_ERROR", "503,SERVER_ERROR"})
    void classifiesHttpResponses(int code, LinkStatus expected) throws Exception {
        when(httpClient.check(any(URI.class), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            return new HttpCheckOutcome("https://example.org/path", code, List.of(), 5L, null, null);
        });

        var report = service.check(List.of("https://example.org/path"));

        assertEquals(expected, report.results().get(0).status());
    }

    @Test
    void classifiesSuccessfulRedirectSeparately() throws Exception {
        when(httpClient.check(any(URI.class), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            return new HttpCheckOutcome("https://example.org/final", 200,
                    List.of(new RedirectInfo("https://example.org/", "https://example.org/final", 301)), 9L, null, null);
        });

        var report = service.check(List.of("https://example.org/"));

        assertEquals(LinkStatus.REDIRECTED, report.results().get(0).status());
        assertEquals(1, report.results().get(0).redirectCount());
    }

    @Test
    void mapsDnsFailureAndContinues() throws Exception {
        when(httpClient.check(any(URI.class), any(Runnable.class))).thenAnswer(invocation -> {
            invocation.<Runnable>getArgument(1).run();
            throw new CompletionException(new UnknownHostException("internal detail"));
        });

        var report = service.check(List.of("https://not-found.example/", "invalid"));

        assertEquals(LinkStatus.DNS_ERROR, report.results().get(0).status());
        assertEquals(LinkStatus.INVALID_URL, report.results().get(1).status());
        assertEquals(1, report.summary().checkedUrls());
    }

    @Test
    void rejectsBatchesOverConfiguredLimit() {
        assertThrows(IllegalArgumentException.class,
                () -> service.check(java.util.Collections.nCopies(51, "invalid")));
    }
}
