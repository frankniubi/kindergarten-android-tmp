import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useIsFocused } from "expo-router";
import { WebView, type WebViewProps } from "react-native-webview";
import { uiPrefsSettled, useApp } from "@/lib/context";
import { apiFetch } from "@/lib/api";
import { COLORS, themed } from "@/lib/theme";
import { ErrorBanner } from "./UI";

// react-native-webview's class typings don't line up with React 19's JSX types; use its declared props.
const WV = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;

/**
 * A tab that shows a page of the web app, signed in as the app's account.
 * The app trades its Bearer session for a 60-second handoff link; the web sets its own cookie.
 */
export function WebTab({ path }: { path: string }) {
  const { baseUrl, boot, uiVersion } = useApp();
  const focused = useIsFocused();
  const loadedKey = useRef("");
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const ref = useRef<WebView>(null);
  const uid = boot?.currentUser.id;

  const load = useCallback(async () => {
    setError(null);
    setSrc(null);
    try {
      await uiPrefsSettled(); // the handoff sets the kg_ui theme cookie from the saved prefs
      const r = await apiFetch<{ url: string }>("/api/auth/handoff", { body: { next: path, embed: true } });
      setSrc(baseUrl + r.url);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [baseUrl, path]);

  // A theme change re-does the handoff (new kg_ui cookie) — when the tab is next on screen.
  useEffect(() => {
    const key = `${uid}|${baseUrl}|${uiVersion}`;
    if (!uid || key === loadedKey.current || (loadedKey.current && !focused)) return;
    loadedKey.current = key;
    load();
  }, [load, uid, baseUrl, uiVersion, focused]);

  // Android hardware back walks the web history before leaving the tab.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!canGoBack) return false;
        ref.current?.goBack();
        return true;
      });
      return () => sub.remove();
    }, [canGoBack]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {error ? (
        <View style={{ padding: 16 }}>
          <ErrorBanner message={error} onRetry={load} />
        </View>
      ) : !src ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.ink} />
        </View>
      ) : Platform.OS === "web" ? (
        <iframe src={src} style={{ flex: 1, width: "100%", height: "100%", border: 0 }} title={path} />
      ) : (
        <WV
          ref={ref}
          source={{ uri: src }}
          style={styles.web}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          setSupportMultipleWindows={false}
          allowsBackForwardNavigationGestures
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="grant"
          pullToRefreshEnabled
          onNavigationStateChange={(s) => setCanGoBack(s.canGoBack)}
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <ActivityIndicator color={COLORS.ink} />
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.canvas },
  web: { flex: 1, backgroundColor: COLORS.canvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.canvas },
}));
