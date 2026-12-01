import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AI_STYLE_LABELS, AI_STYLE_ORDER, type AiStyle } from "@tracy/shared";
import { COLORS, RADIUS, themed } from "../lib/theme";
import { haptic } from "../lib/share";

export function StyleTabs({
  value,
  onChange,
  disabled,
}: {
  value: AiStyle;
  onChange: (style: AiStyle) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.wrap, disabled && { opacity: 0.55 }]}>
      {AI_STYLE_ORDER.map((s) => {
        const meta = AI_STYLE_LABELS[s];
        const active = s === value;
        return (
          <Pressable
            key={s}
            disabled={disabled}
            onPress={() => {
              haptic("light");
              onChange(s);
            }}
            style={[styles.tab, active && styles.tabActive]}
          >
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.card,
    padding: 3,
    gap: 3,
  },
  tab: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: COLORS.black,
  },
  label: {
    fontSize: 12.5,
    fontWeight: "400",
    color: COLORS.graphite,
  },
  labelActive: {
    color: COLORS.white,
    fontWeight: "500",
  },
}));
