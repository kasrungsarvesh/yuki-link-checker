package com.yuki.linkchecker.dto;

import com.yuki.linkchecker.enums.LinkStatus;
import java.util.List;

public record LinkCheckResult(
        int index,
        String originalUrl,
        String normalizedUrl,
        String finalUrl,
        LinkStatus status,
        Integer statusCode,
        String message,
        Long responseTimeMs,
        int redirectCount,
        List<RedirectInfo> redirectHistory,
        Integer duplicateOfIndex) {
    public LinkCheckResult {
        redirectHistory = redirectHistory == null ? List.of() : List.copyOf(redirectHistory);
    }
}
