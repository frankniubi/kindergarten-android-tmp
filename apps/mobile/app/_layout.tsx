import React from "react";
import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Stack } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "@/lib/context";
import { LoginScreen } from "@/components/LoginScreen";
import { COLORS } from "@/lib/theme";
import { ToastHost } from "@/components/UI";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <AuthGate>
          <RootStack />
        </AuthGate>
        <ToastHost />
      </AppProvider>
    </SafeAreaProvider>
  );
}

/** Reads the context so a theme change re-renders the stack header / background in place. */
function RootStack() {
  useApp();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.canvas },
        headerTintColor: COLORS.ink,
        headerTitleStyle: { fontWeight: "700", fontSize: 16 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: COLORS.canvas },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="record/[id]" options={{ title: "成长反馈详情", headerBackTitle: "返回" }} />
    </Stack>
  );
}

/** Shows the sign-in screen until there is a valid session. */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { signedIn } = useApp();
  if (signedIn === null) return <View style={{ flex: 1, backgroundColor: COLORS.canvas }} />;
  if (!signedIn) return <LoginScreen />;
  return <>{children}</>;
}
