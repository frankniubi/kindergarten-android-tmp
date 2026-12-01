import React from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, LIGHT_SHADOW, RADIUS, themed } from "../lib/theme";
import { resolveUrl } from "../lib/api";
import { useApp } from "../lib/context";
import { IconTile, shapeRadius } from "./IconTile";

/** Clean studio band — title + optional right control only, no decorative eyebrow labels. */
export function SectionBand({
  step,
  title,
  right,
  dark,
  children,
  style,
}: {
  step?: number;
  title: string;
  label?: string;
  right?: React.ReactNode;
  dark?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.band,
        dark ? { backgroundColor: COLORS.black, borderBottomColor: COLORS.charcoal } : null,
        style,
      ]}
    >
      <View style={styles.bandHead}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {step !== undefined && (
            <IconTile size={22} bg={dark ? COLORS.charcoal : COLORS.black}>
              <Text style={styles.stepNum}>{step}</Text>
            </IconTile>
          )}
          <Text style={[styles.bandTitle, dark && { color: COLORS.white }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {right ? <View style={{ marginLeft: 8 }}>{right}</View> : null}
      </View>
      {children}
    </View>
  );
}

type BtnVariant = "primary" | "secondary" | "dark" | "ghost" | "danger" | "soft";

export function Btn({
  label,
  onPress,
  variant = "primary",
  size = "md",
  loading,
  disabled,
  icon,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: BtnVariant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  const palette: Record<BtnVariant, { bg: string; fg: string; border?: string; weight: "400" | "500" | "600" }> = {
    primary: { bg: COLORS.skillGreen, fg: COLORS.onAccent, weight: "600" },
    secondary: { bg: COLORS.white, fg: COLORS.ink, border: COLORS.graphite, weight: "400" },
    dark: { bg: COLORS.black, fg: COLORS.white, weight: "500" },
    soft: { bg: COLORS.subtle, fg: COLORS.ink, border: COLORS.fog, weight: "400" },
    danger: { bg: COLORS.danger, fg: COLORS.white, weight: "500" },
    ghost: { bg: "transparent", fg: COLORS.violet, weight: "400" },
  };
  const p = palette[variant];
  const height = size === "sm" ? 34 : size === "lg" ? 46 : 40;
  const fontSize = size === "sm" ? 13 : size === "lg" ? 15 : 14;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.btn,
        {
          height,
          backgroundColor: p.bg,
          borderWidth: p.border ? 1 : 0,
          borderColor: p.border,
          paddingHorizontal: variant === "ghost" ? 6 : size === "sm" ? 12 : 16,
          opacity: isDisabled ? 0.42 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={p.fg} />
      ) : icon ? (
        <Ionicons name={icon} size={size === "sm" ? 14 : 16} color={p.fg} />
      ) : null}
      <Text style={{ color: p.fg, fontSize, fontWeight: p.weight }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Pill({
  text,
  tone = "light",
}: {
  text: string;
  tone?: "light" | "dark" | "neon" | "amber" | "violet";
}) {
  const map = {
    light: { bg: COLORS.subtle, fg: COLORS.graphite, border: COLORS.fog },
    dark: { bg: COLORS.black, fg: COLORS.white, border: COLORS.black },
    neon: { bg: COLORS.black, fg: COLORS.neonPulse, border: COLORS.black },
    amber: { bg: "#FFF7DB", fg: "#7A5700", border: "#F6B60B" },
    violet: { bg: "#F4EEFF", fg: COLORS.violet, border: "#DFCFFF" },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg, borderColor: map.border }]}>
      <Text style={[styles.pillText, { color: map.fg }]}>{text}</Text>
    </View>
  );
}

export function PortraitAvatar({
  src,
  name,
  size = 44,
  active,
}: {
  src?: string | null;
  name: string;
  size?: number;
  active?: boolean;
}) {
  const uri = resolveUrl(src);
  return (
    <View
      style={[
        styles.avatarBox,
        {
          width: size,
          height: size,
          borderRadius: shapeRadius(size),
          borderWidth: active ? 2 : 1,
          borderColor: active ? COLORS.black : COLORS.fog,
        },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
      ) : (
        <Text style={{ fontSize: size * 0.4, fontWeight: "500", color: COLORS.white }}>
          {(name || "宝").slice(-1)}
        </Text>
      )}
    </View>
  );
}

export function ToastHost() {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <View pointerEvents="none" style={styles.toastHost}>
      {toasts.map((t) => (
        <View key={t.id} style={styles.toastItem}>
          {t.kind === "success" ? (
            <IconTile size={17} bg={COLORS.neonPulse}>
              <Ionicons name="checkmark" size={12} color={COLORS.onSignal} />
            </IconTile>
          ) : (
            <Ionicons
              name={t.kind === "error" ? "alert-circle" : "information-circle"}
              size={16}
              color={t.kind === "error" ? COLORS.danger : COLORS.cyan}
            />
          )}
          <Text style={styles.toastText}>{t.text}</Text>
        </View>
      ))}
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errBox}>
      <Text style={styles.errTitle}>无法连接到后端服务</Text>
      <Text style={styles.errMsg}>{message}</Text>
      {onRetry && <Btn label="重试" onPress={onRetry} style={{ marginTop: 14 }} />}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  band: {
    backgroundColor: COLORS.canvas,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.fog,
  },
  bandHead: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  stepNum: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.neonPulse,
  },
  bandTitle: {
    fontSize: 16,
    fontWeight: "500",
    color: COLORS.ink,
  },
  btn: {
    borderRadius: RADIUS.button,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: "400",
  },
  avatarBox: {
    overflow: "hidden",
    backgroundColor: COLORS.black,
    alignItems: "center",
    justifyContent: "center",
  },
  toastHost: {
    position: "absolute",
    top: 52,
    left: 16,
    right: 16,
    zIndex: 999,
    alignItems: "center",
    gap: 8,
  },
  toastItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: COLORS.black,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.card,
    maxWidth: 360,
    ...LIGHT_SHADOW,
  },
  toastText: {
    color: COLORS.white,
    fontSize: 13.5,
    fontWeight: "400",
    flexShrink: 1,
  },
  errBox: {
    margin: 16,
    padding: 20,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
  },
  errTitle: { fontSize: 16, fontWeight: "500", color: COLORS.ink },
  errMsg: { marginTop: 6, fontSize: 13, color: COLORS.danger },
}));
