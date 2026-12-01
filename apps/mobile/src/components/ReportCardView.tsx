import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import {
  FEEDBACK_MODULES,
  LIFE_MODULES,
  fmtMinutes,
  moduleLabel,
  napMinutes,
  type ClassProfile,
  type DailyLog,
  type FeedbackModuleId,
  type LearningGoal,
  type LifeModuleId,
  type ObservationCategory,
  type ThemeTokens,
} from "@tracy/shared";
import { COLORS, formatDotDate, themed } from "../lib/theme";
import { resolveUrl } from "../lib/api";
import { ThemeBannerSvg } from "./ThemeBannerSvg";

export interface NativeReportData {
  orgName: string;
  orgLogoUrl?: string | null;
  studentName: string;
  recordDate: string;
  teacherName: string;
  themeTitle: string;
  themeEnSubtitle?: string | null;
  totalLessons?: number;
  lessonNumber: number;
  lessonTitle: string;
  lessonIcon?: string | null;
  photos: { url: string; caption: string }[];
  categories: ObservationCategory[];
  selectedIds: string[];
  goals: LearningGoal[];
  summaryText: string;
  teacherNote: string;
  homeExtension: string;
  showHomeExtension?: boolean;
  footerSlogan: string;
  /** class template: which blocks the card shows, in order (absent = the classic course card) */
  profile?: ClassProfile;
  dailyLog?: DailyLog;
}

const CLASSIC_MODULES: FeedbackModuleId[] = ["MOMENTS", "EYFS", "GOALS", "OVERALL", "ADVICE"];
const isLife = (m: FeedbackModuleId): m is LifeModuleId => (LIFE_MODULES as string[]).includes(m);

function Heading({ zh, en, color }: { zh: string; en: string; color: string }) {
  return (
    <View style={styles.secRow}>
      <Text style={[styles.star, { color }]}>✦</Text>
      <Text style={styles.secZh}>{zh}</Text>
      <Text style={styles.secEn}>{en}</Text>
      <View style={styles.secLine} />
    </View>
  );
}

/** Native visual replica of the class growth report for instant in-app preview. */
export function ReportCardView({ data, tokens }: { data: NativeReportData; tokens: ThemeTokens }) {
  const { primary, soft, accent } = tokens;
  const photos = data.photos.slice(0, 3);
  const modules = data.profile?.modules?.length ? data.profile.modules : CLASSIC_MODULES;
  const category = data.profile?.category || "COURSE";
  const log = data.dailyLog || {};
  const dailyRows = modules
    .filter(isLife)
    .map((id) => {
      const e = log[id] || {};
      const nap = id === "NAP" ? napMinutes(e) : null;
      const extra = [...(e.tags || []), e.note?.trim()].filter(Boolean).join(" · ");
      return { id, e, nap, extra };
    })
    .filter((r) => r.e.level || r.nap || r.extra);
  const overall = moduleLabel("OVERALL", category);
  const advice = moduleLabel("ADVICE", category);
  const showHome = modules.includes("ADVICE") && data.showHomeExtension !== false && !!data.homeExtension;
  // the life modules collapse into one 一日生活 block at the first one's position
  const blocks = modules.filter((m, i) => !isLife(m) || modules.findIndex(isLife) === i);

  return (
    <View style={styles.sheet}>
      {/* 1. Banner */}
      <View style={styles.bannerBox}>
        <ThemeBannerSvg tokens={tokens} height={116} />
        <View style={styles.bannerOverlay}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {data.orgLogoUrl ? (
              <Image source={{ uri: resolveUrl(data.orgLogoUrl) }} style={styles.orgLogo} resizeMode="contain" />
            ) : null}
            <Text style={[styles.orgLabel, { color: primary }]}>{data.orgName}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 2 }}>
            <Text style={[styles.themeTitle, { color: primary }]}>{data.themeTitle}</Text>
            {data.totalLessons ? (
              <Text style={[styles.totalLessons, { color: primary }]}>全 {data.totalLessons} 节</Text>
            ) : null}
          </View>
          {data.themeEnSubtitle ? (
            <Text style={[styles.enSub, { color: primary }]} numberOfLines={1}>
              {data.themeEnSubtitle}
            </Text>
          ) : null}
          <View style={styles.lessonPill}>
            <View style={[styles.lessonTag, { backgroundColor: primary }]}>
              <Text style={styles.lessonTagText}>
                LESSON {String(data.lessonNumber).padStart(2, "0")}
              </Text>
            </View>
            <Text style={styles.lessonName} numberOfLines={1}>
              {data.lessonIcon} {data.lessonTitle}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.inner}>
        {/* 2. Title + student bar */}
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>🌱 课堂成长反馈表</Text>
          <Text style={styles.sheetEn}>Class Growth Report</Text>
        </View>
        <View style={[styles.infoBar, { backgroundColor: soft }]}>
          {[
            ["宝宝", data.studentName],
            ["日期", formatDotDate(data.recordDate)],
            ["带课老师", data.teacherName],
          ].map(([k, v]) => (
            <View key={k} style={styles.infoPair}>
              <Text style={styles.infoK}>{k}</Text>
              <Text style={[styles.infoV, { color: primary }]} numberOfLines={1}>
                {v}
              </Text>
            </View>
          ))}
        </View>

        {blocks.map((m) => {
          if (m === "MOMENTS")
            return (
              <React.Fragment key={m}>
                <Heading zh="今天的三个成长瞬间" en="LITTLE MOMENTS" color={primary} />
                {photos.length > 0 ? (
                  <View style={styles.photoRow}>
                    {photos.map((p, i) => (
                      <View key={i} style={styles.photoCol}>
                        <Image source={{ uri: resolveUrl(p.url) }} style={styles.photoImg} />
                        <View style={styles.capRow}>
                          <View style={[styles.capNum, { backgroundColor: primary }]}>
                            <Text style={styles.capNumText}>{i + 1}</Text>
                          </View>
                          <Text style={styles.capText} numberOfLines={1}>
                            {p.caption}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={[styles.noPhoto, { backgroundColor: soft }]}>
                    <Text style={{ fontSize: 12, color: COLORS.ash }}>本节暂无照片</Text>
                  </View>
                )}
              </React.Fragment>
            );
          if (isLife(m))
            return dailyRows.length ? (
              <React.Fragment key="LIFE">
                <Heading zh="一日生活" en="DAILY CARE" color={primary} />
                <View style={styles.dailyBox}>
                  {dailyRows.map(({ id, e, nap, extra }, idx) => (
                    <View key={id} style={[styles.dailyRow, idx > 0 && styles.dailyRowBorder]}>
                      <Text style={styles.dailyName}>
                        {FEEDBACK_MODULES[id].emoji} {FEEDBACK_MODULES[id].label}
                      </Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        {e.level || nap ? (
                          <Text style={styles.dailyMain}>
                            {e.level ? <Text style={{ color: primary, fontWeight: "800" }}>{e.level}</Text> : null}
                            {nap ? `${e.level ? "　" : ""}${e.start}–${e.end} · ${fmtMinutes(nap)}` : ""}
                          </Text>
                        ) : null}
                        {extra ? <Text style={styles.dailyTags}>{extra}</Text> : null}
                      </View>
                    </View>
                  ))}
                </View>
              </React.Fragment>
            ) : null;
          if (m === "EYFS")
            return (
              <React.Fragment key={m}>
                <Heading zh="专业观察与反馈" en="EYFS" color={primary} />
                <View style={styles.eyfsBox}>
                  {data.categories.map((cat, idx) => (
                    <View key={cat.id} style={[styles.eyfsCat, idx > 0 && styles.eyfsCatBorder]}>
                      <View style={styles.eyfsCatHead}>
                        <View style={[styles.catDot, { backgroundColor: cat.color }]} />
                        <Text style={styles.eyfsCatName}>{cat.title}</Text>
                      </View>
                      <View style={{ gap: 4 }}>
                        {cat.items.map((it) => {
                          const on = data.selectedIds.includes(it.id);
                          return (
                            <View key={it.id} style={styles.eyfsItem}>
                              <View
                                style={[
                                  styles.checkBox,
                                  on ? { backgroundColor: primary, borderColor: primary } : undefined,
                                ]}
                              >
                                <Text style={styles.checkMark}>{on ? "✓" : ""}</Text>
                              </View>
                              <Text style={[styles.eyfsText, on && styles.eyfsTextOn]}>{it.text}</Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              </React.Fragment>
            );
          if (m === "GOALS")
            return data.goals.length > 0 ? (
              <React.Fragment key={m}>
                <Heading zh="本节标准化发展目标" en="LEARNING GOALS" color={primary} />
                <View style={{ gap: 6, marginBottom: 12 }}>
                  {data.goals.slice(0, 8).map((g) => (
                    <View key={g.no} style={styles.goalRow}>
                      <Text style={[styles.goalNo, { color: accent }]}>{g.no}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.goalTitle}>{g.title}</Text>
                        <Text style={styles.goalDesc}>{g.desc}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </React.Fragment>
            ) : null;
          if (m === "OVERALL")
            return (
              <React.Fragment key={m}>
                <Heading zh={overall.label} en={overall.en.toUpperCase()} color={primary} />
                <View style={[styles.noteCard, { backgroundColor: soft }]}>
                  {log.OVERALL?.level ? (
                    <Text style={[styles.overallLevel, { color: accent }]}>⭐ {log.OVERALL.level}</Text>
                  ) : null}
                  <Text style={styles.summaryText}>{data.summaryText || `（待生成${overall.label}）`}</Text>
                  {data.teacherNote ? (
                    <Text style={styles.subNote}>
                      <Text style={{ fontWeight: "800", color: primary }}>💬 老师想说　</Text>
                      {data.teacherNote}
                    </Text>
                  ) : null}
                  {showHome ? (
                    <Text style={styles.subNote}>
                      <Text style={{ fontWeight: "800", color: accent }}>🏠 {advice.label}　</Text>
                      {data.homeExtension}
                    </Text>
                  ) : null}
                </View>
              </React.Fragment>
            );
          if (m === "ADVICE" && showHome && !modules.includes("OVERALL"))
            return (
              <React.Fragment key={m}>
                <Heading zh={advice.label} en={advice.en.toUpperCase()} color={primary} />
                <View style={[styles.noteCard, { backgroundColor: soft }]}>
                  <Text style={styles.summaryText}>{data.homeExtension}</Text>
                </View>
              </React.Fragment>
            );
          return null;
        })}

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={[styles.slogan, { color: primary }]}>{data.footerSlogan}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  sheet: {
    backgroundColor: "#FFFFFF",
    borderRadius: 4,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E8ECF3",
  },
  bannerBox: {
    height: 116,
    position: "relative",
    overflow: "hidden",
  },
  bannerOverlay: {
    position: "absolute",
    inset: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  orgLogo: { height: 14, width: 56 },
  orgLabel: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.5,
    opacity: 0.75,
  },
  themeTitle: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  totalLessons: {
    fontSize: 10,
    fontWeight: "700",
    opacity: 0.7,
  },
  enSub: {
    fontSize: 10,
    fontStyle: "italic",
    opacity: 0.75,
  },
  lessonPill: {
    marginTop: 6,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderRadius: 99,
    paddingVertical: 3,
    paddingLeft: 4,
    paddingRight: 10,
  },
  lessonTag: {
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  lessonTagText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },
  lessonName: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
  },
  inner: {
    padding: 14,
  },
  sheetHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.ink,
  },
  sheetEn: {
    fontSize: 10,
    fontStyle: "italic",
    color: COLORS.ash,
  },
  infoBar: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 12,
  },
  infoPair: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  infoK: {
    fontSize: 10,
    color: COLORS.ash,
  },
  infoV: {
    fontSize: 12,
    fontWeight: "800",
  },
  secRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 7,
    marginTop: 4,
  },
  star: {
    fontSize: 12,
  },
  secZh: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.ink,
  },
  secEn: {
    fontSize: 9,
    fontStyle: "italic",
    color: COLORS.ash,
  },
  secLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#EDF0F5",
  },
  photoRow: {
    flexDirection: "row",
    gap: 7,
    marginBottom: 12,
  },
  photoCol: {
    flex: 1,
  },
  photoImg: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 10,
    backgroundColor: "#F2F4F8",
  },
  capRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 5,
  },
  capNum: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  capNumText: {
    color: "#FFFFFF",
    fontSize: 8.5,
    fontWeight: "900",
  },
  capText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.graphite,
    flexShrink: 1,
  },
  noPhoto: {
    height: 76,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  eyfsBox: {
    borderWidth: 1,
    borderColor: "#EDF0F5",
    borderRadius: 12,
    marginBottom: 12,
    overflow: "hidden",
  },
  eyfsCat: {
    padding: 9,
  },
  eyfsCatBorder: {
    borderTopWidth: 1,
    borderTopColor: "#EDF0F5",
  },
  eyfsCatHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 5,
  },
  catDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyfsCatName: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
  },
  eyfsItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  checkBox: {
    width: 13,
    height: 13,
    borderRadius: 3.5,
    borderWidth: 1.2,
    borderColor: "#DFE3EA",
    alignItems: "center",
    justifyContent: "center",
  },
  checkMark: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },
  eyfsText: {
    fontSize: 10.5,
    color: COLORS.ash,
    flex: 1,
  },
  eyfsTextOn: {
    color: COLORS.ink,
    fontWeight: "700",
  },
  goalRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
  },
  goalNo: {
    fontSize: 11.5,
    fontWeight: "900",
    width: 18,
  },
  goalTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
  },
  goalDesc: {
    fontSize: 10,
    color: COLORS.ash,
    lineHeight: 14,
  },
  dailyBox: {
    borderWidth: 1,
    borderColor: "#EDF0F5",
    borderRadius: 12,
    marginBottom: 12,
    paddingHorizontal: 10,
  },
  dailyRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 7,
  },
  dailyRowBorder: {
    borderTopWidth: 1,
    borderTopColor: "#EDF0F5",
  },
  dailyName: {
    width: 52,
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
  },
  dailyMain: {
    fontSize: 11.5,
    color: COLORS.graphite,
  },
  dailyTags: {
    fontSize: 10.5,
    color: COLORS.ash,
    lineHeight: 15,
  },
  overallLevel: {
    fontSize: 12,
    fontWeight: "800",
  },
  noteCard: {
    borderRadius: 14,
    padding: 12,
    gap: 7,
  },
  summaryText: {
    fontSize: 12.5,
    lineHeight: 20,
    color: COLORS.graphite,
  },
  subNote: {
    fontSize: 11.5,
    lineHeight: 17,
    color: COLORS.graphite,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#EDF0F5",
  },
  slogan: {
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  disclaimer: {
    fontSize: 9.5,
    color: COLORS.ash,
    marginTop: 2,
  },
}));
