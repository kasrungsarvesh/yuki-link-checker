package com.yuki.linkchecker.util;

import com.yuki.linkchecker.config.LinkCheckerProperties;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import org.springframework.stereotype.Component;

@Component
public class UrlValidator {
    private final LinkCheckerProperties properties;

    public UrlValidator(LinkCheckerProperties properties) {
        this.properties = properties;
    }

    public ValidatedUrl validate(String input) throws URISyntaxException {
        if (input == null) {
            throw new URISyntaxException("", "URL is missing");
        }
        String value = input.trim();
        if (value.isEmpty() || value.length() > properties.maxUrlLength()) {
            throw new URISyntaxException(value, "URL is empty or exceeds the configured length limit");
        }
        URI uri = new URI(value);
        String scheme = uri.getScheme();
        if (scheme == null) {
            throw new URISyntaxException(value, "An explicit HTTP or HTTPS scheme is required");
        }
        if (!(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))) {
            throw new UnsupportedUrlSchemeException();
        }
        String host = uri.getHost();
        String rawAuthority = uri.getRawAuthority();
        if (host == null || host.isBlank() || rawAuthority == null || rawAuthority.endsWith(":")
                || rawAuthority.indexOf('%') >= 0 || uri.getRawUserInfo() != null || uri.isOpaque()) {
            throw new URISyntaxException(value, "URL must have an unambiguous host and no credentials");
        }
        if (uri.getPort() > 65535 || uri.getPort() == 0) {
            throw new URISyntaxException(value, "Invalid port");
        }
        String lowerScheme = scheme.toLowerCase(Locale.ROOT);
        String lowerHost = host.toLowerCase(Locale.ROOT);
        String authorityHost = lowerHost.indexOf(':') >= 0
                ? (lowerHost.startsWith("[") ? lowerHost : "[" + lowerHost + "]") : lowerHost;
        int port = uri.getPort();
        boolean defaultPort = (lowerScheme.equals("http") && port == 80)
                || (lowerScheme.equals("https") && port == 443);
        String authority = authorityHost + (port < 0 || defaultPort ? "" : ":" + port);
        String path = uri.getRawPath();
        if (path == null || path.isEmpty()) {
            path = "/";
        }
        StringBuilder normalized = new StringBuilder(lowerScheme).append("://").append(authority).append(path);
        if (uri.getRawQuery() != null) {
            normalized.append('?').append(uri.getRawQuery());
        }
        return new ValidatedUrl(uri, normalized.toString());
    }

    public record ValidatedUrl(URI uri, String normalizedUrl) { }

    public static final class UnsupportedUrlSchemeException extends RuntimeException { }
}
