import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { encodeSkin, resolveUiPrefs, type BootstrapDTO, type UiPrefs } from "@tracy/shared";
import type { Role } from "@tracy/shared";
import {
  apiFetch,
  getApiBaseUrl,
  hydrateClientConfig,
  saveApiBaseUrl,
  saveSessionToken,
  setUnauthorizedHandler,
} from "./api";
import { flushCallQueue, isNativeCallCaptureAvailable, subscribeCallCaptured } from "./call-capture";
import { applyNativeTheme, currentUiPrefs, themeVersion } from "./theme";

const STORAGE_UI_PREFS = "kg_ui_prefs";

// Resolves once the last theme change has reached the server (WebView handoffs wait on it for the kg_ui cookie).
let uiPrefsSync: Promise<unknown> = Promise.resolve();
export function uiPrefsSettled(): Promise<unknown> {
  return uiPrefsSync;
}

export type ToastKind = "success" | "error" | "info";
export interface ToastMessage {
  id: number;
  kind: ToastKind;
  text: string;
}

interface AppContextValue {
  boot: BootstrapDTO | null;
  loading: boolean;
  error: string | null;
  baseUrl: string;
  toasts: ToastMessage[];
  refresh: () => Promise<void>;
  updateBaseUrl: (url: string) => Promise<void>;
  /** null while reading saved session on launch */
  signedIn: boolean | null;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  showToast: (text: string, kind?: ToastKind) => void;
  /** personal theme; uiVersion bumps on every change so screens re-render with the new COLORS */
  uiPrefs: UiPrefs;
  uiVersion: number;
  setUiPrefs: (patch: Partial<UiPrefs>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);
let toastSeq = 0;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [boot, setBoot] = useState<BootstrapDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState(getApiBaseUrl());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [uiPrefs, setUiPrefsState] = useState<UiPrefs>(currentUiPrefs);
  const [uiVersion, setUiVersion] = useState(themeVersion);
  const uiPending = useRef(0);

  const applyUi = useCallback((raw: unknown, persist = true) => {
    if (!applyNativeTheme(resolveUiPrefs(raw))) return;
    const next = currentUiPrefs();
    setUiPrefsState(next);
    setUiVersion(themeVersion());
    if (persist) AsyncStorage.setItem(STORAGE_UI_PREFS, JSON.stringify(next)).catch(() => {});
  }, []);

  const showToast = useCallback((text: string, kind: ToastKind = "success") => {
    const id = ++toastSeq;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, kind === "error" ? 3800 : 2400);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<BootstrapDTO>("/api/bootstrap");
      // a theme change still on its way to the server wins over the bootstrap copy
      if (data.currentUser.uiPrefs && !uiPending.current) applyUi(data.currentUser.uiPrefs);
      setBoot(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [applyUi]);

  const signOutLocal = useCallback(async () => {
    await saveSessionToken(null);
    setBoot(null);
    setSignedIn(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      signOutLocal();
      showToast("登录已失效，请重新登录", "error");
    });
    return () => setUnauthorizedHandler(null);
  }, [signOutLocal, showToast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      hydrateClientConfig(),
      AsyncStorage.getItem(STORAGE_UI_PREFS).catch(() => null),
    ]).then(([{ baseUrl: url, signedIn: has }, savedUi]) => {
      if (!active) return;
      // last-used theme before the first real paint; bootstrap refreshes it from the account
      if (savedUi) {
        try {
          applyUi(JSON.parse(savedUi), false);
        } catch {
          /* ignore a corrupt cache */
        }
      }
      setBaseUrl(url);
      setSignedIn(has);
      if (has) refresh();
      else setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refresh, applyUi]);

  // Android work-phone background auto-flush: uploads any pending captured calls on mount,
  // foreground resume, and immediately when native Accessibility/SAF captures a new clip.
  // Strictly a no-op on iOS and Web.
  useEffect(() => {
    if (Platform.OS !== "android" || !signedIn || !isNativeCallCaptureAvailable()) return;
    const triggerFlush = () => {
      flushCallQueue().catch(() => {});
    };
    triggerFlush();
    const appSub = AppState.addEventListener("change", (next) => {
      if (next === "active") triggerFlush();
    });
    const captureUnsub = subscribeCallCaptured(() => {
      triggerFlush();
    });
    return () => {
      appSub.remove();
      captureUnsub();
    };
  }, [signedIn]);

  const setUiPrefs = useCallback(
    async (patch: Partial<UiPrefs>) => {
      const prev = currentUiPrefs();
      const optimistic = resolveUiPrefs({ ...prev, ...patch });
      applyUi(optimistic);
      uiPending.current += 1;
      const req = apiFetch<{ uiPrefs: UiPrefs }>("/api/me/prefs", { method: "PATCH", body: patch });
      uiPrefsSync = Promise.all([uiPrefsSync, req.catch(() => {})]);
      try {
        await req;
      } catch (e) {
        // only roll back if nothing newer was picked meanwhile
        if (encodeSkin(currentUiPrefs()) === encodeSkin(optimistic)) applyUi(prev);
        showToast(`主题未保存：${(e as Error).message}`, "error");
      } finally {
        uiPending.current -= 1;
      }
    },
    [applyUi, showToast],
  );

  const login = useCallback(
    async (phone: string, password: string) => {
      const res = await apiFetch<{ token: string; user: { id: string; role: Role } }>("/api/auth/login", {
        body: { phone: phone.trim(), password },
      });
      await saveSessionToken(res.token);
      setSignedIn(true);
      await refresh();
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    await signOutLocal();
  }, [signOutLocal]);

  const updateBaseUrl = useCallback(
    async (url: string) => {
      const clean = await saveApiBaseUrl(url);
      setBaseUrl(clean);
      await refresh();
    },
    [refresh],
  );

  return (
    <AppContext.Provider
      value={{
        boot,
        loading,
        error,
        baseUrl,
        toasts,
        refresh,
        updateBaseUrl,
        signedIn,
        login,
        logout,
        showToast,
        uiPrefs,
        uiVersion,
        setUiPrefs,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
