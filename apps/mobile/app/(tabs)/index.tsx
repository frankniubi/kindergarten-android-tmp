import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  AI_STYLE_LABELS,
  FEEDBACK_MODULES,
  LIFE_MODULES,
  STATUS_LABELS,
  fmtMinutes,
  moduleLabel,
  napMinutes,
  type AiStyle,
  type DailyEntry,
  type DailyLog,
  type LifeModuleId,
  type RecordDTO,
} from "@tracy/shared";
import { useApp } from "@/lib/context";
import { apiFetch, fetchSamplePhotos, resolveUrl } from "@/lib/api";
import { pickPhotosFromLibrary, takePhotoWithCamera, uploadPickedImage } from "@/lib/media";
import { copyToClipboard, downloadAndShareFile, haptic, openExternalUrl, shareText } from "@/lib/share";
import { COLORS, LIGHT_SHADOW, RADIUS, todayISO, themed } from "@/lib/theme";
import { Btn, ErrorBanner, Pill, SectionBand } from "@/components/UI";
import { LessonPickerModal } from "@/components/LessonPickerModal";
import { EyfsSelector } from "@/components/EyfsSelector";
import { StyleTabs } from "@/components/StyleTabs";
import { VoiceRecordButton } from "@/components/VoiceInputCard";
import { ReportCardView, type NativeReportData } from "@/components/ReportCardView";

type Who = { kind: "student"; id: string } | { kind: "guest"; name: string };

interface SlotPhoto {
  ossKey: string;
  url: string;
  caption: string;
  aiVisualDetail?: string;
  suggestedCaption?: string;
  analyzing?: boolean;
  uploading?: boolean;
}

interface CallMeta {
  model?: string;
  latencyMs?: number;
  totalMs?: number;
  mocked?: boolean;
}

const VOICE_EXAMPLES = [
  "一开始有点害羞，抓着妈妈的手不肯松开，后来跟着 Penguin Song 摇摆，还小声说了 penguin",
  "今天第一个举手当小队长，排企鹅队的时候会提醒后面的小朋友慢慢走",
];

const QUICK_TWEAKS = ["语气再温柔一点", "精简到三句话", "重点夸夸愿意分享", "加一句上周对比"];

/** "1210" → "12:10" as the 4th digit lands; ":" may also be typed. */
function typeTime(v: string): string {
  const t = v.replace(/[^\d:]/g, "").slice(0, 5);
  return /^\d{4}$/.test(t) ? `${t.slice(0, 2)}:${t.slice(2)}` : t;
}

/** "930" / "9:30" / "0930" → "09:30"; "" stays empty; null when not a time. */
function normTime(v: string): string | null {
  const t = v.trim();
  if (!t) return "";
  const m = /^(\d{1,2}):?(\d{2})$/.exec(t);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export default function QuickEntryScreen() {
  const { boot, loading, error, refresh, showToast } = useApp();
  const params = useLocalSearchParams<{ recordId?: string }>();
  const router = useRouter();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [lessonId, setLessonId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [classIdx, setClassIdx] = useState(0);
  const [who, setWho] = useState<Who | null>(null);
  const [photos, setPhotos] = useState<(SlotPhoto | null)[]>([null, null, null]);
  const [transcript, setTranscript] = useState("");
  const [recommend, setRecommend] = useState<{
    ids: string[];
    reasons: Record<string, string>;
    highlights: string[];
  } | null>(null);
  const [recommending, setRecommending] = useState(false);
  const [selectedObs, setSelectedObs] = useState<string[]>([]);
  const [style, setStyle] = useState<AiStyle>("WARM");
  const [record, setRecord] = useState<RecordDTO | null>(null);
  const [summaryText, setSummaryText] = useState("");
  const [teacherNote, setTeacherNote] = useState("");
  const [homeExtension, setHomeExtension] = useState("");
  const [showHome, setShowHome] = useState(true);
  const [meta, setMeta] = useState<CallMeta | null>(null);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState<null | "generate" | "tweak" | "publish" | "export">(null);
  const [dailyLog, setDailyLog] = useState<DailyLog>({});

  const classroom = boot?.classrooms[classIdx];
  const theme = useMemo(
    () => boot?.themes.find((t) => t.lessons.some((l) => l.id === lessonId)) || boot?.themes[0],
    [boot, lessonId],
  );
  const lesson = theme?.lessons.find((l) => l.id === lessonId) || null;
  const student =
    who?.kind === "student"
      ? boot?.classrooms.flatMap((c) => c.students).find((s) => s.id === who.id) || null
      : null;
  const kidName = who?.kind === "guest" ? who.name || "体验宝宝" : student?.displayName || "宝宝";
  // The child's class template decides the 一日生活 modules (托班); guests use the class on screen.
  const kidClass = student
    ? boot?.classrooms.find((c) => c.students.some((s) => s.id === student.id)) ||
      boot?.classrooms.find((c) => c.id === student.classroomId)
    : who?.kind === "guest"
      ? classroom
      : undefined;
  const profile = kidClass?.profile;
  const lifeModules = (profile?.modules || []).filter((m): m is LifeModuleId =>
    (LIFE_MODULES as string[]).includes(m),
  );
  const category = profile?.category || "COURSE";
  const overallLabel = moduleLabel("OVERALL", category);
  const adviceLabel = moduleLabel("ADVICE", category);
  const stepShift = lifeModules.length ? 1 : 0;

  const patchDaily = useCallback(
    (id: keyof DailyLog, patch: Partial<DailyEntry> | ((e: DailyEntry) => Partial<DailyEntry>)) => {
      setDailyLog((prev) => {
        const cur = prev[id] || {};
        const e: DailyEntry = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
        (Object.keys(e) as (keyof DailyEntry)[]).forEach((k) => {
          const v = e[k];
          if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete e[k];
        });
        const next = { ...prev };
        if (Object.keys(e).length) next[id] = e;
        else delete next[id];
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (boot && !lessonId) {
      setLessonId(boot.suggestedLessonId || boot.themes[0]?.lessons[0]?.id || null);
      if (boot.ai?.defaultAiStyle) setStyle(boot.ai.defaultAiStyle);
    }
  }, [boot, lessonId]);

  useEffect(() => {
    const rid = typeof params.recordId === "string" ? params.recordId : undefined;
    if (!rid || !boot) return;
    apiFetch<{ record: RecordDTO }>(`/api/feedback/${rid}`)
      .then(({ record: r }) => {
        setRecord(r);
        setLessonId(r.lessonId);
        setDate(r.recordDate.slice(0, 10));
        setWho(r.studentId ? { kind: "student", id: r.studentId } : { kind: "guest", name: r.guestStudentName || "" });
        const ci = boot.classrooms.findIndex((c) => c.students.some((s) => s.id === r.studentId));
        if (ci >= 0) setClassIdx(ci);
        setPhotos([0, 1, 2].map((i) => (r.photos[i] ? { ...r.photos[i], url: resolveUrl(r.photos[i].url) } : null)));
        setTranscript(r.voiceTranscript);
        setSelectedObs(r.selectedObservationIds);
        setStyle(r.aiStyle);
        setSummaryText(r.summaryText);
        setTeacherNote(r.teacherNote);
        setHomeExtension(r.homeExtension);
        setShowHome(r.showHomeExtension);
        setDailyLog(r.dailyLog || {});
      })
      .catch((e) => showToast((e as Error).message, "error"));
  }, [params.recordId, boot, showToast]);

  const setSlot = useCallback((i: number, patch: Partial<SlotPhoto> | null) => {
    setPhotos((prev) =>
      prev.map((p, j) => (j === i ? (patch === null ? null : ({ ...(p || {}), ...patch } as SlotPhoto)) : p)),
    );
  }, []);

  const analyzeSlot = useCallback(
    async (slot: number, ossKey: string) => {
      if (!lessonId) return;
      setSlot(slot, { analyzing: true });
      try {
        const res = await apiFetch<{ suggestedCaption: string; visualFact: string }>("/api/ai/photo", {
          body: { ossKey, lessonId },
        });
        setSlot(slot, {
          analyzing: false,
          suggestedCaption: res.suggestedCaption,
          aiVisualDetail: res.visualFact,
        });
      } catch {
        setSlot(slot, { analyzing: false });
      }
    },
    [lessonId, setSlot],
  );

  const uploadIntoSlots = async (picked: { localUri: string; dataUrl: string }[], startSlot: number) => {
    const free = [0, 1, 2]
      .filter((i) => i >= startSlot && !photos[i])
      .concat([0, 1, 2].filter((i) => i < startSlot && !photos[i]));
    if (!free.length) {
      showToast("每份反馈最多 3 张照片", "info");
      return;
    }
    const items = picked.slice(0, free.length);
    await Promise.all(
      items.map(async (img, idx) => {
        const slot = free[idx];
        setSlot(slot, {
          ossKey: "",
          url: img.localUri,
          caption: lesson?.captions[slot] || `成长瞬间${slot + 1}`,
          uploading: true,
        });
        try {
          const up = await uploadPickedImage(img);
          setSlot(slot, { ossKey: up.ossKey, url: up.url, uploading: false });
          analyzeSlot(slot, up.ossKey);
        } catch (e) {
          setSlot(slot, null);
          showToast((e as Error).message, "error");
        }
      }),
    );
  };

  const handleSlotPress = (slot: number) => {
    if (Platform.OS === "web") {
      pickPhotosFromLibrary(3)
        .then((imgs) => {
          if (imgs.length) void uploadIntoSlots(imgs, slot);
        })
        .catch((e) => showToast((e as Error).message, "error"));
      return;
    }
    Alert.alert("添加成长瞬间照片", "选择图片来源", [
      {
        text: "拍照",
        onPress: () =>
          takePhotoWithCamera()
            .then((img) => {
              if (img) void uploadIntoSlots([img], slot);
            })
            .catch((e) => showToast((e as Error).message, "error")),
      },
      {
        text: "从相册选择",
        onPress: () =>
          pickPhotosFromLibrary(3)
            .then((imgs) => {
              if (imgs.length) void uploadIntoSlots(imgs, slot);
            })
            .catch((e) => showToast((e as Error).message, "error")),
      },
      { text: "取消", style: "cancel" },
    ]);
  };

  const handleLoadSamples = async () => {
    if (!lessonId) return;
    try {
      const list = await fetchSamplePhotos(lessonId, who?.kind === "student" ? who.id : null);
      const next = [0, 1, 2].map((i) =>
        list[i] ? { ossKey: list[i].ossKey, url: list[i].url, caption: list[i].caption } : null,
      );
      setPhotos(next);
      showToast("已载入示例照片，正在识图…", "info");
      next.forEach((p, i) => p && analyzeSlot(i, p.ossKey));
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const runRecommend = async (text: string) => {
    if (!lessonId || text.trim().length < 4) return;
    setRecommending(true);
    try {
      const res = await apiFetch<{
        recommendedObservationIds: string[];
        observationReasons: Record<string, string>;
        extractedHighlights: string[];
      }>("/api/ai/recommend", { body: { transcript: text, lessonId } });
      setRecommend({
        ids: res.recommendedObservationIds,
        reasons: res.observationReasons,
        highlights: res.extractedHighlights,
      });
      if (res.recommendedObservationIds.length) {
        setSelectedObs(res.recommendedObservationIds.slice(0, 3));
      }
      haptic("success");
      showToast(`已自动勾选 ${res.recommendedObservationIds.length} 项观察`);
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setRecommending(false);
    }
  };

  const buildPayload = () => ({
    lessonId: lessonId!,
    studentId: who?.kind === "student" ? who.id : null,
    guestStudentName: who?.kind === "guest" ? who.name || "体验宝宝" : null,
    recordDate: new Date(`${date}T10:00:00`).toISOString(),
    photos: photos
      .filter((p): p is SlotPhoto => !!p && !!p.ossKey)
      .map((p, i) => ({
        ossKey: p.ossKey,
        caption: p.caption || lesson?.captions[i] || `成长瞬间${i + 1}`,
        aiVisualDetail: p.aiVisualDetail || "",
        order: i,
      })),
    selectedObservationIds: selectedObs,
    voiceTranscript: transcript,
    aiStyle: style,
    dailyLog,
  });

  const applyRecord = (r: RecordDTO) => {
    setRecord(r);
    setSummaryText(r.summaryText);
    setTeacherNote(r.teacherNote);
    setHomeExtension(r.homeExtension);
    setShowHome(r.showHomeExtension);
    setStyle(r.aiStyle);
    setPhotos((prev) =>
      prev.map((p, i) => (p && r.photos[i] ? { ...p, aiVisualDetail: r.photos[i].aiVisualDetail } : p)),
    );
  };

  const saveEdits = async (extra: Record<string, unknown> = {}) => {
    if (!record) return;
    const res = await apiFetch<{ record: RecordDTO }>(`/api/feedback/${record.id}`, {
      method: "PATCH",
      body: {
        summaryText,
        teacherNote,
        homeExtension,
        showHomeExtension: showHome,
        photos: buildPayload().photos,
        selectedObservationIds: selectedObs,
        dailyLog,
        ...extra,
      },
    });
    setRecord(res.record);
  };

  const handleGenerate = async (fallback = false) => {
    if (!lessonId || !who) {
      showToast("请先选择课节和宝宝", "error");
      return;
    }
    if (photos.some((p) => p?.uploading)) {
      showToast("照片上传中，请稍候", "info");
      return;
    }
    setBusy("generate");
    try {
      const payload = buildPayload();
      const saved = record
        ? await apiFetch<{ record: RecordDTO }>(`/api/feedback/${record.id}`, {
            method: "PATCH",
            body: payload,
          })
        : await apiFetch<{ record: RecordDTO }>("/api/feedback", { body: payload });
      const res = await apiFetch<{ record: RecordDTO; meta: CallMeta }>(
        `/api/feedback/${saved.record.id}/generate`,
        { body: { aiStyle: style, fallback }, timeoutMs: 120000 },
      );
      applyRecord(res.record);
      setMeta(res.meta);
      haptic("success");
      showToast(fallback ? "已从话术库填充" : "课堂反馈已生成");
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 260);
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleTweak = async (ins: string, nextStyle: AiStyle = style) => {
    if (!record) return;
    setBusy("tweak");
    try {
      await saveEdits();
      const res = await apiFetch<{ record: RecordDTO; meta: CallMeta }>(
        `/api/feedback/${record.id}/tweak`,
        { body: { instruction: ins, aiStyle: nextStyle }, timeoutMs: 90000 },
      );
      applyRecord(res.record);
      setMeta(res.meta);
      setInstruction("");
      haptic("success");
      showToast(ins ? "微调完成" : `已切换为「${AI_STYLE_LABELS[nextStyle].label}」`);
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handlePublish = async () => {
    if (!record) return;
    setBusy("publish");
    try {
      await saveEdits();
      const res = await apiFetch<{ record: RecordDTO }>(`/api/feedback/${record.id}/publish`, { body: {} });
      setRecord(res.record);
      haptic("success");
      showToast("已发布，家长链接已就绪");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async (format: "png" | "pdf") => {
    if (!record) return;
    setBusy("export");
    try {
      await saveEdits();
      const url = format === "png" ? record.pngUrl : record.pdfUrl;
      const filename = `${lesson?.title || "反馈"}_${kidName}.${format}`;
      await downloadAndShareFile(url, filename, format === "png" ? "image/png" : "application/pdf");
      showToast(format === "png" ? "高清 PNG 已就绪" : "A4 PDF 已就绪");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleNextKid = () => {
    const kids = classroom?.students || [];
    const idx = who?.kind === "student" ? kids.findIndex((k) => k.id === who.id) : -1;
    setRecord(null);
    setMeta(null);
    setPhotos([null, null, null]);
    setTranscript("");
    setRecommend(null);
    setSelectedObs([]);
    setSummaryText("");
    setTeacherNote("");
    setHomeExtension("");
    setDailyLog({});
    setWho(kids[idx + 1] ? { kind: "student", id: kids[idx + 1].id } : null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const reportData: NativeReportData | null =
    boot && theme && lesson
      ? {
          orgName: boot.org.name,
          orgLogoUrl: boot.org.logoUrl,
          studentName: kidName,
          recordDate: new Date(`${date}T10:00:00`).toISOString(),
          teacherName: record?.teacherName || boot.currentUser.displayTitle || boot.currentUser.name,
          themeTitle: theme.title,
          themeEnSubtitle: theme.enSubtitle,
          totalLessons: theme.totalLessons,
          lessonNumber: lesson.lessonNumber,
          lessonTitle: lesson.title,
          lessonIcon: lesson.iconEmoji,
          photos: photos
            .filter((p): p is SlotPhoto => !!p)
            .map((p, i) => ({ url: p.url, caption: p.caption || lesson.captions[i] || "" })),
          categories: boot.framework.categories,
          selectedIds: selectedObs,
          goals: lesson.goals,
          summaryText,
          teacherNote,
          homeExtension,
          showHomeExtension: showHome,
          footerSlogan: theme.footerSlogan || boot.org.brandSlogan,
          profile,
          dailyLog,
        }
      : null;

  const hasResult = !!summaryText;
  const published = record?.status === "PUBLISHED";
  const ready = !!lessonId && !!who;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* 56px White Sticky Navigation Bar */}
      <View style={styles.navBar}>
        {boot?.org.logoUrl ? (
          <Image source={{ uri: resolveUrl(boot.org.logoUrl) }} style={styles.brandLogo} resizeMode="contain" />
        ) : (
          <View style={styles.brandMark}>
            <Text style={styles.brandLetter}>{(boot?.org.name || "K").slice(0, 1)}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.navTitle}>
            随手记
            {boot ? <Text style={styles.navSub}>  {boot.currentUser.name}</Text> : null}
          </Text>
        </View>
      </View>

      {error ? (
        <ErrorBanner message={error} onRetry={refresh} />
      ) : loading || !boot || !theme ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.black} />
          <Text style={{ marginTop: 10, color: COLORS.ash, fontSize: 12, letterSpacing: 1 }}>
            LOADING STUDIO…
          </Text>
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
          >
            {/* MODE BLACK: Matte-black poster lesson header (hard edge, no shadows) */}
            <View style={styles.posterBand}>
              <Pressable onPress={() => setPickerOpen(true)} style={styles.posterTop}>
                <View style={styles.posterMetaRow}>
                  <Text style={styles.posterLessonTag}>
                    第 {lesson?.lessonNumber ?? 1} 课 · {theme.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.ash} />
                </View>
                <Text style={styles.posterTitle} numberOfLines={2}>
                  {lesson?.title || "选择课节"}
                </Text>

              </Pressable>

              {/* Charcoal Surface elevated strip inside Black band */}
              <View style={styles.posterBar}>
                <Ionicons name="calendar-outline" size={14} color={COLORS.neonPulse} />
                <TextInput
                  value={date}
                  onChangeText={setDate}
                  style={styles.posterDateInput}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={COLORS.ash}
                />

              </View>
            </View>

            {/* MODE WHITE: Step 1 — Edge-to-edge Student Portrait Cards */}
            <SectionBand
              step={1}
              label="STUDENT"
              title="选择宝宝"
              right={
                boot.classrooms.length > 1 ? (
                  <Pressable
                    onPress={() => {
                      setClassIdx((i) => (i + 1) % boot.classrooms.length);
                      setWho(null);
                    }}
                    style={styles.outlineMini}
                  >
                    <Text style={styles.outlineMiniText}>{classroom?.name}</Text>
                    <Ionicons name="swap-horizontal" size={13} color={COLORS.ink} />
                  </Pressable>
                ) : null
              }
            >
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.portraitStrip}>
                {classroom?.students.map((s) => {
                  const active = who?.kind === "student" && who.id === s.id;
                  const uri = resolveUrl(s.avatarUrl);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => {
                        haptic("light");
                        setWho({ kind: "student", id: s.id });
                      }}
                      style={[styles.portraitCard, active && styles.portraitCardActive]}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={styles.portraitImg} resizeMode="cover" />
                      ) : (
                        <View style={[styles.portraitImg, { backgroundColor: COLORS.charcoal, alignItems: "center", justifyContent: "center" }]}>
                          <Text style={{ color: COLORS.white, fontSize: 22, fontWeight: "700" }}>{s.displayName.slice(-1)}</Text>
                        </View>
                      )}
                      <View style={styles.portraitScrim}>
                        <Text style={styles.portraitName} numberOfLines={1}>
                          {s.displayName}
                        </Text>
                      </View>
                      {active && (
                        <View style={styles.portraitCheck}>
                          <Ionicons name="checkmark" size={12} color={COLORS.onSignal} />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => {
                    haptic("light");
                    setWho({ kind: "guest", name: "" });
                  }}
                  style={[
                    styles.guestCard,
                    who?.kind === "guest" && { backgroundColor: COLORS.black, borderColor: COLORS.black },
                  ]}
                >
                  <Ionicons
                    name="person-add-outline"
                    size={22}
                    color={who?.kind === "guest" ? COLORS.neonPulse : COLORS.ink}
                  />
                  <Text
                    style={[
                      styles.guestCardText,
                      who?.kind === "guest" && { color: COLORS.white },
                    ]}
                  >
                    体验生
                  </Text>
                </Pressable>
              </ScrollView>

              {who?.kind === "guest" && (
                <View style={styles.guestInputBox}>

                  <TextInput
                    value={who.name}
                    onChangeText={(v) => setWho({ kind: "guest", name: v })}
                    placeholder="输入体验宝宝小名，如：小橙子"
                    placeholderTextColor={COLORS.ash}
                    maxLength={10}
                    style={styles.input}
                  />
                </View>
              )}

              {student && (
                <View style={styles.tagRow}>

                  {student.ageLabel && <Pill text={student.ageLabel} />}
                  {student.tags.map((t) => (
                    <Pill key={t} text={t} tone="dark" />
                  ))}
                </View>
              )}
            </SectionBand>

            {/* Step 2 — 3 Edge-to-Edge Photos + VLM */}
            <SectionBand
              step={2}
              label="LITTLE MOMENTS"
              title="三个成长瞬间"
              right={
                <Pressable onPress={handleLoadSamples} style={styles.outlineMini}>
                  <Ionicons name="images-outline" size={13} color={COLORS.ink} />
                  <Text style={styles.outlineMiniText}>示例照片</Text>
                </Pressable>
              }
            >
              <View style={styles.photoGrid}>
                {[0, 1, 2].map((i) => {
                  const p = photos[i];
                  return (
                    <View key={i} style={{ flex: 1 }}>
                      {p ? (
                        <View style={styles.photoBox}>
                          <Image source={{ uri: p.url }} style={styles.photoImg} />
                          <View style={styles.photoNum}>
                            <Text style={styles.photoNumText}>0{i + 1}</Text>
                          </View>
                          <Pressable onPress={() => setSlot(i, null)} style={styles.photoDel}>
                            <Ionicons name="close" size={12} color={COLORS.white} />
                          </Pressable>
                          {(p.uploading || p.analyzing) && (
                            <View style={styles.photoOverlay}>
                              <ActivityIndicator size="small" color={COLORS.neonPulse} />
                              <Text style={styles.photoOverlayText}>
                                {p.uploading ? "上传" : "识图"}
                              </Text>
                            </View>
                          )}
                        </View>
                      ) : (
                        <Pressable onPress={() => handleSlotPress(i)} style={styles.photoEmpty}>
                          <Ionicons name={i === 0 ? "camera-outline" : "add"} size={22} color={COLORS.graphite} />
                          <Text style={styles.photoEmptyText}>{i === 0 ? "拍照/相册" : `0${i + 1}`}</Text>
                        </Pressable>
                      )}
                      <TextInput
                        value={p?.caption ?? ""}
                        editable={!!p}
                        onChangeText={(v) => setSlot(i, { caption: v })}
                        placeholder={lesson?.captions[i] || `瞬间${i + 1}`}
                        placeholderTextColor={COLORS.ash}
                        maxLength={12}
                        style={[styles.capInput, !p && { opacity: 0.55 }]}
                      />
                      {p?.suggestedCaption && p.suggestedCaption !== p.caption && (
                        <Pressable
                          onPress={() => {
                            haptic("light");
                            setSlot(i, { caption: p.suggestedCaption });
                          }}
                          style={styles.suggestBtn}
                        >
                          <Text style={styles.suggestText} numberOfLines={1}>
                            采纳「{p.suggestedCaption}」
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>

              {photos.some((p) => p?.aiVisualDetail) && (
                <View style={styles.visualDarkBox}>

                  {photos.map((p, i) =>
                    p?.aiVisualDetail ? (
                      <Text key={i} style={styles.visualLine}>
                        <Text style={{ color: COLORS.neonPulse, fontWeight: "700" }}>0{i + 1} </Text>
                        {p.aiVisualDetail}
                      </Text>
                    ) : null,
                  )}
                </View>
              )}
            </SectionBand>

            {/* 托班 — 一日生活 quick taps (吃饭 / 睡觉 / 玩耍 …) + overall rating */}
            {lifeModules.length > 0 && (
              <SectionBand
                step={3}
                label="DAILY CARE"
                title="一日生活"
                right={
                  Object.keys(dailyLog).length ? (
                    <Pressable onPress={() => setDailyLog({})} style={styles.outlineMini}>
                      <Text style={styles.outlineMiniText}>清空</Text>
                    </Pressable>
                  ) : null
                }
              >
                {lifeModules.map((m, idx) => {
                  const def = FEEDBACK_MODULES[m];
                  const e = dailyLog[m] || {};
                  const napM = def.timeRange ? napMinutes(e) : null;
                  return (
                    <View key={m} style={[styles.lifeRow, idx > 0 && styles.lifeRowSep]}>
                      <View style={styles.lifeHead}>
                        <Text style={styles.lifeEmoji}>{def.emoji}</Text>
                        <Text style={styles.lifeLabel}>{def.label}</Text>
                        {napM ? <Text style={styles.lifeMeta}>共 {fmtMinutes(napM)}</Text> : null}
                      </View>
                      <View style={styles.chipWrap}>
                        {def.levels?.map((lv) => {
                          const on = e.level === lv;
                          return (
                            <Pressable
                              key={lv}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: on }}
                              onPress={() => {
                                haptic("light");
                                patchDaily(m, { level: on ? undefined : lv });
                              }}
                              style={[styles.levelChip, on && styles.levelChipOn]}
                            >
                              <Text style={[styles.levelText, on && styles.levelTextOn]}>{lv}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      {def.timeRange && (
                        <View style={styles.timeRow}>
                          {(["start", "end"] as const).map((k) => (
                            <View key={k} style={styles.timeBox}>
                              <Text style={styles.timeLabel}>{k === "start" ? "入睡" : "起床"}</Text>
                              <TextInput
                                value={e[k] || ""}
                                onChangeText={(v) => patchDaily(m, { [k]: typeTime(v) })}
                                onBlur={() => {
                                  const t = normTime(e[k] || "");
                                  if (t === null) showToast("时间格式如 12:10", "info");
                                  patchDaily(m, { [k]: t || undefined });
                                }}
                                placeholder={k === "start" ? "12:10" : "14:30"}
                                placeholderTextColor={COLORS.ash}
                                keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "numeric"}
                                maxLength={5}
                                style={styles.timeInput}
                              />
                            </View>
                          ))}
                        </View>
                      )}
                      {!!def.tags?.length && (
                        <View style={styles.chipWrap}>
                          {def.tags.map((tg) => {
                            const on = !!e.tags?.includes(tg);
                            return (
                              <Pressable
                                key={tg}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: on }}
                                onPress={() => {
                                  haptic("light");
                                  patchDaily(m, (cur) => ({
                                    tags: cur.tags?.includes(tg)
                                      ? cur.tags.filter((x) => x !== tg)
                                      : [...(cur.tags || []), tg],
                                  }));
                                }}
                                style={[styles.tagChip, on && styles.tagChipOn]}
                              >
                                <Text style={[styles.tagText, on && styles.tagTextOn]}>{tg}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })}
                <View style={[styles.lifeRow, styles.lifeRowSep]}>
                  <View style={styles.lifeHead}>
                    <Text style={styles.lifeEmoji}>{FEEDBACK_MODULES.OVERALL.emoji}</Text>
                    <Text style={styles.lifeLabel}>{overallLabel.label}</Text>
                  </View>
                  <View style={styles.chipWrap}>
                    {FEEDBACK_MODULES.OVERALL.levels?.map((lv) => {
                      const on = dailyLog.OVERALL?.level === lv;
                      return (
                        <Pressable
                          key={lv}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          onPress={() => {
                            haptic("light");
                            patchDaily("OVERALL", { level: on ? undefined : lv });
                          }}
                          style={[styles.levelChip, on && styles.levelChipOn]}
                        >
                          <Text style={[styles.levelText, on && styles.levelTextOn]}>{lv}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </SectionBand>
            )}

            {/* Step 3 — Voice Note & Auto EYFS */}
            <SectionBand step={3 + stepShift} label="VOICE OBSERVATION" title="语音 / 文字快记">
              <VoiceRecordButton
                hint={`${kidName}，《${theme.title}·${lesson?.title}》`}
                onError={(m) => showToast(m, "error")}
                onTranscript={(t) => {
                  const next = transcript
                    ? `${transcript}${transcript.endsWith("。") ? "" : "。"}${t}`
                    : t;
                  setTranscript(next);
                  runRecommend(next);
                }}
              />
              <TextInput
                value={transcript}
                onChangeText={setTranscript}
                multiline
                placeholder="语音转写将显示在此；也可直接输入观察要点"
                placeholderTextColor={COLORS.ash}
                style={[styles.input, styles.textArea, { marginTop: 10 }]}
              />
              <View style={styles.exampleWrap}>
                {!transcript &&
                  VOICE_EXAMPLES.map((ex) => (
                    <Pressable
                      key={ex}
                      onPress={() => {
                        const t = `${kidName}${ex}`;
                        setTranscript(t);
                        runRecommend(t);
                      }}
                      style={styles.exampleChip}
                    >
                      <Text style={styles.exampleChipText} numberOfLines={1}>
                        示例：{ex.slice(0, 18)}…
                      </Text>
                    </Pressable>
                  ))}
                {!!transcript && (
                  <Btn
                    size="sm"
                    variant="secondary"
                    icon="checkbox-outline"
                    loading={recommending}
                    label="提炼亮点并自动勾选 EYFS"
                    onPress={() => runRecommend(transcript)}
                  />
                )}
              </View>

              {!!recommend?.highlights.length && (
                <View style={styles.hlDarkBox}>

                  {recommend.highlights.map((h) => (
                    <View key={h} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={styles.miniTick}>
                        <Ionicons name="checkmark" size={10} color={COLORS.onSignal} />
                      </View>
                      <Text style={styles.visualLine}>{h}</Text>
                    </View>
                  ))}
                </View>
              )}
            </SectionBand>

            {/* Step 4 — EYFS */}
            <SectionBand
              step={4 + stepShift}
              label="EYFS FRAMEWORK"
              title="专业观察勾选"
              right={<Pill text={`${selectedObs.length} / 3`} tone="dark" />}
            >
              <EyfsSelector
                categories={boot.framework.categories}
                value={selectedObs}
                onChange={setSelectedObs}
                recommended={recommend?.ids}
                reasons={recommend?.reasons}
              />
            </SectionBand>

            {/* Step 5 — Generated Result & Tweaks */}
            {hasResult && record && (
              <>
                <SectionBand
                  step={5 + stepShift}
                  label={overallLabel.en.toUpperCase()}
                  title={overallLabel.label}
                  right={<Pill text={STATUS_LABELS[record.status]} tone={published ? "neon" : "amber"} />}
                >
                  {meta && (
                    <Text style={styles.metaText}>
                      {meta.mocked ? "FALLBACK SCRIPT" : `${meta.model?.toUpperCase()}`}
                      {meta.totalMs ? ` · ${(meta.totalMs / 1000).toFixed(1)}S` : ""}
                      {record.narrativeAngle ? ` · ${record.narrativeAngle}` : ""}
                    </Text>
                  )}

<Text style={styles.fieldLabel}>{overallLabel.label}</Text>
                  <TextInput
                    value={summaryText}
                    onChangeText={setSummaryText}
                    onBlur={() => saveEdits()}
                    multiline
                    style={[styles.input, styles.textAreaLarge]}
                  />

<Text style={[styles.fieldLabel, { marginTop: 12 }]}>老师想说</Text>
                  <TextInput
                    value={teacherNote}
                    onChangeText={setTeacherNote}
                    onBlur={() => saveEdits()}
                    multiline
                    style={[styles.input, { minHeight: 54, textAlignVertical: "top" }]}
                  />

                  <View style={styles.homeRow}>
<Text style={styles.fieldLabel}>{adviceLabel.label}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={{ fontSize: 11, color: COLORS.ash, fontWeight: "600" }}>印在表上</Text>
                      <Switch
                        value={showHome}
                        onValueChange={(v) => {
                          setShowHome(v);
                          saveEdits({ showHomeExtension: v });
                        }}
                        trackColor={{ true: COLORS.black, false: COLORS.fog }}
                      />
                    </View>
                  </View>
                  <TextInput
                    value={homeExtension}
                    onChangeText={setHomeExtension}
                    onBlur={() => saveEdits()}
                    multiline
                    style={[
                      styles.input,
                      { minHeight: 54, textAlignVertical: "top", opacity: showHome ? 1 : 0.45 },
                    ]}
                  />

                  <View style={styles.tweakPanel}>
<Text style={styles.fieldLabel}>微调与风格</Text>
                    <StyleTabs
                      value={style}
                      disabled={busy === "tweak"}
                      onChange={(s) => {
                        setStyle(s);
                        handleTweak("", s);
                      }}
                    />
                    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                      <TextInput
                        value={instruction}
                        onChangeText={setInstruction}
                        placeholder="如：语气更柔和，夸一下自己收玩具"
                        placeholderTextColor={COLORS.ash}
                        style={[styles.input, { flex: 1, height: 40, paddingVertical: 0 }]}
                      />
                      <Btn
                        label="微调"
                        variant="dark"
                        loading={busy === "tweak"}
                        disabled={!instruction.trim()}
                        onPress={() => handleTweak(instruction)}
                      />
                    </View>
                    <View style={styles.quickTweaks}>
                      {QUICK_TWEAKS.map((t) => (
                        <Pressable
                          key={t}
                          disabled={busy === "tweak"}
                          onPress={() => handleTweak(t)}
                          style={styles.quickTweakChip}
                        >
                          <Text style={styles.quickTweakText}>{t}</Text>
                        </Pressable>
                      ))}
                      <Pressable
                        disabled={!!busy}
                        onPress={() => handleGenerate(true)}
                        style={styles.quickTweakChip}
                      >
                        <Text style={[styles.quickTweakText, { color: COLORS.violet }]}>话术库兜底</Text>
                      </Pressable>
                    </View>
                  </View>
                </SectionBand>

                {/* Preview & Export */}
                <SectionBand label="OUTPUT PREVIEW" title="成长表预览与交付">
                  {reportData && <ReportCardView data={reportData} tokens={theme.tokens} />}

                  <View style={styles.exportRow}>
                    <Btn
                      variant="secondary"
                      label="导出高清 PNG"
                      icon="image-outline"
                      loading={busy === "export"}
                      onPress={() => handleExport("png")}
                      style={{ flex: 1 }}
                    />
                    <Btn
                      variant="secondary"
                      label="导出 A4 PDF"
                      icon="document-outline"
                      loading={busy === "export"}
                      onPress={() => handleExport("pdf")}
                      style={{ flex: 1 }}
                    />
                  </View>

                  {published ? (
                    <View style={styles.pubDarkBox}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={styles.miniTick}>
                          <Ionicons name="checkmark" size={11} color={COLORS.onSignal} />
                        </View>
                        <Text style={{ color: COLORS.white, fontSize: 13.5, fontWeight: "700" }}>
                          已发布 · 家长 H5 成长卡片就绪
                        </Text>
                      </View>
                      <Text style={styles.pubUrl} selectable>
                        {record.shareUrl}
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                        <Btn
                          size="sm"
                          label="复制微信话术"
                          icon="copy-outline"
                          onPress={async () => {
                            await copyToClipboard(
                              `${kidName}家长您好，今天《${lesson?.title}》的课堂成长反馈已生成，点击查看三个成长瞬间：${record.shareUrl}`,
                            );
                            showToast("微信话术已复制");
                          }}
                        />
                        <Btn
                          size="sm"
                          variant="secondary"
                          icon="share-social-outline"
                          label="系统分享"
                          onPress={() =>
                            shareText(
                              `${kidName}的《${lesson?.title}》课堂成长反馈：${record.shareUrl}`,
                              `${kidName}的成长反馈`,
                            )
                          }
                        />
                        <Btn
                          size="sm"
                          variant="secondary"
                          icon="open-outline"
                          label="家长页"
                          onPress={() => openExternalUrl(`/c/${record.shareCode}`)}
                        />
                      </View>
                    </View>
                  ) : null}

                  <Btn
                    variant="ghost"
                    label="打开完整详情与家长留言 →"
                    onPress={() => router.push(`/record/${record.id}`)}
                    style={{ marginTop: 10 }}
                  />
                </SectionBand>
              </>
            )}
          </ScrollView>

          {/* Sticky Bottom CTA Bar — Skill Green #55DA9B primary CTA */}
          <View style={styles.bottomBar}>
            {!hasResult ? (
              <View style={{ gap: 8 }}>
                <StyleTabs value={style} onChange={setStyle} />
                <Btn
                  size="lg"
                  loading={busy === "generate"}
                  disabled={!ready}
                  label={
                    busy === "generate"
                      ? "正在识图与生成反馈…"
                      : ready
                        ? `生成 ${kidName} 的课堂反馈`
                        : "请先选择课节和宝宝"
                  }
                  onPress={() => handleGenerate(false)}
                />
              </View>
            ) : published ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn
                  size="lg"
                  variant="secondary"
                  label="复制家长链接"
                  onPress={async () => {
                    await copyToClipboard(record!.shareUrl);
                    showToast("家长链接已复制");
                  }}
                  style={{ flex: 1 }}
                />
                <Btn size="lg" label="下一个宝宝" onPress={handleNextKid} style={{ flex: 1 }} />
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn
                  size="lg"
                  variant="secondary"
                  label="重写"
                  loading={busy === "generate"}
                  onPress={() => handleGenerate(false)}
                  style={{ width: 96 }}
                />
                <Btn
                  size="lg"
                  label="确认无误 · 发布出单"
                  loading={busy === "publish"}
                  onPress={handlePublish}
                  style={{ flex: 1 }}
                />
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      )}

      {boot && (
        <LessonPickerModal
          visible={pickerOpen}
          onClose={() => setPickerOpen(false)}
          themes={boot.themes}
          value={lessonId}
          suggestedId={boot.suggestedLessonId}
          onPick={(id) => {
            setLessonId(id);
            setPhotos([null, null, null]);
            setRecord(null);
            setSummaryText("");
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.canvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  navBar: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.fog,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.card,
    backgroundColor: COLORS.black,
    alignItems: "center",
    justifyContent: "center",
  },
  brandLetter: { color: COLORS.neonPulse, fontSize: 14, fontWeight: "700" },
  brandLogo: { width: 28, height: 28, borderRadius: 4 },
  navTitle: { fontSize: 15, fontWeight: "500", color: COLORS.ink },
  navSub: { fontSize: 11, color: COLORS.ash },

  // Pure Matte Black Poster Band
  posterBand: {
    backgroundColor: COLORS.black,
  },
  posterTop: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 16,
  },
  posterMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  posterLessonTag: { fontSize: 12, fontWeight: "400", color: COLORS.neonPulse },
  posterTitle: {
    marginTop: 6,
    fontSize: 30,
    fontWeight: "700",
    lineHeight: 32,
    letterSpacing: -0.6,
    color: COLORS.white,
  },
  posterSub: {
    marginTop: 6,
    fontSize: 10.5,
    fontWeight: "500",
    letterSpacing: 1.1,
    color: COLORS.ash,
  },
  posterBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.charcoal,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  posterDateInput: { fontSize: 12.5, fontWeight: "400", color: COLORS.white, minWidth: 90, paddingVertical: 0 },
  posterCaps: {
    flex: 1,
    fontSize: 11.5,
    color: "#A3A3A3",
    textAlign: "right",
  },

  outlineMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: COLORS.graphite,
    borderRadius: RADIUS.card,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.white,
  },
  outlineMiniText: { fontSize: 12, fontWeight: "400", color: COLORS.ink },

  // Edge-to-Edge Portrait Student Cards (DESIGN.md Instructor Portrait Card)
  portraitStrip: { gap: 10, paddingVertical: 2 },
  portraitCard: {
    width: 92,
    height: 112,
    borderRadius: RADIUS.card,
    overflow: "hidden",
    backgroundColor: COLORS.black,
    position: "relative",
    ...LIGHT_SHADOW,
  },
  portraitCardActive: {
    borderWidth: 2,
    borderColor: COLORS.black,
  },
  portraitImg: { width: "100%", height: "100%" },
  portraitScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 7,
    paddingVertical: 6,
    backgroundColor: "rgba(0,0,0,0.68)",
  },
  portraitRole: {
    fontSize: 8.5,
    fontWeight: "600",
    letterSpacing: 0.9,
    color: COLORS.neonPulse,
  },
  portraitName: { fontSize: 14, fontWeight: "500", color: COLORS.white },
  portraitCheck: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 2,
    backgroundColor: COLORS.neonPulse,
    alignItems: "center",
    justifyContent: "center",
  },
  guestCard: {
    width: 82,
    height: 112,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.graphite,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  guestCardText: { fontSize: 12.5, fontWeight: "600", color: COLORS.ink },
  guestInputBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    gap: 8,
  },
  tagRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  microLabel: {
    fontSize: 10.5,
    fontWeight: "600",
    letterSpacing: 1,
    color: COLORS.ash,
  },

  // Photos
  photoGrid: { flexDirection: "row", gap: 8 },
  photoBox: {
    aspectRatio: 4 / 5,
    borderRadius: RADIUS.card,
    overflow: "hidden",
    backgroundColor: COLORS.black,
    position: "relative",
  },
  photoImg: { width: "100%", height: "100%" },
  photoNum: {
    position: "absolute",
    left: 0,
    top: 0,
    backgroundColor: COLORS.black,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  photoNumText: { color: COLORS.neonPulse, fontSize: 10, fontWeight: "700" },
  photoDel: {
    position: "absolute",
    right: 5,
    top: 5,
    width: 22,
    height: 22,
    borderRadius: 2,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.75)",
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  photoOverlayText: { color: COLORS.white, fontSize: 10, fontWeight: "600" },
  photoEmpty: {
    aspectRatio: 4 / 5,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.graphite,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  photoEmptyText: { fontSize: 11, fontWeight: "600", color: COLORS.graphite },
  capInput: { marginTop: 6, borderWidth: 1, borderColor: COLORS.fog, borderRadius: RADIUS.input, backgroundColor: COLORS.white, paddingHorizontal: 6, paddingVertical: 6, fontSize: 12, fontWeight: "400", color: COLORS.ink, textAlign: "center" },
  suggestBtn: {
    marginTop: 4,
    borderRadius: 2,
    backgroundColor: COLORS.black,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  suggestText: { fontSize: 10.5, fontWeight: "600", color: COLORS.neonPulse, textAlign: "center" },
  visualDarkBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: RADIUS.elevated,
    backgroundColor: COLORS.black,
    gap: 5,
  },
  visualHead: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1.1,
    color: COLORS.ash,
    marginBottom: 2,
  },
  visualLine: { fontSize: 12.5, lineHeight: 18, color: COLORS.white, flexShrink: 1 },

  input: {
    borderWidth: 1,
    borderColor: COLORS.fog,
    borderRadius: RADIUS.input,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  textArea: { minHeight: 78, textAlignVertical: "top", lineHeight: 21 },
  textAreaLarge: { minHeight: 112, textAlignVertical: "top", lineHeight: 22 },
  exampleWrap: { marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  exampleChip: {
    borderWidth: 1,
    borderColor: COLORS.fog,
    borderRadius: RADIUS.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.white,
  },
  exampleChipText: { fontSize: 12, color: COLORS.graphite },
  hlDarkBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: RADIUS.elevated,
    backgroundColor: COLORS.black,
    gap: 6,
  },
  miniTick: {
    width: 16,
    height: 16,
    borderRadius: 2,
    backgroundColor: COLORS.neonPulse,
    alignItems: "center",
    justifyContent: "center",
  },

  metaText: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.9,
    color: COLORS.ash,
    marginBottom: 10,
  },
  fieldLabel: { fontSize: 13, fontWeight: "400", color: COLORS.ash, marginBottom: 5 },
  homeRow: {
    marginTop: 12,
    marginBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  tweakPanel: {
    marginTop: 14,
    padding: 12,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
    gap: 10,
  },
  quickTweaks: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  quickTweakChip: {
    borderWidth: 1,
    borderColor: COLORS.fog,
    borderRadius: RADIUS.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.white,
  },
  quickTweakText: { fontSize: 12, fontWeight: "500", color: COLORS.ink },
  exportRow: { flexDirection: "row", gap: 8, marginTop: 14 },

  // 一日生活
  lifeRow: { gap: 8 },
  lifeRowSep: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: COLORS.fog },
  lifeHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  lifeEmoji: { fontSize: 16 },
  lifeLabel: { fontSize: 14, fontWeight: "600", color: COLORS.ink },
  lifeMeta: { marginLeft: "auto", fontSize: 12.5, fontWeight: "600", color: COLORS.graphite },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  levelChip: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: RADIUS.button,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  levelChipOn: { backgroundColor: COLORS.black, borderColor: COLORS.black },
  levelText: { fontSize: 13.5, color: COLORS.ink },
  levelTextOn: { color: COLORS.white, fontWeight: "600" },
  tagChip: {
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: 11,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.subtle,
  },
  tagChipOn: { backgroundColor: COLORS.skillGreen, borderColor: COLORS.skillGreen },
  tagText: { fontSize: 12.5, color: COLORS.graphite },
  tagTextOn: { color: COLORS.onAccent, fontWeight: "600" },
  timeRow: { flexDirection: "row", gap: 8 },
  timeBox: {
    height: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 10,
    borderRadius: RADIUS.input,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
  },
  timeLabel: { fontSize: 12.5, color: COLORS.ash },
  timeInput: { width: 62, height: 36, paddingVertical: 0, fontSize: 15, fontWeight: "600", color: COLORS.ink },
  pubDarkBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: RADIUS.elevated,
    backgroundColor: COLORS.black,
    gap: 9,
  },
  pubUrl: { fontSize: 12, color: "#A3A3A3" },
  reviewTip: { marginTop: 10, textAlign: "center", fontSize: 12, color: COLORS.ash },
  bottomBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.canvas,
    borderTopWidth: 1,
    borderTopColor: COLORS.fog,
  },
}));
