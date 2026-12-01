import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ObservationCategory } from "@tracy/shared";
import { COLORS, RADIUS, themed } from "../lib/theme";
import { haptic } from "../lib/share";

export function EyfsSelector({
  categories,
  value,
  onChange,
  recommended = [],
  reasons = {},
  max = 3,
}: {
  categories: ObservationCategory[];
  value: string[];
  onChange: (ids: string[]) => void;
  recommended?: string[];
  reasons?: Record<string, string>;
  max?: number;
}) {
  const toggle = (id: string) => {
    haptic("light");
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else onChange(value.length >= max ? [...value.slice(1), id] : [...value, id]);
  };

  return (
    <View style={{ gap: 14 }}>
      {categories.map((cat) => (
        <View key={cat.id}>
          <Text style={styles.catTitle}>{cat.title}</Text>
          <View style={{ gap: 8 }}>
            {cat.items.map((it) => {
              const checked = value.includes(it.id);
              const isRec = recommended.includes(it.id);
              return (
                <Pressable
                  key={it.id}
                  onPress={() => toggle(it.id)}
                  style={[
                    styles.item,
                    checked && styles.itemChecked,
                    isRec && !checked && styles.itemRec,
                  ]}
                >
                  <View style={[styles.box, checked && styles.boxChecked]}>
                    {checked && <Ionicons name="checkmark" size={13} color={COLORS.onSignal} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemText, checked && styles.itemTextChecked]}>{it.text}</Text>
                    {isRec && reasons[it.id] ? (
                      <Text style={[styles.recText, checked && { color: COLORS.neonPulse }]}>
                        {reasons[it.id]}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  catTitle: {
    fontSize: 13,
    fontWeight: "500",
    color: COLORS.ash,
    marginBottom: 8,
  },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  itemChecked: {
    borderColor: COLORS.black,
    backgroundColor: COLORS.black,
  },
  itemRec: {
    borderStyle: "dashed",
    borderColor: COLORS.ink,
  },
  box: {
    marginTop: 2,
    width: 17,
    height: 17,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: COLORS.graphite,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: {
    backgroundColor: COLORS.neonPulse,
    borderColor: COLORS.neonPulse,
  },
  itemText: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: COLORS.ink,
  },
  itemTextChecked: {
    color: COLORS.white,
  },
  recText: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "400",
    color: COLORS.violet,
  },
}));
