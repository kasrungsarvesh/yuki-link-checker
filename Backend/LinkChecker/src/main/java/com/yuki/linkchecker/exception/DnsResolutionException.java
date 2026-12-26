package com.yuki.linkchecker.exception;

public class DnsResolutionException extends RuntimeException {
    public DnsResolutionException(Throwable cause) {
        super("Destination hostname could not be resolved.", cause);
    }
}
