import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { STATUS_LABELS, type RecordDTO } from "@tracy/shared";
import { useApp } from "@/lib/context";
import { apiFetch } from "@/lib/api";
import { copyToClipboard, downloadAndShareFile, haptic, openExternalUrl, shareText } from "@/lib/share";
import { COLORS, RADIUS, formatShortMD, themed } from "@/lib/theme";
import { Btn, Pill, SectionBand } from "@/components/UI";
import { ReportCardView, type NativeReportData } from "@/components/ReportCardView";

interface Interaction {
  id: string;
  parentNickname: string | null;
  liked: boolean;
  commentText: string | null;
  teacherReply: string | null;
  createdAt: string;
}

export default function RecordDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { boot, showToast } = useApp();
  const router = useRouter();

  const [record, setRecord] = useState<RecordDTO | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ record: RecordDTO; interactions: Interaction[] }>(`/api/feedback/${id}`);
      setRecord(res.record);
      setInteractions(res.interactions || []);
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePublish = async () => {
    if (!record) return;
    setBusy("publish");
    try {
      const res = await apiFetch<{ record: RecordDTO }>(`/api/feedback/${record.id}/publish`, { body: {} });
      setRecord(res.record);
      haptic("success");
      showToast("已发布，家长链接生效");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleReply = async (interactionId: string) => {
    const reply = (replyDrafts[interactionId] || "").trim();
    if (!reply) return;
    setBusy(`reply:${interactionId}`);
    try {
      await apiFetch(`/api/interactions/${interactionId}/reply`, { body: { reply } });
      setReplyDrafts((prev) => ({ ...prev, [interactionId]: "" }));
      haptic("success");
      showToast("已回复家长留言");
      await load();
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  if (loading || !record || !boot) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.black} />
      </View>
    );
  }

  const theme = boot.themes.find((t) => t.id === record.themeId) || boot.themes[0];
  const lesson = theme?.lessons.find((l) => l.id === record.lessonId);
  const comments = interactions.filter((i) => i.commentText);
  const published = record.status === "PUBLISHED";

  const reportData: NativeReportData = {
    orgName: boot.org.name,
    orgLogoUrl: boot.org.logoUrl,
    studentName: record.studentName,
    recordDate: record.recordDate,
    teacherName: record.teacherName,
    themeTitle: record.themeTitle,
    themeEnSubtitle: theme?.enSubtitle,
    totalLessons: theme?.totalLessons,
    lessonNumber: record.lessonNumber,
    lessonTitle: record.lessonTitle,
    lessonIcon: record.lessonIcon,
    photos: record.photos.map((p) => ({ url: p.url, caption: p.caption })),
    categories: boot.framework.categories,
    selectedIds: record.selectedObservationIds,
    goals: lesson?.goals || [],
    summaryText: record.summaryText,
    teacherNote: record.teacherNote,
    homeExtension: record.homeExtension,
    showHomeExtension: record.showHomeExtension,
    footerSlogan: theme?.footerSlogan || boot.org.brandSlogan,
    profile: record.profile,
    dailyLog: record.dailyLog,
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: 36 }}>
      {/* MODE BLACK Header & Metrics */}
      <View style={styles.darkBand}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={styles.darkCaps}>
            第 {record.lessonNumber} 课 · {record.themeTitle}
          </Text>
          <Pill text={STATUS_LABELS[record.status]} tone={published ? "neon" : "amber"} />
        </View>
        <Text style={styles.darkTitle}>
          {record.studentName} ·《{record.lessonTitle}》
        </Text>

        <View style={styles.metricRow}>
          {[
            [record.viewCount, "浏览"],
            [record.likeCount, "赞"],
            [record.commentCount, "留言"],
            [record.diversityScore ? `${record.diversityScore}%` : "—", "差异度"],
          ].map(([v, k]) => (
            <View key={k as string} style={styles.metricTile}>
              <Text style={styles.metricVal}>{v}</Text>
              <Text style={styles.metricKey}>{k}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Actions Band */}
      <SectionBand label="EXPORT & SHARE" title="导出与分发">
        <View style={styles.btnGrid}>
          {!published && (
            <Btn label="确认发布出单" loading={busy === "publish"} onPress={handlePublish} style={{ flex: 1 }} />
          )}
          <Btn
            variant={published ? "primary" : "secondary"}
            label="导出高清 PNG"
            loading={busy === "png"}
            onPress={async () => {
              setBusy("png");
              try {
                await downloadAndShareFile(
                  record.pngUrl,
                  `${record.lessonTitle}_${record.studentName}.png`,
                  "image/png",
                );
                showToast("高清 PNG 已就绪");
              } catch (e) {
                showToast((e as Error).message, "error");
              } finally {
                setBusy(null);
              }
            }}
            style={{ flex: 1 }}
          />
          <Btn
            variant="secondary"
            label="导出 A4 PDF"
            loading={busy === "pdf"}
            onPress={async () => {
              setBusy("pdf");
              try {
                await downloadAndShareFile(
                  record.pdfUrl,
                  `${record.lessonTitle}_${record.studentName}.pdf`,
                  "application/pdf",
                );
                showToast("A4 PDF 已就绪");
              } catch (e) {
                showToast((e as Error).message, "error");
              } finally {
                setBusy(null);
              }
            }}
            style={{ flex: 1 }}
          />
        </View>

        <View style={styles.btnGrid}>
          {published && (
            <>
              <Btn
                size="sm"
                variant="secondary"
                label="复制家长链接"
                onPress={async () => {
                  await copyToClipboard(record.shareUrl);
                  showToast("家长链接已复制");
                }}
              />
              <Btn
                size="sm"
                variant="secondary"
                label="分享微信话术"
                onPress={() =>
                  shareText(
                    `${record.studentName}家长您好，今天《${record.lessonTitle}》的成长反馈已生成，点击查看：${record.shareUrl}`,
                    `${record.studentName}的成长反馈`,
                  )
                }
              />
              <Btn
                size="sm"
                variant="ghost"
                label="打开家长 H5 →"
                onPress={() => openExternalUrl(`/c/${record.shareCode}`)}
              />
            </>
          )}
          <Btn
            size="sm"
            variant="ghost"
            label="编辑内容"
            onPress={() => router.push({ pathname: "/(tabs)", params: { recordId: record.id } })}
          />
        </View>
      </SectionBand>

      {/* Printable Report Sheet Preview */}
      <SectionBand label="CLASS GROWTH REPORT" title="课堂成长反馈表">
        <ReportCardView data={reportData} tokens={record.tokens} />
      </SectionBand>

      {/* Parent Comments & Teacher Reply */}
      <SectionBand label="PARENT INTERACTION" title="家园互动留言">
        {comments.length === 0 ? (
          <Text style={{ fontSize: 13.5, color: COLORS.ash }}>
            暂无家长留言，家长在 H5 成长卡片点赞留言后会实时同步到这里。
          </Text>
        ) : (
          <View style={{ gap: 12 }}>
            {comments.map((c) => (
              <View key={c.id} style={styles.commentBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={styles.commentNick}>{c.parentNickname || "家长"}</Text>
                  <Text style={styles.commentDate}>{formatShortMD(c.createdAt)}</Text>
                </View>
                <Text style={styles.commentText}>{c.commentText}</Text>
                {c.teacherReply ? (
                  <View style={styles.replyDark}>
<Text style={styles.replyLabel}>老师回复</Text>
                    <Text style={styles.replyText}>{c.teacherReply}</Text>
                  </View>
                ) : (
                  <View style={styles.replyRow}>
                    <TextInput
                      value={replyDrafts[c.id] || ""}
                      onChangeText={(v) => setReplyDrafts((prev) => ({ ...prev, [c.id]: v }))}
                      placeholder="暖心回复家长…"
                      placeholderTextColor={COLORS.ash}
                      style={styles.replyInput}
                    />
                    <Btn
                      size="sm"
                      label="回复"
                      loading={busy === `reply:${c.id}`}
                      onPress={() => handleReply(c.id)}
                    />
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </SectionBand>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.canvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.canvas },
  darkBand: { backgroundColor: COLORS.black, padding: 18 },
  darkCaps: { fontSize: 12, fontWeight: "400", color: "#A3A3A3" },
  darkTitle: { fontSize: 26, fontWeight: "700", color: COLORS.white, marginTop: 6, letterSpacing: -0.4 },
  metricRow: { flexDirection: "row", gap: 8, marginTop: 16 },
  metricTile: { flex: 1, backgroundColor: COLORS.charcoal, borderRadius: RADIUS.elevated, padding: 10 },
  metricVal: { fontSize: 20, fontWeight: "700", color: COLORS.white },
  metricKey: { fontSize: 11, fontWeight: "400", color: "#A3A3A3", marginTop: 3 },
  btnGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  commentBox: {
    padding: 12,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: COLORS.fog,
    gap: 6,
  },
  commentNick: { fontSize: 13.5, fontWeight: "500", color: COLORS.ink },
  commentDate: { fontSize: 11, color: COLORS.ash },
  commentText: { fontSize: 14, color: COLORS.graphite, lineHeight: 21 },
  replyDark: {
    marginTop: 4,
    padding: 10,
    borderRadius: RADIUS.card,
    backgroundColor: COLORS.black,
    gap: 3,
  },
  replyLabel: { fontSize: 11.5, fontWeight: "400", color: COLORS.neonPulse },
  replyText: { fontSize: 13, color: COLORS.white, lineHeight: 19 },
  replyRow: { flexDirection: "row", gap: 8, marginTop: 6, alignItems: "center" },
  replyInput: {
    flex: 1,
    height: 36,
    borderRadius: RADIUS.input,
    borderWidth: 1,
    borderColor: COLORS.fog,
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    fontSize: 13.5,
    color: COLORS.ink,
  },
}));
