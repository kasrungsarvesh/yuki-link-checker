package com.yuki.linkchecker.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.yuki.linkchecker.config.LinkCheckerProperties;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class UrlValidatorTest {
    private UrlValidator validator;

    @BeforeEach
    void setUp() {
        LinkCheckerProperties properties = new LinkCheckerProperties(Duration.ofSeconds(5), Duration.ofSeconds(10),
                5, 50, 2048, 262144, 262144, List.of("http://localhost:5173"), "YukiLinkChecker/1.0");
        validator = new UrlValidator(properties);
    }

    @Test
    void normalizesAuthorityAndDropsFragmentWithoutChangingPathOrQuery() throws Exception {
        var validated = validator.validate(" HTTPS://Example.COM:443/Case?b=2&a=1#part ");
        assertEquals("https://example.com/Case?b=2&a=1", validated.normalizedUrl());
    }

    @Test
    void requiresExplicitSupportedSchemeAndHost() {
        assertThrows(Exception.class, () -> validator.validate("example.com"));
        assertThrows(UrlValidator.UnsupportedUrlSchemeException.class,
                () -> validator.validate("ftp://example.com"));
        assertThrows(Exception.class, () -> validator.validate("https://"));
    }

    @Test
    void rejectsCredentialsAndSpaces() {
        assertThrows(Exception.class, () -> validator.validate("https://user:pass@example.com"));
        assertThrows(Exception.class, () -> validator.validate("https://exa mple.com"));
    }
}
