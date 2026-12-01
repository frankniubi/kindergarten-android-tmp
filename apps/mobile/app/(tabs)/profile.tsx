import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  ACCENT_SWATCHES,
  ICON_SHAPE_LABELS,
  ICON_SHAPE_ORDER,
  ROLE_LABELS,
  UI_PALETTES,
  UI_STYLE_LABELS,
  UI_STYLE_ORDER,
  inkOn,
  mixHex,
  teacherModelChoices,
  type UiPrefs,
  type UiStyle,
} from "@tracy/shared";
import { useApp } from "@/lib/context";
import { apiFetch, detectDefaultBaseUrl, resolveUrl } from "@/lib/api";
import { haptic, openExternalUrl } from "@/lib/share";
import { COLORS, RADIUS, STYLE_RADIUS, themed } from "@/lib/theme";
import { Btn, SectionBand } from "@/components/UI";
import { IconTile } from "@/components/IconTile";

/** 我的：account, theme, writing model, sign-out and server address. Everything else lives in the web tabs. */
export default function ProfileScreen() {
  const router = useRouter();
  const { boot, baseUrl, updateBaseUrl, logout, showToast, refresh, uiPrefs, setUiPrefs } = useApp();
  const [modelSaving, setModelSaving] = useState<string | null>(null);
  const choices = boot?.ai.teacherModels?.length ? teacherModelChoices(boot.ai) : [];
  const currentModel = boot?.currentUser.aiModel || "";

  // Writing model from the principal's list; saved on the account, so the web tabs follow it too.
  const pickModel = async (id: string) => {
    if (id === currentModel || modelSaving !== null) return;
    setModelSaving(id);
    try {
      await apiFetch("/api/me/ai-model", { method: "PATCH", body: { model: id || null } });
      await refresh();
      haptic("success");
      showToast(`写作模型：${choices.find((c) => c.id === id)?.label}`);
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setModelSaving(null);
    }
  };
  // Personal theme: applied at once, saved on the account (web tabs + exported cards follow it).
  const pickUi = (patch: Partial<UiPrefs>) => {
    haptic("light");
    setUiPrefs(patch);
  };
  const [urlInput, setUrlInput] = useState(baseUrl);
  const [saving, setSaving] = useState(false);

  const handleSaveServer = async () => {
    setSaving(true);
    try {
      await updateBaseUrl(urlInput);
      haptic("success");
      showToast("服务器连接正常");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>我的</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {boot && (
          <View style={styles.darkBand}>
            <Text style={styles.darkName}>{boot.currentUser.displayTitle || boot.currentUser.name}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
              {boot.org.logoUrl ? <Image source={{ uri: resolveUrl(boot.org.logoUrl) }} style={styles.orgLogo} resizeMode="contain" /> : null}
              <Text style={styles.darkRole}>
                {boot.org.name} · {ROLE_LABELS[boot.currentUser.role]}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 18 }}>
              <Btn label="退出登录" variant="secondary" icon="log-out-outline" onPress={() => logout()} />
              <Btn label="在浏览器打开" variant="dark" icon="open-outline" onPress={() => openExternalUrl("/")} />
            </View>
          </View>
        )}

        <SectionBand title="工作手机同步">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="通话监听与自动同步"
            onPress={() => {
              haptic("light");
              router.push("/call-sync" as never);
            }}
            style={({ pressed }) => [styles.entryCard, pressed && { opacity: 0.85 }]}
          >
            <IconTile size={38} bg={COLORS.black}>
              <Ionicons name="call-outline" size={18} color={COLORS.neonPulse} />
            </IconTile>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.entryTitle}>通话监听与自动同步 · 电话/微信/企微</Text>
              <Text style={styles.entryHint}>
                配置 Android 无障碍、系统录音目录与自动上传队列
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.ash} />
          </Pressable>
        </SectionBand>

        <SectionBand title="主题外观" label="APPEARANCE">
          <View style={styles.styleRow}>
            {UI_STYLE_ORDER.map((s) => {
              const on = uiPrefs.style === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => !on && pickUi({ style: s })}
                  style={[styles.styleCard, on && styles.optOn]}
                >
                  <StylePreview uiStyle={s} prefs={uiPrefs} />
                  <Text style={styles.styleName}>{UI_STYLE_LABELS[s].label}</Text>
                  <Text style={styles.styleHint} numberOfLines={2}>
                    {UI_STYLE_LABELS[s].hint}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.subLabel}>图标形状</Text>
          <View style={styles.shapeRow}>
            {ICON_SHAPE_ORDER.map((sh) => {
              const on = uiPrefs.iconShape === sh;
              return (
                <Pressable
                  key={sh}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => !on && pickUi({ iconShape: sh })}
                  style={[styles.shapeOpt, on && styles.optOn]}
                >
                  <IconTile size={28} shape={sh} bg={on ? COLORS.black : COLORS.subtle}>
                    <Ionicons name="star" size={13} color={on ? COLORS.neonPulse : COLORS.graphite} />
                  </IconTile>
                  <Text style={[styles.shapeText, on && styles.shapeTextOn]}>{ICON_SHAPE_LABELS[sh]}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.subLabel}>主题色</Text>
          <View style={styles.swatchRow}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: !uiPrefs.accent }}
              onPress={() => uiPrefs.accent && pickUi({ accent: null })}
              style={[styles.followChip, !uiPrefs.accent && styles.followChipOn]}
            >
              <View style={[styles.followDot, { backgroundColor: UI_PALETTES[uiPrefs.style].accent }]} />
              <Text style={[styles.followText, !uiPrefs.accent && { color: COLORS.white }]}>跟随风格</Text>
            </Pressable>
            {ACCENT_SWATCHES.map((hex) => {
              const on = uiPrefs.accent?.toUpperCase() === hex.toUpperCase();
              return (
                <Pressable
                  key={hex}
                  accessibilityRole="radio"
                  accessibilityLabel={`主题色 ${hex}`}
                  accessibilityState={{ checked: on }}
                  onPress={() => !on && pickUi({ accent: hex })}
                  style={[styles.swatchRing, on && { borderColor: COLORS.ink }]}
                >
                  <View style={[styles.swatch, { backgroundColor: hex }]}>
                    {on && <Ionicons name="checkmark" size={15} color={inkOn(hex)} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.caption}>导出的反馈卡和成长报告也会用你的主题</Text>
        </SectionBand>

        {choices.length > 1 && (
          <SectionBand title="AI 写作模型">
            <View style={styles.chips}>
              {choices.map((c) => {
                const on = c.id === currentModel;
                return (
                  <Pressable
                    key={c.id || "default"}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    disabled={modelSaving !== null}
                    onPress={() => pickModel(c.id)}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{modelSaving === c.id ? "切换中…" : c.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </SectionBand>
        )}

        <SectionBand title="服务器地址">
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://kindergarten.mcbar.cc"
            placeholderTextColor={COLORS.ash}
            style={styles.input}
          />
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <Btn label="保存并连接" loading={saving} onPress={handleSaveServer} style={{ flex: 1 }} />
            <Btn label="默认" variant="secondary" onPress={() => setUrlInput(detectDefaultBaseUrl())} />
          </View>
        </SectionBand>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Tiny mock-up of a style: its canvas, a white card with a line, an accent pill and an icon tile. */
function StylePreview({ uiStyle, prefs }: { uiStyle: UiStyle; prefs: UiPrefs }) {
  const pal = UI_PALETTES[uiStyle];
  const r = STYLE_RADIUS[uiStyle];
  const accent = prefs.accent || pal.accent;
  return (
    <View style={[styles.preview, { backgroundColor: pal.canvas, borderColor: pal.line, borderRadius: r.card }]}>
      <View style={[styles.previewCard, { borderColor: pal.line, borderRadius: r.card }]}>
        <IconTile size={16} shape={prefs.iconShape} uiStyle={uiStyle} bg={pal.night}>
          <View
            style={[styles.previewDot, { backgroundColor: prefs.accent ? mixHex(prefs.accent, "#FFFFFF", 0.25) : pal.signal }]}
          />
        </IconTile>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={[styles.previewLine, { width: "80%", backgroundColor: pal.ink }]} />
          <View style={[styles.previewLine, { backgroundColor: pal.line }]} />
        </View>
      </View>
      <View style={[styles.previewPill, { backgroundColor: accent, borderRadius: r.pill }]}>
        <View style={[styles.previewLine, { width: 16, backgroundColor: inkOn(accent) }]} />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.canvas },
  topBar: { height: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.fog },
  topTitle: { fontSize: 17, fontWeight: "600", color: COLORS.ink },
  darkBand: { backgroundColor: COLORS.black, paddingHorizontal: 16, paddingVertical: 20 },
  darkName: { fontSize: 26, fontWeight: "700", color: COLORS.white, letterSpacing: -0.4 },
  darkRole: { fontSize: 13, color: COLORS.neonPulse, fontWeight: "400" },
  entryCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  entryTitle: { fontSize: 14.5, fontWeight: "600", color: COLORS.ink },
  entryHint: { fontSize: 12, color: COLORS.ash },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { height: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: RADIUS.input, borderWidth: 1, borderColor: COLORS.fog, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  chipText: { fontSize: 14, color: COLORS.ink },
  chipTextOn: { color: COLORS.white },
  styleRow: { flexDirection: "row", gap: 8 },
  styleCard: {
    flex: 1,
    padding: 7,
    gap: 3,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  optOn: { borderColor: COLORS.ink, borderWidth: 2 },
  preview: { height: 62, borderWidth: 1, padding: 6, justifyContent: "space-between", marginBottom: 4 },
  previewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    padding: 4,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
  },
  previewDot: { width: 5, height: 5, borderRadius: 3 },
  previewLine: { height: 3, borderRadius: 2, width: "100%" },
  previewPill: { alignSelf: "flex-start", height: 12, paddingHorizontal: 7, justifyContent: "center" },
  styleName: { fontSize: 14, fontWeight: "600", color: COLORS.ink },
  styleHint: { fontSize: 11, lineHeight: 15, color: COLORS.ash },
  subLabel: { fontSize: 13, color: COLORS.ash, marginTop: 16, marginBottom: 8 },
  shapeRow: { flexDirection: "row", gap: 8 },
  shapeOpt: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  shapeText: { fontSize: 13, color: COLORS.graphite },
  shapeTextOn: { color: COLORS.ink, fontWeight: "600" },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  followChip: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  followChipOn: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  followDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)" },
  followText: { fontSize: 13, color: COLORS.ink },
  swatchRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  swatch: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  caption: { marginTop: 12, fontSize: 12, color: COLORS.ash },
  orgLogo: { height: 20, width: 64, backgroundColor: COLORS.white, borderRadius: 2 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.fog,
    borderRadius: RADIUS.input,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.ink,
  },
}));
