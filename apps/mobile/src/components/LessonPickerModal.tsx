import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ThemeDTO } from "@tracy/shared";
import { COLORS, RADIUS, themed } from "../lib/theme";

export function LessonPickerModal({
  visible,
  onClose,
  themes,
  value,
  suggestedId,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  themes: ThemeDTO[];
  value: string | null;
  suggestedId: string | null;
  onPick: (lessonId: string) => void;
}) {
  const initialTheme = themes.find((t) => t.lessons.some((l) => l.id === value)) || themes[0];
  const [themeId, setThemeId] = useState(initialTheme?.id);
  const theme = themes.find((t) => t.id === themeId) || themes[0];
  if (!theme) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>选择课节</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.ink} />
            </Pressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {themes.map((t) => {
              const active = t.id === theme.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setThemeId(t.id)}
                  style={[styles.tab, active ? styles.tabActive : styles.tabIdle]}
                >
                  <Text style={[styles.tabText, active && { color: COLORS.white }]}>{t.title}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 28, gap: 8 }}>
            {theme.lessons.map((l) => {
              const selected = l.id === value;
              const suggested = l.id === suggestedId;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => {
                    onPick(l.id);
                    onClose();
                  }}
                  style={[styles.row, selected && styles.rowSelected]}
                >
                  <Text style={[styles.rowNum, selected && { color: COLORS.neonPulse }]}>
                    {String(l.lessonNumber).padStart(2, "0")}
                  </Text>
                  <Text style={[styles.rowTitle, selected && { color: COLORS.white }]} numberOfLines={1}>
                    {l.title}
                  </Text>
                  {suggested && (
                    <View style={styles.sugTag}>
                      <Text style={styles.sugText}>今日</Text>
                    </View>
                  )}
                  {selected && (
                    <View style={styles.check}>
                      <Ionicons name="checkmark" size={13} color={COLORS.onSignal} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet: { backgroundColor: COLORS.white, borderTopLeftRadius: RADIUS.elevated, borderTopRightRadius: RADIUS.elevated, maxHeight: "82%" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.fog,
  },
  title: { fontSize: 17, fontWeight: "600", color: COLORS.ink },
  closeBtn: { width: 32, height: 32, borderRadius: RADIUS.card, borderWidth: 1, borderColor: COLORS.fog, alignItems: "center", justifyContent: "center" },
  tabs: { paddingHorizontal: 18, paddingVertical: 12, gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: RADIUS.card, borderWidth: 1 },
  tabActive: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  tabIdle: { backgroundColor: COLORS.white, borderColor: COLORS.graphite },
  tabText: { fontSize: 13.5, fontWeight: "400", color: COLORS.ink },
  body: { paddingHorizontal: 18 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 13,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  rowSelected: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  rowNum: { fontSize: 14, fontWeight: "500", color: COLORS.ash, width: 24 },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: "400", color: COLORS.ink },
  sugTag: { backgroundColor: COLORS.skillGreen, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 2 },
  sugText: { fontSize: 11, fontWeight: "500", color: COLORS.onAccent },
  check: { width: 20, height: 20, borderRadius: 2, backgroundColor: COLORS.neonPulse, alignItems: "center", justifyContent: "center" },
}));
