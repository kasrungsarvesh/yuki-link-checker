import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL ?? "";
export const apiClient = axios.create({
  baseURL,
  timeout: 120000,
  headers: { Accept: "application/json" },
});

export const linkCheckerService = {
  async getHealth(options = {}) {
    return (await apiClient.get("/api/v1/links/health", options)).data;
  },
  async checkUrls(urls, options = {}) {
    return (await apiClient.post("/api/v1/links/check", { urls }, options))
      .data;
  },
  async checkText(text, options = {}) {
    return (
      await apiClient.post("/api/v1/links/check/text", text, {
        ...options,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          ...options.headers,
        },
      })
    ).data;
  },
  async checkFile(file, options = {}) {
    const body = new FormData();
    body.append("file", file);
    return (await apiClient.post("/api/v1/links/check/file", body, options))
      .data;
  },
};
