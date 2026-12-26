package com.yuki.linkchecker.dto;

import com.yuki.linkchecker.enums.LinkStatus;
import java.util.Map;

public record LinkCheckSummary(
        int totalUrls,
        int uniqueValidUrls,
        int checkedUrls,
        int working,
        int redirected,
        int failed,
        int restricted,
        int invalid,
        int duplicates,
        int timedOut,
        int blocked,
        Map<LinkStatus, Integer> statusCounts) {
    public LinkCheckSummary {
        statusCounts = Map.copyOf(statusCounts);
    }
}
