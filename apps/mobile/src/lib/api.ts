import { Platform } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PhotoDTO } from "@tracy/shared";

const STORAGE_BASE_URL = "tracy_api_base_url";
const STORAGE_TOKEN = "kg_session_token";
const LEGACY_BASE_URLS = /^http:\/\/188\.253\.7\.38(:80)?\/?$/;

export function detectDefaultBaseUrl(): string {
  // 1. Explicit env var takes priority (e.g. EXPO_PUBLIC_API_URL=http://192.168.1.10:3000)
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, "");

  // 2. On web, reuse the same host as the dev/preview page on port 3000
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const host = window.location.hostname || "localhost";
    return `http://${host}:3000`;
  }

  // 3. On Android/iOS Expo Go, infer the dev machine LAN IP from Metro hostUri
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;
  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return `http://${host}:3000`;
    }
  }

  // 4. Android emulator reaches host localhost via 10.0.2.2
  if (Platform.OS === "android") return "http://10.0.2.2:3000";
  return "http://localhost:3000";
}

let currentBaseUrl = detectDefaultBaseUrl();
let currentToken = "";
let onUnauthorized: (() => void) | null = null;

/** Called when the server rejects the session (expired, password reset, account disabled). */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export function getApiBaseUrl(): string {
  return currentBaseUrl;
}

export function hasSession(): boolean {
  return !!currentToken;
}

export async function hydrateClientConfig(): Promise<{ baseUrl: string; signedIn: boolean }> {
  try {
    const [savedUrl, savedToken] = await Promise.all([
      AsyncStorage.getItem(STORAGE_BASE_URL),
      AsyncStorage.getItem(STORAGE_TOKEN),
    ]);
    // The demo server moved from its bare IP (HTTP) to the CDN domain; drop the old saved address.
    if (savedUrl && !LEGACY_BASE_URLS.test(savedUrl)) currentBaseUrl = savedUrl.replace(/\/$/, "");
    if (savedToken) currentToken = savedToken;
  } catch {
    /* ignore storage errors */
  }
  return { baseUrl: currentBaseUrl, signedIn: !!currentToken };
}

export async function saveApiBaseUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/$/, "") || detectDefaultBaseUrl();
  currentBaseUrl = clean;
  await AsyncStorage.setItem(STORAGE_BASE_URL, clean).catch(() => {});
  return clean;
}

export async function saveSessionToken(token: string | null): Promise<void> {
  currentToken = token || "";
  if (token) await AsyncStorage.setItem(STORAGE_TOKEN, token).catch(() => {});
  else await AsyncStorage.removeItem(STORAGE_TOKEN).catch(() => {});
}

/** Turn a server-relative path (e.g. /api/file/...) into a full URL for RN <Image> & links. */
export function resolveUrl(pathOrUrl: string | null | undefined): string {
  if (!pathOrUrl) return "";
  if (/^(https?:|data:|file:|blob:)/i.test(pathOrUrl)) return pathOrUrl;
  return `${currentBaseUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
    ...extra,
  };
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000);
  try {
    const res = await fetch(resolveUrl(path), {
      method: opts.method || (opts.body !== undefined ? "POST" : "GET"),
      headers: authHeaders(opts.body !== undefined ? { "Content-Type": "application/json" } : undefined),
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON response */
    }
    if (res.status === 401 && currentToken && !path.startsWith("/api/auth/")) onUnauthorized?.();
    if (!res.ok || (data && typeof data === "object" && "error" in data && (data as { error?: string }).error)) {
      const msg = (data as { error?: string })?.error || `请求失败（${res.status}）`;
      throw new ApiError(res.status, msg);
    }
    return data as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      throw new ApiError(408, "请求超时，请检查服务器连接");
    }
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, `无法连接服务器 (${currentBaseUrl})：${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadDataUrl(
  dataUrl: string,
  folder = "photos",
): Promise<{ ossKey: string; url: string }> {
  const res = await apiFetch<{ ossKey: string; url: string }>("/api/upload", {
    body: { dataUrl, folder },
  });
  return { ossKey: res.ossKey, url: resolveUrl(res.url) };
}

export async function fetchSamplePhotos(
  lessonId: string,
  studentId?: string | null,
  shuffle = false,
): Promise<(PhotoDTO & { studentId: string | null })[]> {
  const q = new URLSearchParams({
    lessonId,
    ...(studentId ? { studentId } : {}),
    ...(shuffle ? { shuffle: "1" } : {}),
  });
  const res = await apiFetch<{ photos: (PhotoDTO & { studentId: string | null })[] }>(
    `/api/demo/samples?${q.toString()}`,
  );
  return res.photos.map((p) => ({ ...p, url: resolveUrl(p.url) }));
}

function parseSseBuffer(
  buf: string,
  onEvent: (event: string, data: unknown) => void,
): string {
  let remaining = buf;
  let idx: number;
  while ((idx = remaining.indexOf("\n\n")) >= 0) {
    const chunk = remaining.slice(0, idx);
    remaining = remaining.slice(idx + 2);
    let event = "message";
    const dataLines: string[] = [];
    for (const line of chunk.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    const raw = dataLines.join("\n");
    try {
      onEvent(event, JSON.parse(raw));
    } catch {
      onEvent(event, raw);
    }
  }
  return remaining;
}

/**
 * POST to an SSE endpoint (/api/chat, /api/batch/generate).
 * Uses ReadableStream when available (Web / modern RN) and gracefully falls back to
 * full text parsing on older React Native fetch polyfills so Android & iOS never fail.
 */
export async function streamSSE(
  path: string,
  body: unknown,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  const res = await fetch(resolveUrl(path), {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json", Accept: "text/event-stream" }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `请求失败（${res.status}）`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, msg);
  }

  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      buf = parseSseBuffer(buf, onEvent);
    }
    if (buf.trim()) parseSseBuffer(buf + "\n\n", onEvent);
  } else {
    const fullText = await res.text();
    parseSseBuffer(fullText + "\n\n", onEvent);
  }
}
