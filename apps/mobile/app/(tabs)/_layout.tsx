import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { mixHex } from "@tracy/shared";
import { COLORS, themed } from "@/lib/theme";
import { useApp } from "@/lib/context";
import { IconTile } from "@/components/IconTile";

const TAB_ITEMS: Record<
  string,
  { label: string; href: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }
> = {
  index: { label: "随手记", href: "/(tabs)", icon: "create-outline", activeIcon: "create" },
  chat: { label: "对话入库", href: "/(tabs)/chat", icon: "chatbox-outline", activeIcon: "chatbox" },
  reports: { label: "成长报告", href: "/(tabs)/reports", icon: "albums-outline", activeIcon: "albums" },
  admin: { label: "后台", href: "/(tabs)/admin", icon: "grid-outline", activeIcon: "grid" },
  profile: { label: "我的", href: "/(tabs)/profile", icon: "person-outline", activeIcon: "person" },
};

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { boot } = useApp();
  const tint = mixHex(COLORS.skillGreen, "#FFFFFF", 0.78);
  // 后台 tab only for 园长 / 教研（带课老师与招生顾问不可见）
  const showAdmin = !!boot && (boot.currentUser.role === "ADMIN" || boot.currentUser.role === "CURRICULUM_LEAD");
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ state }) => (
        <View style={[styles.bar, { paddingBottom: Math.max(8, insets.bottom) }]}>
          {state.routes.map((route, idx) => {
            const meta = TAB_ITEMS[route.name];
            if (!meta || (route.name === "admin" && !showAdmin)) return null;
            const focused = state.index === idx;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityLabel={meta.label}
                accessibilityState={{ selected: focused }}
                onPress={() => {
                  if (!focused) router.navigate(meta.href as never);
                }}
                style={styles.item}
              >
                {focused ? (
                  <IconTile size={30} bg={tint}>
                    <Ionicons name={meta.activeIcon} size={18} color={COLORS.ink} />
                  </IconTile>
                ) : (
                  <View style={styles.iconSlot}>
                    <Ionicons name={meta.icon} size={20} color={COLORS.ash} />
                  </View>
                )}
                <Text style={[styles.label, focused && styles.labelActive]}>{meta.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    >
      <Tabs.Screen name="index" options={{ title: "随手记" }} />
      <Tabs.Screen name="chat" options={{ title: "对话入库" }} />
      <Tabs.Screen name="reports" options={{ title: "成长报告" }} />
      <Tabs.Screen name="admin" options={{ title: "后台" }} />
      <Tabs.Screen name="profile" options={{ title: "我的" }} />
    </Tabs>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: COLORS.canvas,
    borderTopWidth: 1,
    borderTopColor: COLORS.fog,
    paddingTop: 6,
  },
  iconSlot: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  label: {
    fontSize: 11,
    fontWeight: "400",
    color: COLORS.ash,
  },
  labelActive: {
    fontWeight: "500",
    color: COLORS.ink,
  },
}));
