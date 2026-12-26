package com.yuki.linkchecker.controller;

import com.yuki.linkchecker.config.LinkCheckerProperties;
import com.yuki.linkchecker.dto.LinkCheckReport;
import com.yuki.linkchecker.dto.LinkCheckRequest;
import com.yuki.linkchecker.exception.ApiRequestException;
import com.yuki.linkchecker.service.LinkCheckerService;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/links")
public class LinkCheckerController {
    private final LinkCheckerService service;
    private final LinkCheckerProperties properties;

    public LinkCheckerController(LinkCheckerService service, LinkCheckerProperties properties) {
        this.service = service;
        this.properties = properties;
    }

    @PostMapping(path = "/check", consumes = MediaType.APPLICATION_JSON_VALUE)
    public LinkCheckReport checkJson(@RequestBody LinkCheckRequest request) {
        if (request == null || request.urls() == null) {
            throw new ApiRequestException(HttpStatus.BAD_REQUEST, "A URL list is required.");
        }
        return service.check(request.urls());
    }

    @PostMapping(path = "/check/text", consumes = MediaType.TEXT_PLAIN_VALUE)
    public LinkCheckReport checkText(@RequestBody String text) {
        if (text == null || text.getBytes(StandardCharsets.UTF_8).length > properties.maxInputBytes()) {
            throw new ApiRequestException(HttpStatus.PAYLOAD_TOO_LARGE, "Text input exceeds the configured size limit.");
        }
        return service.check(Arrays.asList(text.split("\\R", -1)));
    }

    @PostMapping(path = "/check/file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public LinkCheckReport checkFile(@RequestPart("file") MultipartFile file) {
        if (file.isEmpty()) {
            throw new ApiRequestException(HttpStatus.BAD_REQUEST, "The uploaded file is empty.");
        }
        String filename = file.getOriginalFilename();
        if (filename == null || !filename.toLowerCase(Locale.ROOT).endsWith(".txt")) {
            throw new ApiRequestException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only .txt files are supported.");
        }
        if (file.getSize() > properties.maxFileBytes()) {
            throw new ApiRequestException(HttpStatus.PAYLOAD_TOO_LARGE, "The uploaded file exceeds the configured size limit.");
        }
        try {
            byte[] bytes = file.getBytes();
            String text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
            if (!text.isEmpty() && text.charAt(0) == '\ufeff') {
                text = text.substring(1);
            }
            return service.check(Arrays.asList(text.split("\\R", -1)));
        } catch (CharacterCodingException exception) {
            throw new ApiRequestException(HttpStatus.BAD_REQUEST, "The uploaded file must contain valid UTF-8 text.");
        } catch (IOException exception) {
            throw new ApiRequestException(HttpStatus.BAD_REQUEST, "The uploaded file could not be read.");
        }
    }

    @org.springframework.web.bind.annotation.GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "UP", "application", "yuki-link-checker");
    }
}
