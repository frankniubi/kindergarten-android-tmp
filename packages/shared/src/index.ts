// Shared types & constants for Tracy Works.
// Consumed by the Next.js web app; framework-free so a future Taro mini-program can reuse it.

export type Role = "ADMIN" | "CURRICULUM_LEAD" | "TEACHER" | "SALES";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "园长 / 管理员",
  CURRICULUM_LEAD: "教研",
  TEACHER: "带课老师",
  SALES: "招生顾问",
};

export type AiStyle = "WARM" | "PROFESSIONAL_EYFS" | "CONCISE" | "BILINGUAL";

export const AI_STYLE_LABELS: Record<AiStyle, { label: string; hint: string; emoji: string }> = {
  WARM: { label: "温暖走心", hint: "像写给孩子的悄悄话", emoji: "🌤️" },
  PROFESSIONAL_EYFS: { label: "专业 EYFS", hint: "观察视角，术语准确", emoji: "🎓" },
  CONCISE: { label: "精简版", hint: "两三句说清亮点", emoji: "⚡" },
  BILINGUAL: { label: "中英双语", hint: "中文为主，英文点睛", emoji: "🌏" },
};

export const AI_STYLE_ORDER: AiStyle[] = ["WARM", "PROFESSIONAL_EYFS", "CONCISE", "BILINGUAL"];

export type FeedbackStatus = "DRAFT" | "AI_GENERATED" | "REVIEWED" | "PUBLISHED";
export type BatchStatus = "DRAFT" | "GENERATING" | "READY" | "PUBLISHED";

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  DRAFT: "草稿",
  AI_GENERATED: "AI 已生成",
  REVIEWED: "已审阅",
  PUBLISHED: "已发布",
};

// ---------- curriculum ----------
export interface ObservationItem {
  id: string;
  categoryId: string;
  text: string;
  parentExplanation: string;
}
export interface ObservationCategory {
  id: string;
  title: string;
  titleEn: string;
  color: string;
  items: ObservationItem[];
}

export interface ThemeTokens {
  primary: string;
  secondary: string;
  soft: string;
  accent: string;
  bannerOverlay: string;
  animation: "snow" | "petal" | "leaf" | "none";
  /** banner illustration preset */
  scene?: "winter" | "spring" | "autumn" | "ocean";
}

export interface LearningGoal {
  no: string;
  title: string;
  desc: string;
}

export interface PhotoItem {
  ossKey: string;
  caption: string;
  aiVisualDetail?: string;
  order: number;
}

/** PhotoItem plus a short-lived signed URL for display. */
export interface PhotoDTO extends PhotoItem {
  url: string;
}

export interface GeneratedFeedback {
  summaryText: string;
  teacherNote: string;
  homeExtension: string;
  narrativeAngle?: string;
}

// ---------- DTOs returned by the API ----------
export interface LessonDTO {
  id: string;
  themeId: string;
  lessonNumber: number;
  title: string;
  iconEmoji: string | null;
  captions: string[];
  goals: LearningGoal[];
  fallbackScripts: string[];
  oralTargets?: OralTargets | null;
}

export interface ThemeDTO {
  id: string;
  title: string;
  enSubtitle: string | null;
  totalLessons: number;
  tokens: ThemeTokens;
  footerSlogan: string | null;
  lessons: LessonDTO[];
}

export interface StudentDTO {
  id: string;
  name: string;
  nickname: string | null;
  englishName: string | null;
  displayName: string;
  gender: string | null;
  birthDate: string | null;
  ageLabel: string | null;
  avatarUrl: string | null;
  tags: string[];
  appearance: string | null;
  parentName: string | null;
  classroomId: string | null;
}

export interface ClassroomDTO {
  id: string;
  name: string;
  ageGroup: string | null;
  leadTeacherName: string | null;
  /** class category + the feedback modules its cards use (set by the principal) */
  profile: ClassProfile;
  students: StudentDTO[];
}

export interface UserDTO {
  id: string;
  name: string;
  displayTitle: string | null;
  role: Role;
  /** writing model this user chose (null = the org default) — only set on currentUser */
  aiModel?: string | null;
  /** personal look of the app and of the cards this user exports — only set on currentUser */
  uiPrefs?: UiPrefs;
}

// ---------- Personal theme: every teacher / principal picks their own look ----------
// Applies to the web + app UI and to the feedback cards / reports that person exports.
export type UiStyle = "STUDIO" | "MECHANICAL" | "WARM";
export type IconShape = "CIRCLE" | "SQUARE" | "ANGULAR";

export interface UiPrefs {
  style: UiStyle;
  iconShape: IconShape;
  /** custom theme colour #RRGGBB; null = follow the theme (style default in the app, course colour on cards) */
  accent: string | null;
}

export const DEFAULT_UI_PREFS: UiPrefs = { style: "STUDIO", iconShape: "SQUARE", accent: null };

export const UI_STYLE_ORDER: UiStyle[] = ["STUDIO", "MECHANICAL", "WARM"];

export const UI_STYLE_LABELS: Record<UiStyle, { label: string; en: string; hint: string }> = {
  STUDIO: { label: "简约", en: "Studio", hint: "黑白分明，干净利落" },
  MECHANICAL: { label: "机械", en: "Mechanical", hint: "工业网格，硬朗直角，读数感" },
  WARM: { label: "温馨", en: "Warm", hint: "奶油纸感，圆润柔和" },
};

export const ICON_SHAPE_ORDER: IconShape[] = ["CIRCLE", "SQUARE", "ANGULAR"];
export const ICON_SHAPE_LABELS: Record<IconShape, string> = { CIRCLE: "圆形", SQUARE: "方形", ANGULAR: "扁平棱角" };

/** Theme colour presets offered next to "跟随主题色". */
export const ACCENT_SWATCHES = ["#55DA9B", "#FF6A13", "#E07A5F", "#3E6FB0", "#6927EF", "#F6B60B", "#E85D9A", "#0FA3A3"];

/** Hex palette per style — the web (CSS variables) and the native app read the same values. */
export interface UiPalette {
  canvas: string;
  ink: string;
  inkSoft: string;
  inkMuted: string;
  inkFaint: string;
  line: string;
  sub: string;
  sub2: string;
  dim: string;
  night: string;
  nightSoft: string;
  /** micro-indicators on night surfaces */
  signal: string;
  link: string;
  accent: string;
  danger: string;
  warn: string;
}

export const UI_PALETTES: Record<UiStyle, UiPalette> = {
  STUDIO: {
    canvas: "#FFFFFF",
    ink: "#0B1215",
    inkSoft: "#394649",
    inkMuted: "#757575",
    inkFaint: "#757575",
    line: "#E0E0E0",
    sub: "#F5F5F5",
    sub2: "#EBEBEB",
    dim: "#FAFAFA",
    night: "#000000",
    nightSoft: "#232424",
    signal: "#00FF84",
    link: "#6927EF",
    accent: "#55DA9B",
    danger: "#EA4335",
    warn: "#F6B60B",
  },
  MECHANICAL: {
    canvas: "#E8EBEE",
    ink: "#111417",
    inkSoft: "#2E3740",
    inkMuted: "#5F6B76",
    inkFaint: "#8E99A4",
    line: "#C5CDD4",
    sub: "#DDE2E7",
    sub2: "#D2D8DE",
    dim: "#F1F3F5",
    night: "#15191D",
    nightSoft: "#262D33",
    signal: "#FF7A1A",
    link: "#0E62C9",
    accent: "#FF6A13",
    danger: "#E5372A",
    warn: "#F2B705",
  },
  WARM: {
    canvas: "#FAF4EC",
    ink: "#3A2A21",
    inkSoft: "#6A5345",
    inkMuted: "#97806F",
    inkFaint: "#B9A796",
    line: "#EEDFCD",
    sub: "#F6ECDF",
    sub2: "#EFE2D1",
    dim: "#FCF8F2",
    night: "#4A3226",
    nightSoft: "#634636",
    signal: "#FFD6A0",
    link: "#B4532F",
    accent: "#E07A5F",
    danger: "#D9483B",
    warn: "#E8A93A",
  },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export function resolveUiPrefs(raw: unknown): UiPrefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<UiPrefs>;
  return {
    style: UI_STYLE_ORDER.includes(o.style as UiStyle) ? (o.style as UiStyle) : DEFAULT_UI_PREFS.style,
    iconShape: ICON_SHAPE_ORDER.includes(o.iconShape as IconShape) ? (o.iconShape as IconShape) : DEFAULT_UI_PREFS.iconShape,
    accent: typeof o.accent === "string" && HEX.test(o.accent) ? o.accent.toUpperCase() : null,
  };
}

/** Compact form for URLs / cookies / cache keys: "WARM.CIRCLE.E07A5F" or "STUDIO.SQUARE.theme". */
export function encodeSkin(p: UiPrefs): string {
  return `${p.style}.${p.iconShape}.${p.accent ? p.accent.slice(1).toUpperCase() : "theme"}`;
}

export function decodeSkin(s: string | null | undefined): UiPrefs | null {
  if (!s) return null;
  const [style, iconShape, accent] = s.split(".");
  if (!UI_STYLE_ORDER.includes(style as UiStyle) || !ICON_SHAPE_ORDER.includes(iconShape as IconShape)) return null;
  return resolveUiPrefs({ style, iconShape, accent: accent && accent !== "theme" ? `#${accent}` : null });
}

/** The colour the UI actually uses: the custom one, or the style's own. */
export function uiAccent(p: UiPrefs): string {
  return p.accent || UI_PALETTES[p.style].accent;
}

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Linear mix of two #RRGGBB colours (t = 0 → a, 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** Readable text colour on top of `hex`. */
export function inkOn(hex: string): string {
  const [r, g, b] = rgbOf(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? "#0B1215" : "#FFFFFF";
}

// ---------- Class categories & modular feedback templates ----------
// The principal sets each class's category (托班 / 课程班) and which modules its cards show, in order.
export type ClassCategory = "NURSERY" | "COURSE";
export type LifeModuleId = "MEAL" | "NAP" | "PLAY" | "MOOD" | "TOILET";
export type FeedbackModuleId = "MOMENTS" | LifeModuleId | "ORAL" | "EYFS" | "GOALS" | "OVERALL" | "ADVICE";

export interface FeedbackModuleDef {
  id: FeedbackModuleId;
  /** life = 一日生活 quick-tap module; course = lesson content; text = written evaluation */
  kind: "life" | "course" | "text";
  label: string;
  en: string;
  emoji: string;
  hint: string;
  /** quick-tap levels, best first */
  levels?: string[];
  tags?: string[];
  /** 入睡 / 起床 times */
  timeRange?: boolean;
  /** category-specific heading (课程班 calls 总体评价 "课堂小结") */
  labelFor?: Partial<Record<ClassCategory, { label: string; en: string }>>;
}

export const FEEDBACK_MODULES: Record<FeedbackModuleId, FeedbackModuleDef> = {
  MOMENTS: { id: "MOMENTS", kind: "course", label: "成长瞬间", en: "Little Moments", emoji: "📷", hint: "最多 3 张照片 + 小标题" },
  MEAL: {
    id: "MEAL",
    kind: "life",
    label: "吃饭",
    en: "Meals",
    emoji: "🍚",
    hint: "进餐量与习惯",
    levels: ["光盘", "吃了大半", "吃了一半", "吃得较少", "未进餐"],
    tags: ["主动进餐", "自己用勺", "添了饭", "需要喂", "挑食", "喝水好"],
  },
  NAP: {
    id: "NAP",
    kind: "life",
    label: "睡觉",
    en: "Nap",
    emoji: "😴",
    hint: "午睡时长与质量",
    levels: ["睡得香", "睡得一般", "入睡困难", "未午睡"],
    tags: ["自己入睡", "需要安抚", "中途醒来", "起床情绪好"],
    timeRange: true,
  },
  PLAY: {
    id: "PLAY",
    kind: "life",
    label: "玩耍",
    en: "Play",
    emoji: "🧸",
    hint: "游戏投入与社交",
    levels: ["投入专注", "开心活跃", "慢慢加入", "需要陪伴"],
    tags: ["积木", "绘本", "户外", "角色扮演", "音乐律动", "涂鸦", "和同伴分享"],
  },
  MOOD: {
    id: "MOOD",
    kind: "life",
    label: "情绪",
    en: "Mood",
    emoji: "🌤️",
    hint: "入园与全天情绪",
    levels: ["愉快", "平稳", "有点想家", "哭闹较多"],
    tags: ["入园顺利", "主动打招呼", "需要抱抱"],
  },
  TOILET: {
    id: "TOILET",
    kind: "life",
    label: "如厕",
    en: "Toilet",
    emoji: "🚽",
    hint: "如厕与生活自理",
    levels: ["自主如厕", "提醒后如厕", "需要协助", "使用尿布"],
    tags: ["小便正常", "大便 1 次", "有尿湿", "自己洗手"],
  },
  ORAL: {
    id: "ORAL",
    kind: "course",
    label: "语言口语测评",
    en: "AI Oral Assessment",
    emoji: "🎤",
    hint: "AI 锁定挡位与标准 + 老师备注",
  },
  EYFS: { id: "EYFS", kind: "course", label: "专业观察", en: "EYFS Observations", emoji: "🔍", hint: "勾选的 EYFS 学习特质" },
  GOALS: { id: "GOALS", kind: "course", label: "发展目标", en: "Learning Goals", emoji: "🎯", hint: "本节课程的标准化目标" },
  OVERALL: {
    id: "OVERALL",
    kind: "text",
    label: "总体评价",
    en: "Overall",
    emoji: "⭐",
    hint: "AI 依据当天事实撰写，老师可改",
    levels: ["超棒", "很好", "不错", "继续加油"],
    labelFor: { COURSE: { label: "课堂小结", en: "A Little Note" } },
  },
  ADVICE: {
    id: "ADVICE",
    kind: "text",
    label: "建议",
    en: "Suggestions",
    emoji: "💡",
    hint: "给家长的家园共育建议",
    labelFor: { COURSE: { label: "居家小玩法", en: "Try at home" } },
  },
};

/** Catalog order shown to the principal. */
export const MODULE_CATALOG: FeedbackModuleId[] = ["MOMENTS", "MEAL", "NAP", "PLAY", "MOOD", "TOILET", "ORAL", "EYFS", "GOALS", "OVERALL", "ADVICE"];
export const LIFE_MODULES: LifeModuleId[] = ["MEAL", "NAP", "PLAY", "MOOD", "TOILET"];

export const CLASS_CATEGORIES: Record<ClassCategory, { label: string; en: string; hint: string; emoji: string; modules: FeedbackModuleId[] }> = {
  NURSERY: {
    label: "托班",
    en: "Nursery",
    hint: "一日生活照护：吃饭、睡觉、玩耍 + 总体评价与建议",
    emoji: "🍼",
    modules: ["MOMENTS", "MEAL", "NAP", "PLAY", "OVERALL", "ADVICE"],
  },
  COURSE: {
    label: "课程班",
    en: "Course",
    hint: "课堂观察：成长瞬间、EYFS、发展目标、课堂小结",
    emoji: "📚",
    modules: ["MOMENTS", "EYFS", "GOALS", "OVERALL", "ADVICE"],
  },
};
export const CLASS_CATEGORY_ORDER: ClassCategory[] = ["NURSERY", "COURSE"];

export interface ClassProfile {
  category: ClassCategory;
  /** enabled modules in display order */
  modules: FeedbackModuleId[];
}

export function resolveClassProfile(category: string | null | undefined, modules: unknown): ClassProfile {
  const cat: ClassCategory = category === "NURSERY" ? "NURSERY" : "COURSE";
  const list = Array.isArray(modules) ? modules.filter((m): m is FeedbackModuleId => typeof m === "string" && m in FEEDBACK_MODULES) : [];
  return { category: cat, modules: list.length ? [...new Set(list)] : [...CLASS_CATEGORIES[cat].modules] };
}

/** Life modules a class template uses, in its order. */
export function lifeModulesOf(profile: ClassProfile | undefined): LifeModuleId[] {
  return (profile?.modules || []).filter((m): m is LifeModuleId => (LIFE_MODULES as string[]).includes(m));
}

export function moduleLabel(id: FeedbackModuleId, category: ClassCategory): { label: string; en: string } {
  const m = FEEDBACK_MODULES[id];
  return m.labelFor?.[category] || { label: m.label, en: m.en };
}

/** One child's quick-tap facts for the day (per life module + the overall rating). */
export interface DailyEntry {
  level?: string;
  tags?: string[];
  note?: string;
  /** "12:10" — NAP only */
  start?: string;
  end?: string;
}
export type DailyLog = Partial<Record<LifeModuleId | "OVERALL", DailyEntry>>;

export function napMinutes(e: DailyEntry | undefined): number | null {
  if (!e?.start || !e?.end) return null;
  const [sh, sm] = e.start.split(":").map(Number);
  const [eh, em] = e.end.split(":").map(Number);
  const m = eh * 60 + em - (sh * 60 + sm);
  return Number.isFinite(m) && m > 0 ? m : null;
}

export function fmtMinutes(m: number): string {
  return m >= 60 ? `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ""}` : `${m} 分钟`;
}

/** Plain-language facts for one life module, e.g. "光盘；主动进餐；添了一碗". */
export function dailyFact(id: LifeModuleId, e: DailyEntry | undefined): string {
  if (!e) return "";
  const nap = id === "NAP" ? napMinutes(e) : null;
  return [e.level, nap ? `${e.start}–${e.end} 共 ${fmtMinutes(nap)}` : "", ...(e.tags || []), e.note?.trim()].filter(Boolean).join("；");
}

/** "吃饭：光盘；主动进餐" lines for the modules a class uses — AI evidence, CSV export. */
export function dailyLines(log: DailyLog, modules: FeedbackModuleId[]): string[] {
  return modules
    .filter((m): m is LifeModuleId => (LIFE_MODULES as string[]).includes(m))
    .map((m) => [FEEDBACK_MODULES[m].label, dailyFact(m, log[m])] as const)
    .filter(([, f]) => f)
    .map(([l, f]) => `${l}：${f}`);
}

export function hasDailyFacts(log: DailyLog, modules: FeedbackModuleId[]): boolean {
  return dailyLines(log, modules).length > 0;
}

/** A writing model the principal lets teachers choose, with a friendly name. */
export interface TeacherModelOption {
  id: string;
  label: string;
}

/** Choices shown to teachers: the org default first (id ""), then the principal's list. */
export function teacherModelChoices(ai: Pick<PublicAiConfig, "text" | "teacherModels">): TeacherModelOption[] {
  const named = ai.teacherModels.find((m) => m.id === ai.text);
  return [{ id: "", label: named ? `默认 · ${named.label}` : "园长默认" }, ...ai.teacherModels.filter((m) => m.id !== ai.text)];
}

export type AiProtocol = "openai" | "anthropic";

export interface PublicAiConfig {
  protocol: AiProtocol;
  providerLabel: string;
  text: string;
  vlm: string;
  fallback: string;
  asr: string;
  asrFallback: string;
  mock: boolean;
  configured: boolean;
  defaultAiStyle: AiStyle;
  timeoutMs: number;
  updatedAt: string | null;
  /** writing models teachers may switch to (besides the default text model) */
  teacherModels: TeacherModelOption[];
}

export interface AdminAiConfig extends PublicAiConfig {
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
}

export interface AiModelOption {
  id: string;
  label?: string;
}

export interface TeacherAiUsageSummary {
  userId: string;
  name: string;
  displayTitle: string | null;
  role: Role;
  calls: number;
  errorCalls: number;
  inputTokens: number;
  outputTokens: number;
  costCny: number;
  avgLatencyMs: number;
  lastCallAt: string | null;
  topModel: string | null;
}

export interface AiUsageLogDTO {
  id: string;
  createdAt: string;
  userId: string | null;
  userName: string;
  userRole: string | null;
  taskType: string;
  protocol: string;
  provider: string | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostCny: number;
  status: string;
  errorMessage: string | null;
}

// ---------- Accounts, Multi-Course Multi-Teacher Assignments & Schedule ----------
export interface AccountDTO {
  id: string;
  name: string;
  displayTitle: string | null;
  phone: string | null;
  role: Role;
  isActive: boolean;
  assignedStudentCount: number;
  assignmentCount: number;
  scheduleSlotCount: number;
  createdAt: string;
}

export interface AssignmentDTO {
  id: string;
  studentId: string;
  studentName: string;
  studentAvatarUrl: string | null;
  themeId: string;
  themeTitle: string;
  teacherId: string;
  teacherName: string;
  classroomId: string | null;
  classroomName: string | null;
  status: string;
  notes: string | null;
}

export interface ScheduleSlotDTO {
  id: string;
  dayOfWeek: number; // 1=周一 .. 7=周日
  specificDate: string | null;
  startTime: string;
  endTime: string;
  roomName: string | null;
  themeId: string;
  themeTitle: string;
  lessonId: string | null;
  lessonTitle: string | null;
  teacherId: string;
  teacherName: string;
  classroomId: string | null;
  classroomName: string | null;
  studentIds: string[];
  students: { id: string; name: string }[];
  notes: string | null;
  status: string;
}

export interface ScheduleConflict {
  type: "teacher" | "student" | "room";
  dayOfWeek: number;
  entityName: string;
  timeA: string;
  timeB: string;
  message: string;
}

export interface SchedulePlanProposal {
  actionId: string;
  status: ActionStatus;
  summary: string;
  replaceExisting: boolean;
  newTeachers: { name: string; role: Role; phone?: string }[];
  newThemes: { title: string }[];
  assignments: { studentName: string; themeTitle: string; teacherName: string; notes?: string }[];
  slots: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    themeTitle: string;
    teacherName: string;
    roomName?: string;
    studentNames: string[];
    notes?: string;
  }[];
  conflicts: ScheduleConflict[];
}

export const DAY_OF_WEEK_LABELS: Record<number, string> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
  6: "周六",
  7: "周日",
};

export interface BootstrapDTO {
  org: { id: string; name: string; brandSlogan: string; logoUrl: string | null };
  currentUser: UserDTO;
  users: UserDTO[];
  classrooms: ClassroomDTO[];
  themes: ThemeDTO[];
  framework: { id: string; name: string; categories: ObservationCategory[] };
  /** next not-yet-taught lesson for the first classroom (smart default) */
  suggestedLessonId: string | null;
  publicBaseUrl: string;
  ai: PublicAiConfig;
}

export interface RecordDTO {
  id: string;
  shareCode: string;
  status: FeedbackStatus;
  sessionId: string | null;
  studentId: string | null;
  studentName: string;
  studentEnglishName: string | null;
  guestStudentName: string | null;
  isGuest: boolean;
  avatarUrl: string | null;
  lessonId: string;
  lessonNumber: number;
  lessonTitle: string;
  lessonIcon: string | null;
  themeId: string;
  themeTitle: string;
  tokens: ThemeTokens;
  recordDate: string;
  teacherName: string;
  photos: PhotoDTO[];
  selectedObservationIds: string[];
  voiceTranscript: string;
  aiStyle: AiStyle;
  summaryText: string;
  teacherNote: string;
  homeExtension: string;
  showHomeExtension: boolean;
  /** 一日生活 quick-tap facts (吃饭 / 睡觉 / 玩耍 …) */
  dailyLog: DailyLog;
  /** the child's class template: which modules this card shows, in order */
  profile: ClassProfile;
  /** look of the exported card — the writing teacher's personal theme */
  skin: UiPrefs;
  /** stitched AI Oral Assessment box for this record (when ORAL module or oral data exists) */
  oralBox?: OralBoxSummaryDTO | null;
  narrativeAngle: string | null;
  diversityScore: number | null;
  /** /render page (A4 HTML) with access token — use in iframes */
  previewUrl: string;
  /** downloads: rendered on demand by the server (Playwright) */
  pngUrl: string;
  pdfUrl: string;
  /** absolute parent H5 link */
  shareUrl: string;
  sharePasscode: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  updatedAt: string;
}

export interface SessionDTO {
  id: string;
  classroomId: string | null;
  classroomName: string | null;
  lessonId: string;
  lessonTitle: string;
  lessonNumber: number;
  themeTitle: string;
  sessionDate: string;
  classNotes: string;
  batchStatus: BatchStatus;
  records: RecordDTO[];
}

export type BatchStage = "queued" | "analyzing" | "planning" | "generating" | "checking" | "rewriting" | "rendering" | "done" | "error";

export interface BatchProgressEvent {
  recordId: string;
  studentId: string | null;
  name: string;
  stage: BatchStage;
  angle?: string;
  opener?: string;
  diversityScore?: number;
  rewritten?: boolean;
  summaryPreview?: string;
  error?: string;
}

export interface BatchStatsEvent {
  total: number;
  done: number;
  rewrites: number;
  avgDiversity: number;
  maxSimilarity: number;
  elapsedMs: number;
}

export interface GrowthStory {
  keywords: string[];
  progressTrace: { date: string; event: string }[];
  dimensionPortrait: { title: string; reading: string }[];
  nextStageAdvice: string[];
  narrative: string;
}

export interface DimensionStat {
  id: string;
  title: string;
  count: number;
  ratio: number; // 0..1
}

export type ReportJobStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED";

/** A queued growth-report generation (see apps/web/src/lib/report-queue.ts). */
export interface ReportJobDTO {
  id: string;
  studentId: string;
  studentName: string;
  periodType: "MONTHLY" | "QUARTERLY" | "TERM";
  periodKey: string;
  status: ReportJobStatus;
  /** 1-based place in line while QUEUED */
  position: number | null;
  error: string | null;
  reportId: string | null;
  /** the finished report (DONE jobs only) */
  report: PeriodicReportDTO | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface PeriodicReportDTO {
  id: string;
  shareCode: string;
  studentId: string;
  studentName: string;
  avatarUrl: string | null;
  periodType: "MONTHLY" | "QUARTERLY" | "TERM";
  periodLabel: string;
  startDate: string;
  endDate: string;
  status: string;
  recordCount: number;
  eyfsStats: DimensionStat[];
  goalStats: DimensionStat[];
  story: GrowthStory | null;
  photos: { url: string; caption: string; date: string; lessonTitle: string }[];
  records: { id: string; date: string; lessonTitle: string; lessonIcon: string | null; summary: string; observationIds: string[] }[];
  tokens: ThemeTokens;
  themeTitle: string;
  /** look of the exported PDF — the personal theme of whoever generated it */
  skin: UiPrefs;
  /** 一日生活 over the period (托班): how often each level was recorded */
  lifeStats: LifeStat[];
  previewUrl: string;
  pdfUrl: string;
  shareUrl: string;
  createdAt: string;
}

export interface LifeStat {
  id: LifeModuleId;
  title: string;
  days: number;
  levels: { level: string; count: number }[];
  /** NAP only: average minutes */
  avgMinutes?: number | null;
}

// ---------- Chat-to-DB ----------
export type ChatCard =
  | { type: "candidates"; title: string; field: "student" | "lesson"; options: { id: string; label: string; sub?: string; reply: string }[] }
  | { type: "feedback_draft"; record: RecordDTO; actionId?: string }
  | { type: "batch_drafts"; records: RecordDTO[]; actionId?: string }
  | { type: "curriculum_import"; actionId: string; status: ActionStatus; theme: { title: string; enSubtitle?: string; isNew: boolean }; lessons: { lessonNumber: number; title: string; iconEmoji?: string; captions: string[]; change: "add" | "update" }[] }
  | { type: "student_upsert"; actionId: string; status: ActionStatus; classroomName: string; students: { name: string; nickname?: string; gender?: string; tags: string[]; change: "add" | "update" }[] }
  | { type: "periodic_report"; report: PeriodicReportDTO }
  | { type: "action_result"; actionId: string; status: ActionStatus; message: string };

export type ActionStatus = "PENDING_CONFIRM" | "COMMITTED" | "REVERTED" | "CANCELLED";

export interface ChatMessageDTO {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  attachments: { ossKey: string; url: string }[];
  cards: ChatCard[];
  steps: { tool: string; label: string; ok: boolean }[];
  createdAt: string;
}

export interface ChatThreadDTO {
  id: string;
  title: string;
  updatedAt: string;
  messages?: ChatMessageDTO[];
}

// ---------- Curriculum: 8 standardized learning goals (radar axes) ----------
/** Bilingual (English + Chinese) kindergarten: the 8 goals every lesson reports on. Order = radar order. */
export const GOAL_DIMENSIONS = ["英语听力", "口语表达", "词汇认知", "语音模仿", "歌谣律动", "双语理解", "社交礼仪", "开口自信"] as const;

/**
 * Standard 8 goals for a lesson. Pass lesson specifics to sharpen 02/03/05;
 * the rest stay uniform so monthly reports compare like with like.
 */
export function standardGoals(title: string, opts: { words?: string; vocab?: string; song?: string } = {}): LearningGoal[] {
  const t = title ? `「${title}」` : "本课";
  return [
    { no: "01", title: "英语听力", desc: "能听懂并回应 Stand up / Sit down / Look 等简单英文指令" },
    { no: "02", title: "口语表达", desc: opts.words ? `尝试开口说出 ${opts.words}` : `尝试开口说出${t}的英文单词或短句` },
    { no: "03", title: "词汇认知", desc: opts.vocab || `在${t}中认识并指认本课的英文词汇` },
    { no: "04", title: "语音模仿", desc: "跟读儿歌，模仿英文单词的发音和语调" },
    { no: "05", title: "歌谣律动", desc: opts.song || "跟随英文歌谣做动作，在律动中记住单词" },
    { no: "06", title: "双语理解", desc: "能把新学的英文单词与中文意思、实物对应起来" },
    { no: "07", title: "社交礼仪", desc: "用 Hello / Thank you / My turn 与老师、同伴互动" },
    { no: "08", title: "开口自信", desc: "敢于在集体面前用英文回应，体验说英语的快乐" },
  ];
}

// ============================================================================
// Phase 1: 语言 Oral（课前·课中·课后 AI 测评 + 锁定挡位标准）
// ============================================================================

export type OralStage = "PRE" | "IN" | "POST";
export type OralTierCode = "L1" | "L2" | "L3" | "L4";
export type OralLanguage = "EN" | "BILINGUAL" | "ZH";
export type OralEngine = "ACOUSTIC" | "GEMINI" | "MOCK";

export const ORAL_STAGE_LABELS: Record<OralStage, { label: string; en: string; short: string }> = {
  PRE: { label: "课前摸底", en: "Pre-Class", short: "课前" },
  IN: { label: "课中实录", en: "In-Class", short: "课中" },
  POST: { label: "课后打卡", en: "Post-Class", short: "课后" },
};

export interface OralTierDef {
  code: OralTierCode;
  label: string;
  en: string;
  minScore: number; // inclusive threshold 0..100
  descriptor: string;
  color: string;
}

export interface OralCriterionDef {
  id: string;
  label: string;
  en: string;
  weight: number; // 0..1, sum = 1
  standard: string; // locked standard descriptor shown to parents & teachers
}

export const DEFAULT_ORAL_TIERS: OralTierDef[] = [
  { code: "L1", label: "L1 倾听跟读", en: "Emerging", minScore: 0, descriptor: "能听懂课堂指令，尝试开口模仿核心词", color: "#94A3B8" },
  { code: "L2", label: "L2 词汇输出", en: "Developing", minScore: 60, descriptor: "发音基本清晰，提示下说出本课核心词汇或短语", color: "#F59E0B" },
  { code: "L3", label: "L3 句型运用", en: "Proficient", minScore: 78, descriptor: "能用完整目标句型自然回应，节奏流畅", color: "#3B82F6" },
  { code: "L4", label: "L4 自主互动", en: "Advanced", minScore: 90, descriptor: "发音地道自信，能结合情境主动拓展英文表达", color: "#10B981" },
];

export const DEFAULT_ORAL_CRITERIA: OralCriterionDef[] = [
  { id: "pronunciation", label: "发音清晰度", en: "Pronunciation", weight: 0.3, standard: "元音辅音准确、重音自然、易辨识" },
  { id: "fluency", label: "流利与节奏", en: "Fluency", weight: 0.25, standard: "语速平稳、停顿自然、歌谣/句型连贯" },
  { id: "target_hit", label: "目标词句命中", en: "Target Mastery", weight: 0.25, standard: "准确说出本节目标词汇与核心句型" },
  { id: "confidence", label: "开口自信度", en: "Confidence", weight: 0.2, standard: "主动回应、音量适中、表达自然大方" },
];

export interface OralTargets {
  words: string[];
  sentences: string[];
  warmupPrompt?: string;
  rubricId?: string | null;
}

export interface OralCriterionResult {
  id: string;
  label: string;
  en: string;
  score: number; // 0..100
  status: "EXCELLENT" | "MET" | "DEVELOPING"; // 优秀 / 达标 / 发展中
  note: string;
}

export interface OralTargetHit {
  text: string;
  kind: "word" | "sentence";
  hit: boolean;
  score: number; // 0..100
}

export interface OralWordScore {
  word: string;
  score: number; // 0..100
  level: "good" | "fair" | "retry";
}

export interface OralRubricDTO {
  id: string;
  name: string;
  ageGroup: string | null;
  language: OralLanguage;
  tiers: OralTierDef[];
  criteria: OralCriterionDef[];
  isDefault: boolean;
  isLocked: boolean;
  updatedAt: string;
}

export interface OralAssessmentDTO {
  id: string;
  shareCode: string;
  studentId: string | null;
  studentName: string;
  studentEnglishName: string | null;
  lessonId: string;
  lessonNumber: number;
  lessonTitle: string;
  themeTitle: string;
  feedbackRecordId: string | null;
  rubricId: string | null;
  rubricName: string;
  stage: OralStage;
  audioUrl: string | null;
  audioDurationSec: number | null;
  transcript: string;
  engine: OralEngine;
  overallScore: number;
  lockedTier: OralTierCode;
  tierLabel: string;
  effectiveTier: OralTierCode;
  effectiveTierLabel: string;
  criteriaScores: OralCriterionResult[];
  targetHits: OralTargetHit[];
  wordScores: OralWordScore[];
  aiFeedback: string;
  homePractice: string;
  teacherRemark: string;
  overrideTier: OralTierCode | null;
  overrideReason: string | null;
  status: "ANALYZING" | "DONE" | "FAILED";
  reportUrl: string;
  createdAt: string;
  updatedAt: string;
}

/** Compact locked-rubric box stitched into today's Feedback Card (ReportTemplate + /m + /c/:code). */
export interface OralBoxSummaryDTO {
  primaryAssessmentId: string;
  shareCode: string;
  reportUrl: string;
  postCheckinUrl: string;
  rubricName: string;
  lockedTier: OralTierCode;
  tierLabel: string;
  tierDescriptor: string;
  tierColor: string;
  overallScore: number;
  engine: OralEngine;
  isOverridden: boolean;
  overrideReason: string | null;
  stages: {
    PRE: { done: boolean; score: number | null; tier: OralTierCode | null; assessmentId: string | null };
    IN: { done: boolean; score: number | null; tier: OralTierCode | null; assessmentId: string | null };
    POST: { done: boolean; score: number | null; tier: OralTierCode | null; assessmentId: string | null };
  };
  criteriaScores: OralCriterionResult[];
  targetHits: OralTargetHit[];
  aiFeedback: string;
  homePractice: string;
  teacherRemark: string;
}

/** Deterministic tier mapping from numeric score + locked rubric tiers. */
export function resolveOralTier(score: number, tiers: OralTierDef[] = DEFAULT_ORAL_TIERS): OralTierDef {
  const sorted = [...tiers].sort((a, b) => b.minScore - a.minScore);
  return sorted.find((t) => score >= t.minScore) || sorted[sorted.length - 1] || DEFAULT_ORAL_TIERS[0];
}

// ============================================================================
// Phase 2: 监听与分析报告（销售招生 + 教师家校沟通电话）
// ============================================================================

export type CallType = "SALES" | "PARENT_TEACHER";
export type CallChannel = "PHONE" | "WECHAT" | "WEWORK" | "MANUAL";
export type CallSource = "MANUAL" | "WEBHOOK" | "WORK_PHONE";

export const CALL_CHANNEL_LABELS: Record<CallChannel, { label: string; short: string }> = {
  PHONE: { label: "普通电话", short: "电话" },
  WECHAT: { label: "微信语音/通话", short: "微信" },
  WEWORK: { label: "企业微信通话", short: "企微" },
  MANUAL: { label: "人工导入", short: "导入" },
};
export type CallDirection = "OUTBOUND" | "INBOUND";
export type CallStatus = "QUEUED" | "TRANSCRIBING" | "ANALYZING" | "DONE" | "FAILED";
export type CallRiskLevel = "NONE" | "WATCH" | "HIGH";
export type CallSentiment = "POSITIVE" | "NEUTRAL" | "ANXIOUS" | "NEGATIVE";
export type SalesIntentLevel = "A" | "B" | "C" | "D";
export type ParentIntentLevel = "RENEW" | "STABLE" | "WATCH" | "CHURN_RISK";
export type LeadStatus = "NEW" | "CONTACTED" | "TRIAL_BOOKED" | "CONVERTED" | "LOST";

export const CALL_TYPE_LABELS: Record<CallType, { label: string; short: string }> = {
  SALES: { label: "销售招生电话", short: "销售" },
  PARENT_TEACHER: { label: "家校沟通电话", short: "家校" },
};

export const SALES_INTENT_LABELS: Record<SalesIntentLevel, { label: string; color: string; hint: string }> = {
  A: { label: "A 高意向", color: "#10B981", hint: "拟报名或已约试听，需重点跟进" },
  B: { label: "B 观望对比", color: "#3B82F6", hint: "有需求但在对比价格/距离/师资" },
  C: { label: "C 暂缓需求", color: "#F59E0B", hint: "月龄未到或近期无入园计划" },
  D: { label: "D 无效/拒接", color: "#94A3B8", hint: "错号、明确拒绝或无有效沟通" },
};

export const PARENT_INTENT_LABELS: Record<ParentIntentLevel, { label: string; color: string; hint: string }> = {
  RENEW: { label: "续费/转介绍高意愿", color: "#10B981", hint: "满意度高，可顺势邀约续费或口碑推荐" },
  STABLE: { label: "信任稳定", color: "#3B82F6", hint: "日常沟通顺畅，情绪平稳" },
  WATCH: { label: "存在焦虑/观望", color: "#F59E0B", hint: "对教学、适应或生活细节有疑虑，需持续反馈" },
  CHURN_RISK: { label: "退费/投诉预警", color: "#EA4335", hint: "明显不满或提及转园/退费，需园长介入" },
};

export const CALL_RISK_LABELS: Record<CallRiskLevel, { label: string; color: string }> = {
  NONE: { label: "正常", color: "#10B981" },
  WATCH: { label: "需关注", color: "#F59E0B" },
  HIGH: { label: "高风险预警", color: "#EA4335" },
};

export const CALL_SENTIMENT_LABELS: Record<CallSentiment, string> = {
  POSITIVE: "积极满意",
  NEUTRAL: "平稳中性",
  ANXIOUS: "焦虑担忧",
  NEGATIVE: "不满抵触",
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: "新线索",
  CONTACTED: "已跟进",
  TRIAL_BOOKED: "已约试听",
  CONVERTED: "已转正式生",
  LOST: "暂流失",
};

export interface CallUtterance {
  id: string;
  speaker: "STAFF" | "CUSTOMER";
  speakerLabel: string;
  startSec: number;
  endSec: number;
  text: string;
  tag?: "INTENT" | "OBJECTION" | "RISK" | "GOLD" | null;
}

export interface CallCustomerProfile {
  needs: string[];
  objections: string[];
  competitors: string[];
  decisionMaker?: string;
  nextAction: string;
  nextFollowUpAt?: string;
  satisfactionNote?: string;
}

export interface CallStaffDimension {
  key: string;
  label: string;
  score: number; // 0..100
  comment: string;
  quoteSec?: number | null;
}

export interface CallComplianceFlag {
  severity: "WARN" | "CRITICAL";
  rule: string;
  excerpt: string;
  atSec: number;
}

export interface CallCoachingTip {
  issue: string;
  betterScript: string;
  atSec?: number | null;
}

export interface CallAnalysisDTO {
  id: string;
  transcript: CallUtterance[];
  summary: string;
  customerIntentLevel: string;
  customerSentiment: CallSentiment;
  customerProfile: CallCustomerProfile;
  staffOverallScore: number;
  staffDimensions: CallStaffDimension[];
  complianceFlags: CallComplianceFlag[];
  coachingTips: CallCoachingTip[];
  riskLevel: CallRiskLevel;
  riskReason: string | null;
  isGoldSample: boolean;
  goldTags: string[];
}

export interface CallRecordDTO {
  id: string;
  callType: CallType;
  channel: CallChannel;
  source: CallSource;
  provider: string | null;
  staffUserId: string | null;
  staffName: string;
  studentId: string | null;
  studentName: string | null;
  leadId: string | null;
  leadName: string | null;
  peerPhone: string | null;
  peerPhoneMasked: string | null;
  peerName: string | null;
  direction: CallDirection;
  durationSec: number;
  audioUrl: string | null;
  calledAt: string;
  status: CallStatus;
  error: string | null;
  analysis: CallAnalysisDTO | null;
  createdAt: string;
}

export interface SalesLeadDTO {
  id: string;
  parentName: string;
  phone: string;
  phoneMasked: string;
  childName: string | null;
  childAgeMonths: number | null;
  source: string | null;
  ownerId: string | null;
  ownerName: string | null;
  intentLevel: SalesIntentLevel;
  status: LeadStatus;
  notes: string | null;
  convertedStudentId: string | null;
  callCount: number;
  lastCalledAt: string | null;
  createdAt: string;
}

export interface CallStatsDTO {
  totalCalls: number;
  salesCalls: number;
  parentTeacherCalls: number;
  avgStaffScore: number;
  highRiskCount: number;
  goldSampleCount: number;
  salesIntentBreakdown: { level: SalesIntentLevel; label: string; count: number }[];
  parentIntentBreakdown: { level: ParentIntentLevel; label: string; count: number }[];
  staffLeaderboard: {
    staffUserId: string;
    staffName: string;
    role: string;
    callCount: number;
    avgScore: number;
    highIntentCount: number;
    riskCount: number;
  }[];
  topObjections: { text: string; count: number }[];
  recentRisks: {
    callId: string;
    callType: CallType;
    staffName: string;
    peerName: string;
    studentId: string | null;
    studentName: string | null;
    riskLevel: CallRiskLevel;
    riskReason: string;
    calledAt: string;
  }[];
}

// ============================================================================
// 学生 / 家长端独立账户（硬隔离于员工 User 表）
// ============================================================================

export interface ParentStudentBriefDTO {
  id: string;
  name: string;
  nickname: string | null;
  englishName: string | null;
  displayName: string;
  ageLabel: string | null;
  avatarUrl: string | null;
  classroomId: string | null;
  classroomName: string | null;
  relation: string;
  isPrimary: boolean;
}

export interface ParentAccountDTO {
  id: string;
  phone: string;
  phoneMasked: string;
  name: string;
  isActive: boolean;
  lastLoginAt: string | null;
  students: ParentStudentBriefDTO[];
}

export interface StudentPendingOralDTO {
  lessonId: string;
  lessonNumber: number;
  lessonTitle: string;
  lessonIcon: string | null;
  themeTitle: string;
  stage: "PRE" | "POST";
  checkinCode: string;
  checkinUrl: string;
  reportUrl: string | null;
  targetWords: string[];
  targetSentences: string[];
  warmupPrompt: string | null;
  scheduleLabel: string | null;
  preDone: boolean;
  inDone: boolean;
  postDone: boolean;
  latestTier: OralTierCode | null;
  latestScore: number | null;
}

export interface StudentOralHistoryItemDTO {
  id: string;
  shareCode: string;
  reportUrl: string;
  lessonId: string;
  lessonNumber: number;
  lessonTitle: string;
  themeTitle: string;
  stage: OralStage;
  overallScore: number;
  lockedTier: OralTierCode;
  tierLabel: string;
  audioUrl: string | null;
  transcript: string;
  teacherRemark: string;
  weakWords: string[];
  createdAt: string;
}

export interface StudentHomeDTO {
  org: { id: string; name: string; brandSlogan: string; logoUrl: string | null };
  parent: ParentAccountDTO;
  activeStudent: ParentStudentBriefDTO;
  pendingOral: StudentPendingOralDTO[];
  oralHistory: StudentOralHistoryItemDTO[];
  oralWeakWords: { word: string; count: number; lastScore: number }[];
  feedbacks: {
    id: string;
    shareCode: string;
    shareUrl: string;
    recordDate: string;
    lessonNumber: number;
    lessonTitle: string;
    lessonIcon: string | null;
    themeTitle: string;
    summaryText: string;
    teacherName: string;
    thumbUrl: string | null;
    likeCount: number;
    commentCount: number;
    oralTier: OralTierCode | null;
    oralScore: number | null;
  }[];
  schedule: {
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    roomName: string | null;
    themeTitle: string;
    lessonTitle: string | null;
    teacherName: string;
  }[];
  reports: {
    id: string;
    shareCode: string;
    shareUrl: string;
    pdfUrl: string;
    periodType: string;
    periodLabel: string;
    startDate: string;
    endDate: string;
    keywords: string[];
    createdAt: string;
  }[];
}

export interface AdminStudentParentDTO {
  linkId: string;
  parentId: string;
  name: string;
  phone: string;
  phoneMasked: string;
  relation: string;
  isPrimary: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
}


