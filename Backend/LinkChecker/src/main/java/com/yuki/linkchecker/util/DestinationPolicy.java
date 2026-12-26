package com.yuki.linkchecker.util;

import com.yuki.linkchecker.exception.UnsafeUrlException;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.Arrays;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;

@Component
public class DestinationPolicy implements AutoCloseable {
    private final ThreadPoolExecutor resolver = new ThreadPoolExecutor(2, 4, 30, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(32), runnable -> {
                Thread thread = new Thread(runnable, "link-check-dns");
                thread.setDaemon(true);
                return thread;
            }, new ThreadPoolExecutor.AbortPolicy());

    public void validate(URI uri, Duration timeout) throws InterruptedException, TimeoutException {
        int port = uri.getPort();
        if (port != -1 && port != 80 && port != 443) {
            throw new UnsafeUrlException();
        }
        String host = uri.getHost();
        if (host == null || host.equalsIgnoreCase("localhost") || host.endsWith(".localhost")
                || host.equalsIgnoreCase("metadata.google.internal")) {
            throw new UnsafeUrlException();
        }
        if (looksLikeNonCanonicalIp(host)) {
            throw new UnsafeUrlException();
        }
        String literal = host.startsWith("[") && host.endsWith("]")
                ? host.substring(1, host.length() - 1) : host;
        if (literal.indexOf(':') >= 0 || host.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}")) {
            try {
                InetAddress address = InetAddress.getByName(literal);
                if (isProhibited(address)) throw new UnsafeUrlException();
                return;
            } catch (UnknownHostException exception) {
                throw new UnsafeUrlException();
            }
        }
        CompletableFuture<InetAddress[]> lookup = null;
        try {
            lookup = CompletableFuture.supplyAsync(() -> {
                try {
                    return InetAddress.getAllByName(host);
                } catch (UnknownHostException exception) {
                    throw new java.util.concurrent.CompletionException(exception);
                }
            }, resolver);
            if (timeout.isZero() || timeout.isNegative()) {
                throw new TimeoutException("DNS resolution deadline exceeded");
            }
            InetAddress[] addresses = lookup.get(timeout.toNanos(), TimeUnit.NANOSECONDS);
            if (addresses.length == 0 || Arrays.stream(addresses).anyMatch(this::isProhibited)) {
                throw new UnsafeUrlException();
            }
        } catch (InterruptedException exception) {
            if (lookup != null) lookup.cancel(true);
            Thread.currentThread().interrupt();
            throw exception;
        } catch (ExecutionException exception) {
            Throwable cause = exception.getCause();
            if (cause instanceof java.util.concurrent.CompletionException && cause.getCause() != null) {
                cause = cause.getCause();
            }
            if (cause instanceof UnknownHostException) {
                throw new com.yuki.linkchecker.exception.DnsResolutionException(cause);
            }
            throw new UnsafeUrlException();
        } catch (TimeoutException exception) {
            if (lookup != null) lookup.cancel(true);
            throw exception;
        } catch (java.util.concurrent.RejectedExecutionException exception) {
            throw new TimeoutException("The bounded DNS resolver is at capacity.");
        }
    }

    private boolean looksLikeNonCanonicalIp(String host) {
        if (host.indexOf(':') >= 0) {
            return false;
        }
        if (host.matches("(?i)0x[0-9a-f]+")) {
            return true;
        }
        if (host.matches("(?i)(?:0x[0-9a-f]+|[0-9]+)(?:\\.(?:0x[0-9a-f]+|[0-9]+)){0,3}")) {
            return !host.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}") || hasAmbiguousIpv4Octet(host);
        }
        if (!host.matches("[0-9.]+")) {
            return false;
        }
        String[] octets = host.split("\\.", -1);
        if (octets.length != 4) return true;
        for (String octet : octets) {
            if (octet.isEmpty() || octet.length() > 1 && octet.startsWith("0")) return true;
            try {
                if (Integer.parseInt(octet) > 255) return true;
            } catch (NumberFormatException exception) {
                return true;
            }
        }
        return false;
    }

    private boolean hasAmbiguousIpv4Octet(String host) {
        for (String octet : host.split("\\.")) {
            if (octet.length() > 1 && octet.startsWith("0")) return true;
            try {
                if (Integer.parseInt(octet) > 255) return true;
            } catch (NumberFormatException exception) {
                return true;
            }
        }
        return false;
    }

    private boolean isProhibited(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = address.getAddress();
        if (address instanceof Inet4Address) {
            int first = bytes[0] & 0xff;
            int second = bytes[1] & 0xff;
            int third = bytes[2] & 0xff;
            return first == 0 || first >= 224 || (first == 100 && second >= 64 && second <= 127)
                    || (first == 192 && (second == 0 && (third == 0 || third == 2) || second == 168))
                    || (first == 192 && second == 88 && third == 99)
                    || (first == 198 && (second == 18 || second == 19 || second == 51 && third == 100))
                    || (first == 203 && second == 0 && third == 113);
        }
        if (address instanceof Inet6Address) {
            boolean mappedV4 = bytes.length == 16
                    && Arrays.equals(Arrays.copyOfRange(bytes, 0, 10), new byte[10])
                    && bytes[10] == (byte) 0xff && bytes[11] == (byte) 0xff;
            if (mappedV4) {
                try {
                    return isProhibited(InetAddress.getByAddress(Arrays.copyOfRange(bytes, 12, 16)));
                } catch (UnknownHostException ignored) {
                    return true;
                }
            }
            int first = bytes[0] & 0xff;
            int second = bytes[1] & 0xff;
            return (first & 0xe0) != 0x20 || (first == 0x20 && second == 0x01
                    && (bytes[2] & 0xff) == 0x0d && (bytes[3] & 0xff) == 0xb8)
                    || (first == 0x20 && second == 0x02)
                    || (first == 0x3f && second == 0xff && (bytes[2] & 0xf0) == 0);
        }
        return true;
    }

    @Override
    public void close() {
        resolver.shutdownNow();
    }
}
