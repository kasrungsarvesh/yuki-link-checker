package com.yuki.linkchecker.dto;

import java.time.Instant;
import java.util.List;

public record LinkCheckReport(Instant generatedAt, long totalDurationMs, LinkCheckSummary summary,
                              List<LinkCheckResult> results) {
    public LinkCheckReport {
        results = List.copyOf(results);
    }
}
