package com.yuki.linkchecker.dto;

import java.util.List;

public record LinkCheckRequest(List<String> urls) {
}
