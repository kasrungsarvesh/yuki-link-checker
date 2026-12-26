package com.yuki.linkchecker.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;

import com.yuki.linkchecker.config.LinkCheckerProperties;
import com.yuki.linkchecker.enums.LinkStatus;
import com.yuki.linkchecker.util.DestinationPolicy;
import com.yuki.linkchecker.util.UrlValidator;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.doNothing;

class LinkHttpClientTest {
    private HttpServer server;
    private LinkHttpClient linkClient;

    @BeforeEach
    void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/start", exchange -> {
            exchange.getResponseHeaders().add("Location", "/final");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/final", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().write("ok".getBytes());
            exchange.close();
        });
        server.createContext("/loop-a", exchange -> redirect(exchange, "/loop-b"));
        server.createContext("/loop-b", exchange -> redirect(exchange, "/loop-a"));
        server.createContext("/missing-location", exchange -> {
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/chain/", exchange -> {
            int index = Integer.parseInt(exchange.getRequestURI().getPath().substring("/chain/".length()));
            redirect(exchange, "/chain/" + (index + 1));
        });
        server.start();
        LinkCheckerProperties properties = new LinkCheckerProperties(Duration.ofSeconds(5), Duration.ofSeconds(10),
                5, 50, 2048, 262144, 262144, List.of("http://localhost:5173"), "YukiLinkChecker/1.0");
        DestinationPolicy policy = mock(DestinationPolicy.class);
        doNothing().when(policy).validate(any(URI.class), any(Duration.class));
        linkClient = new LinkHttpClient(HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build(),
                properties, new UrlValidator(properties), policy);
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    @Test
    void followsAndRecordsRelativeRedirects() throws Exception {
        var outcome = linkClient.check(URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/start"));
        assertEquals(200, outcome.statusCode());
        assertEquals(1, outcome.redirectHistory().size());
        assertNull(outcome.forcedStatus());
        assertEquals("/final", URI.create(outcome.redirectHistory().get(0).toUrl()).getPath());
    }

    @Test
    void detectsRedirectLoops() throws Exception {
        var outcome = linkClient.check(URI.create(baseUrl() + "/loop-a"));
        assertEquals(LinkStatus.REDIRECT_LOOP, outcome.forcedStatus());
        assertEquals(2, outcome.redirectHistory().size());
    }

    @Test
    void enforcesFiveRedirectsAndHandlesMissingLocation() throws Exception {
        var limited = linkClient.check(URI.create(baseUrl() + "/chain/0"));
        assertEquals(LinkStatus.REDIRECT_LIMIT_EXCEEDED, limited.forcedStatus());
        assertEquals(6, limited.redirectHistory().size());

        var missing = linkClient.check(URI.create(baseUrl() + "/missing-location"));
        assertEquals(LinkStatus.REDIRECT_ERROR, missing.forcedStatus());
        assertNull(missing.redirectHistory().get(0).toUrl());
    }

    private String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private void redirect(com.sun.net.httpserver.HttpExchange exchange, String target) throws java.io.IOException {
        exchange.getResponseHeaders().add("Location", target);
        exchange.sendResponseHeaders(302, -1);
        exchange.close();
    }
}
