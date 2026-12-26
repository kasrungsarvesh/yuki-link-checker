package com.yuki.linkchecker.dto;

public record RedirectInfo(String fromUrl, String toUrl, Integer statusCode) {
}
