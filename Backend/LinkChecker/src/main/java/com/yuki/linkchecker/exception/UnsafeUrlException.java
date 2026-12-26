package com.yuki.linkchecker.exception;

public class UnsafeUrlException extends RuntimeException {
    public UnsafeUrlException() {
        super("The destination is not permitted by the public-network safety policy.");
    }
}
