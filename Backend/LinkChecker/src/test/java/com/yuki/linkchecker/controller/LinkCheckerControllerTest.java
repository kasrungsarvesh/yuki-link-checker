package com.yuki.linkchecker.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class LinkCheckerControllerTest {
    @Autowired private MockMvc mockMvc;

    @Test
    void healthReportsUp() throws Exception {
        mockMvc.perform(get("/api/v1/links/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.application").value("yuki-link-checker"));
    }

    @Test
    void allowsProductionAndLocalOriginsForApiRequests() throws Exception {
        mockMvc.perform(get("/api/v1/links/health")
                        .header("Origin", "https://yuki-link-checker.vercel.app"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "https://yuki-link-checker.vercel.app"));

        mockMvc.perform(get("/api/v1/links/health").header("Origin", "http://localhost:5173"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }

    @Test
    void rejectsUnconfiguredOrigin() throws Exception {
        mockMvc.perform(get("/api/v1/links/health").header("Origin", "https://untrusted.example"))
                .andExpect(status().isForbidden());
    }

    @Test
    void answersAllowedCorsPreflightForPostAndRequiredHeaders() throws Exception {
        mockMvc.perform(options("/api/v1/links/check")
                        .header("Origin", "https://yuki-link-checker.vercel.app")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "Content-Type,Accept"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "https://yuki-link-checker.vercel.app"))
                .andExpect(header().string("Access-Control-Allow-Methods", org.hamcrest.Matchers.containsString("POST")))
                .andExpect(header().string("Access-Control-Allow-Headers", org.hamcrest.Matchers.containsString("Content-Type")))
                .andExpect(header().string("Access-Control-Allow-Headers", org.hamcrest.Matchers.containsString("Accept")));
    }

    @Test
    void rejectsCorsPreflightFromUnconfiguredOrigin() throws Exception {
        mockMvc.perform(options("/api/v1/links/check")
                        .header("Origin", "https://untrusted.example")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }

    @Test
    void acceptsJsonPlainTextAndTxtFiles() throws Exception {
        mockMvc.perform(post("/api/v1/links/check").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"urls\":[\"invalid-url\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("INVALID_URL"));

        mockMvc.perform(post("/api/v1/links/check/text").contentType(MediaType.TEXT_PLAIN).content("invalid-url\r\n"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.invalid").value(1));

        MockMultipartFile file = new MockMultipartFile("file", "urls.txt", "text/plain", "invalid-url".getBytes());
        mockMvc.perform(multipart("/api/v1/links/check/file").file(file))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("INVALID_URL"));
    }

    @Test
    void rejectsBlankBatchWithStructuredError() throws Exception {
        mockMvc.perform(post("/api/v1/links/check/text").contentType(MediaType.TEXT_PLAIN).content(" \r\n "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("At least one non-blank URL is required."));
    }

    @Test
    void rejectsEmptyJsonBatchUnsupportedFileAndOversizedText() throws Exception {
        mockMvc.perform(post("/api/v1/links/check").contentType(MediaType.APPLICATION_JSON).content("{\"urls\":[]}"))
                .andExpect(status().isBadRequest());

        MockMultipartFile file = new MockMultipartFile("file", "urls.csv", "text/csv", "invalid-url".getBytes());
        mockMvc.perform(multipart("/api/v1/links/check/file").file(file))
                .andExpect(status().isUnsupportedMediaType());

        mockMvc.perform(post("/api/v1/links/check/text").contentType(MediaType.TEXT_PLAIN)
                        .content("x".repeat(262145)))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void returnsStructuredErrorsForMalformedAndIncompleteRequests() throws Exception {
        mockMvc.perform(post("/api/v1/links/check").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
        mockMvc.perform(post("/api/v1/links/check").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/v1/links/check/file"))
                .andExpect(status().isBadRequest());

        MockMultipartFile empty = new MockMultipartFile("file", "empty.txt", "text/plain", new byte[0]);
        mockMvc.perform(multipart("/api/v1/links/check/file").file(empty))
                .andExpect(status().isBadRequest());
        MockMultipartFile invalidUtf8 = new MockMultipartFile("file", "invalid.txt", "text/plain",
                new byte[] {(byte) 0xc3, 0x28});
        mockMvc.perform(multipart("/api/v1/links/check/file").file(invalidUtf8))
                .andExpect(status().isBadRequest());
        MockMultipartFile oversized = new MockMultipartFile("file", "large.txt", "text/plain", new byte[262145]);
        mockMvc.perform(multipart("/api/v1/links/check/file").file(oversized))
                .andExpect(status().isPayloadTooLarge());
        mockMvc.perform(get("/api/v1/links/check"))
                .andExpect(status().isMethodNotAllowed());
    }
}
