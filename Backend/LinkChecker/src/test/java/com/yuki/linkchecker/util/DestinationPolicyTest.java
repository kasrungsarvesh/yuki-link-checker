package com.yuki.linkchecker.util;

import static org.junit.jupiter.api.Assertions.assertThrows;

import com.yuki.linkchecker.exception.UnsafeUrlException;
import java.net.URI;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class DestinationPolicyTest {
    private final DestinationPolicy policy = new DestinationPolicy();

    @AfterEach
    void closeResolver() {
        policy.close();
    }

    @Test
    void blocksPrivateAndLoopbackDestinations() {
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://127.0.0.1/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://192.168.1.1/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://169.254.169.254/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://[::1]/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://[fe80::1]/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://[::ffff:127.0.0.1]/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://2130706433/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://127.1/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://0x7f000001/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://0177.0.0.1/"), Duration.ofSeconds(1)));
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("http://192.0.2.1/"), Duration.ofSeconds(1)));
    }

    @Test
    void blocksUnsupportedPortsBeforeDnsLookup() {
        assertThrows(UnsafeUrlException.class,
                () -> policy.validate(URI.create("https://example.com:8443/"), Duration.ofSeconds(1)));
    }
}
