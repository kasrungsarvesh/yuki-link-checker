package com.yuki.linkchecker.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties(prefix = "link-checker")
public record LinkCheckerProperties(
        @NotNull Duration connectTimeout,
        @NotNull Duration requestTimeout,
        @Min(0) @Max(5) int maxRedirects,
        @Min(1) @Max(50) int maxUrls,
        @Min(1) @Max(2048) int maxUrlLength,
        @Positive int maxInputBytes,
        @Positive int maxFileBytes,
        @NotEmpty List<String> allowedOrigins,
        @NotNull String userAgent) {
    public LinkCheckerProperties {
        if (connectTimeout == null || connectTimeout.isZero() || connectTimeout.isNegative()
                || requestTimeout == null || requestTimeout.isZero() || requestTimeout.isNegative()
                || connectTimeout.compareTo(requestTimeout) > 0) {
            throw new IllegalArgumentException("Timeouts must be positive and connection timeout cannot exceed request timeout.");
        }
        if (userAgent == null || userAgent.isBlank()) {
            throw new IllegalArgumentException("A User-Agent value is required.");
        }
        if (allowedOrigins == null || allowedOrigins.isEmpty()
                || allowedOrigins.stream().anyMatch(origin -> origin == null || origin.isBlank() || origin.equals("*"))) {
            throw new IllegalArgumentException("At least one explicit non-wildcard CORS origin is required.");
        }
        allowedOrigins = List.copyOf(allowedOrigins);
    }
}
