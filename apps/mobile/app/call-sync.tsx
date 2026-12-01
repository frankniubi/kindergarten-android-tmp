import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { CALL_CHANNEL_LABELS, type CallChannel, type CallStatus } from "@tracy/shared";
import { useApp } from "@/lib/context";
import {
  deleteQueuedCall,
  fetchMyIngestedCalls,
  flushCallQueue,
  formatDurationCN,
  getCallCaptureStatus,
  listPendingCallQueue,
  maskPhoneDisplay,
  openAccessibilitySettings,
  openAppDetailsSettings,
  pickSystemRecordingFolder,
  requestBatteryOptimizationExemption,
  requestRuntimePermissions,
  scanSystemRecordingFolder,
  setCallCaptureConfig,
  simulateTestClip,
  subscribeCallCaptured,
  type CallCaptureConfig,
  type CallCaptureStatus,
  type DefaultCallType,
  type IngestedCallSummary,
  type QueuedCallItem,
} from "@/lib/call-capture";
import { haptic } from "@/lib/share";
import { COLORS, LIGHT_SHADOW, RADIUS, themed } from "@/lib/theme";
import { Btn, Pill, SectionBand } from "@/components/UI";
import { IconTile } from "@/components/IconTile";

const CALL_TYPE_OPTIONS: { value: DefaultCallType; label: string; hint: string }[] = [
  { value: "AUTO", label: "自动识别（按宝宝家长手机号）", hint: "匹配在园宝宝家长手机号归类为家校，其余归为销售招生" },
  { value: "SALES", label: "销售招生", hint: "全部归类为招生顾问跟进电话" },
  { value: "PARENT_TEACHER", label: "家校沟通", hint: "全部归类为老师与家长日常沟通" },
];

const STATUS_META: Record<CallStatus, { label: string; tone: "light" | "amber" | "violet" | "neon" }> = {
  QUEUED: { label: "排队中", tone: "light" },
  TRANSCRIBING: { label: "语音转写中", tone: "violet" },
  ANALYZING: { label: "AI 分析中", tone: "violet" },
  DONE: { label: "已完成", tone: "neon" },
  FAILED: { label: "分析失败", tone: "amber" },
};

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function channelShort(ch: CallChannel | string): string {
  if (ch === "PHONE" || ch === "WECHAT" || ch === "WEWORK" || ch === "MANUAL") {
    return CALL_CHANNEL_LABELS[ch].short;
  }
  return "电话";
}

function channelTone(ch: CallChannel | string): "dark" | "neon" | "violet" | "light" {
  if (ch === "WECHAT") return "neon";
  if (ch === "WEWORK") return "violet";
  if (ch === "PHONE") return "dark";
  return "light";
}

export default function CallSyncScreen() {
  const router = useRouter();
  const { showToast } = useApp();

  const [status, setStatus] = useState<CallCaptureStatus | null>(null);
  const [queue, setQueue] = useState<QueuedCallItem[]>([]);
  const [recentCalls, setRecentCalls] = useState<IngestedCallSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [serverErr, setServerErr] = useState<string | null>(null);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [st, q] = await Promise.all([getCallCaptureStatus(), listPendingCallQueue()]);
      setStatus(st);
      setQueue(q);
      try {
        const calls = await fetchMyIngestedCalls();
        setRecentCalls(calls);
        setServerErr(null);
      } catch (e) {
        setServerErr((e as Error).message);
      }
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Refresh permission/accessibility state whenever user returns from Android Settings
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        loadAll();
      }
    });
    const unsubCapture = subscribeCallCaptured(() => {
      loadAll();
    });
    return () => {
      sub.remove();
      unsubCapture();
    };
  }, [loadAll]);

  const updateCfg = async (patch: Partial<CallCaptureConfig>) => {
    if (!status?.nativeAvailable) {
      showToast("仅支持在 Android 工作手机安装包中配置", "info");
      return;
    }
    try {
      haptic("light");
      const next = await setCallCaptureConfig(patch);
      setStatus(next);
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const handleOpenAccessibility = async () => {
    try {
      await openAccessibilitySettings();
      showToast("请在列表中找到「通话与企微同步服务」并开启", "info");
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const handleOpenAppDetails = async () => {
    try {
      await openAppDetailsSettings();
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const handleRequestPermissions = async () => {
    setBusy("perms");
    try {
      const res = await requestRuntimePermissions();
      await loadAll();
      if (res.allGranted) {
        haptic("success");
        showToast("通话记录与麦克风权限已全部授予");
      } else {
        showToast("仍有部分权限未授予，请前往应用设置允许", "info");
      }
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handlePickFolder = async () => {
    setBusy("folder");
    try {
      const res = await pickSystemRecordingFolder();
      if (res.configured) {
        haptic("success");
        showToast(`已授权录音目录：${res.label || "系统目录"}`);
        await loadAll();
      }
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleBatteryWhitelist = async () => {
    try {
      await requestBatteryOptimizationExemption();
      await loadAll();
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const handleScanFolder = async () => {
    if (!status?.nativeAvailable) return;
    if (!status.safFolderConfigured) {
      showToast("请先选择系统通话录音目录", "info");
      return;
    }
    setBusy("scan");
    try {
      const res = await scanSystemRecordingFolder(48);
      await loadAll();
      haptic("success");
      showToast(res.added > 0 ? `扫描到 ${res.added} 条新录音，已加入待同步队列` : "未发现新的系统通话录音", "info");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleFlushNow = async () => {
    if (!status?.nativeAvailable) return;
    setBusy("flush");
    try {
      const res = await flushCallQueue();
      await loadAll();
      if (res.uploaded > 0 && res.failed === 0) {
        haptic("success");
        showToast(`已成功同步 ${res.uploaded} 条通话至后台 AI 分析`);
      } else if (res.failed > 0) {
        showToast(`已上传 ${res.uploaded} 条，失败 ${res.failed} 条：${res.lastError || ""}`, "error");
      } else {
        showToast("当前没有待上传的本地缓存录音", "info");
      }
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteQueued = async (id: string) => {
    try {
      await deleteQueuedCall(id);
      await loadAll();
      showToast("已移除该本地缓存", "info");
    } catch (e) {
      showToast((e as Error).message, "error");
    }
  };

  const handleSimulateClip = async () => {
    if (!status?.nativeAvailable) return;
    setBusy("sim");
    try {
      await simulateTestClip("WECHAT");
      await loadAll();
      haptic("success");
      showToast("已生成 4 秒微信测试录音，可点击「立即同步上传」验证链路");
    } catch (e) {
      showToast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const nativeOk = !!status?.nativeAvailable;
  const cfg = status?.config;
  const perms = status?.permissions;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回"
          onPress={() => router.back()}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={22} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          通话监听与自动同步
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {loading && !status ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={COLORS.ink} />
          <Text style={styles.mutedText}>正在检查本机权限状态…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 36 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAll(true)} />}
        >
          {/* Active status hero */}
          <View style={styles.darkHero}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                <IconTile size={38} bg={COLORS.charcoal}>
                  <Ionicons
                    name={status?.isRecording ? "radio" : "call-outline"}
                    size={18}
                    color={status?.isRecording || (nativeOk && cfg?.enabled) ? COLORS.neonPulse : COLORS.white}
                  />
                </IconTile>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle}>
                    {!nativeOk
                      ? "仅限 Android 工作手机"
                      : status?.isRecording
                        ? `正在录制 · ${channelShort(status.activeChannel || "PHONE")}`
                        : cfg?.enabled
                          ? "自动监听已就绪"
                          : "监听未开启"}
                  </Text>
                  <Text style={styles.heroSub}>
                    {nativeOk
                      ? `支持普通电话 · 微信语音 · 企业微信 · 待传队列 ${queue.length} 条`
                      : "可在下方查看你近期已同步的通话 AI 分析记录"}
                  </Text>
                </View>
              </View>
              {nativeOk && (
                <Pill
                  text={cfg?.enabled ? "运行中" : "已暂停"}
                  tone={cfg?.enabled ? "neon" : "light"}
                />
              )}
            </View>
          </View>

          {/* Non-Android / Expo Go info banner */}
          {!nativeOk && (
            <View style={styles.infoBanner}>
              <Ionicons name="information-circle-outline" size={20} color={COLORS.violet} style={{ marginTop: 1 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.infoBannerTitle}>
                  {Platform.OS === "android" ? "需要安装正式版 / Dev Client APK" : "iOS / Web 端不支持本地无障碍监听"}
                </Text>
                <Text style={styles.infoBannerText}>
                  {status?.unavailableReason ||
                    "此功能仅在 Android 工作手机打包后的 APK 中生效，用于自动识别普通电话、微信与企业微信通话并同步至园所 AI 质检。"}
                </Text>
              </View>
            </View>
          )}

          {/* 1. 权限与无障碍配置卡 */}
          <SectionBand step={1} title="权限与无障碍配置">
            <View style={styles.card}>
              {/* Row 1: Accessibility */}
              <View style={styles.permRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>无障碍服务（电话 / 微信 / 企业微信）</Text>
                    <StatusPill ok={!!status?.accessibilityEnabled} okText="已开启" warnText="未开启" />
                  </View>
                  <Text style={styles.rowHint}>自动识别微信语音、企业微信及拨号通话起止状态与对方昵称</Text>
                </View>
                <Btn
                  label="去开启无障碍"
                  size="sm"
                  variant={status?.accessibilityEnabled ? "soft" : "primary"}
                  disabled={!nativeOk}
                  onPress={handleOpenAccessibility}
                />
              </View>

              {/* Expandable Android 13+ Restricted Settings 3-step guide */}
              <View style={styles.guideBox}>
                <Pressable
                  onPress={() => setGuideOpen((v) => !v)}
                  style={styles.guideToggle}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                    <Ionicons name="shield-checkmark-outline" size={15} color={COLORS.violet} />
                    <Text style={styles.guideToggleText}>
                      Android 13+ 提示「受限设置」无法勾选？查看 3 步开启指引
                    </Text>
                  </View>
                  <Ionicons name={guideOpen ? "chevron-up" : "chevron-down"} size={16} color={COLORS.ash} />
                </Pressable>
                {guideOpen && (
                  <View style={styles.guideBody}>
                    <Text style={styles.guideStep}>1. 先点击上方「去开启无障碍」尝试点一次，让系统弹出受限提示。</Text>
                    <Text style={styles.guideStep}>2. 点击下方「打开应用信息页」→ 点右上角「⋮」更多菜单 → 选择「允许受限设置」。</Text>
                    <Text style={styles.guideStep}>3. 回到无障碍设置 → 已下载的应用 → 开启「通话与企微同步服务」。</Text>
                    <View style={{ flexDirection: "row", marginTop: 8 }}>
                      <Btn
                        label="打开应用信息页"
                        size="sm"
                        variant="secondary"
                        icon="settings-outline"
                        disabled={!nativeOk}
                        onPress={handleOpenAppDetails}
                      />
                    </View>
                  </View>
                )}
              </View>

              <View style={styles.divider} />

              {/* Row 2: Runtime permissions */}
              <View style={styles.permRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>通话记录与麦克风权限</Text>
                    <StatusPill ok={!!perms?.allGranted} okText="已授权" warnText="待授权" />
                  </View>
                  <Text style={styles.rowHint}>
                    匹配来去电手机号/时长，并在微信/企微通话时录制声音
                  </Text>
                </View>
                <Btn
                  label="一键授权"
                  size="sm"
                  variant={perms?.allGranted ? "soft" : "primary"}
                  loading={busy === "perms"}
                  disabled={!nativeOk}
                  onPress={handleRequestPermissions}
                />
              </View>

              <View style={styles.divider} />

              {/* Row 3: System Recording Folder (SAF) */}
              <View style={styles.permRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>系统通话录音目录</Text>
                    <StatusPill ok={!!status?.safFolderConfigured} okText="已选择" warnText="未配置" />
                  </View>
                  <Text style={styles.rowHint}>
                    {status?.safFolderConfigured
                      ? `已绑定：${status.safFolderLabel || "系统录音文件夹"}`
                      : "华为 / 小米 / OPPO / vivo 高清双向首选（如 MIUI/sound_recorder/call_rec）"}
                  </Text>
                </View>
                <Btn
                  label="选择录音目录"
                  size="sm"
                  variant={status?.safFolderConfigured ? "soft" : "secondary"}
                  loading={busy === "folder"}
                  disabled={!nativeOk}
                  onPress={handlePickFolder}
                />
              </View>

              <View style={styles.divider} />

              {/* Row 4: Battery optimization exemption */}
              <View style={styles.permRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>后台保活（忽略电池优化）</Text>
                    <StatusPill ok={!!status?.batteryOptimizationIgnored} okText="已白名单" warnText="建议开启" />
                  </View>
                  <Text style={styles.rowHint}>防止系统息屏或长时间通话后杀掉同步服务</Text>
                </View>
                <Btn
                  label="加入白名单"
                  size="sm"
                  variant={status?.batteryOptimizationIgnored ? "soft" : "secondary"}
                  disabled={!nativeOk}
                  onPress={handleBatteryWhitelist}
                />
              </View>
            </View>
          </SectionBand>

          {/* 2. 监听渠道开关卡 */}
          <SectionBand step={2} title="监听渠道与策略">
            <View style={styles.card}>
              <SwitchRow
                title="自动监听总开关"
                hint="开启后，结束通话将自动缓存并在联网时静默上传"
                value={!!cfg?.enabled}
                disabled={!nativeOk}
                bold
                onChange={(v) => updateCfg({ enabled: v })}
              />
              <View style={styles.divider} />
              <SwitchRow
                title="普通电话"
                hint="运营商来电 / 去电（优先读取系统录音，匹配通话记录）"
                value={!!cfg?.capturePhone}
                disabled={!nativeOk || !cfg?.enabled}
                onChange={(v) => updateCfg({ capturePhone: v })}
              />
              <View style={styles.divider} />
              <SwitchRow
                title="微信语音通话"
                hint="通过无障碍识别微信语音/视频通话界面与对方昵称"
                value={!!cfg?.captureWechat}
                disabled={!nativeOk || !cfg?.enabled}
                onChange={(v) => updateCfg({ captureWechat: v })}
              />
              <View style={styles.divider} />
              <SwitchRow
                title="企业微信通话"
                hint="通过无障碍识别企微语音/工作电话并自动归档"
                value={!!cfg?.captureWework}
                disabled={!nativeOk || !cfg?.enabled}
                onChange={(v) => updateCfg({ captureWework: v })}
              />
            </View>

            <View style={[styles.card, { marginTop: 10 }]}>
              <SwitchRow
                title="优先读取系统自带通话录音"
                hint="挂断 3 秒后自动扫描已授权录音目录，获取高清双向原声"
                value={!!cfg?.useSystemFolder}
                disabled={!nativeOk}
                onChange={(v) => updateCfg({ useSystemFolder: v })}
              />
              <View style={styles.divider} />
              <SwitchRow
                title="无障碍兜底录制"
                hint="适配微信/企微通话，以及未配置系统录音目录的普通电话机型"
                value={!!cfg?.useAccessibilityRecorder}
                disabled={!nativeOk}
                onChange={(v) => updateCfg({ useAccessibilityRecorder: v })}
              />
            </View>

            <Text style={styles.subLabel}>默认业务归类</Text>
            <View style={{ gap: 8 }}>
              {CALL_TYPE_OPTIONS.map((opt) => {
                const active = (cfg?.defaultCallType || "AUTO") === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    disabled={!nativeOk}
                    onPress={() => updateCfg({ defaultCallType: opt.value })}
                    style={[styles.radioCard, active && styles.radioCardOn, !nativeOk && { opacity: 0.6 }]}
                  >
                    <View style={[styles.radioDot, active && styles.radioDotOn]}>
                      {active && <View style={styles.radioDotInner} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.radioLabel}>{opt.label}</Text>
                      <Text style={styles.rowHint}>{opt.hint}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </SectionBand>

          {/* 3. 本地缓存队列 & 同步记录卡 */}
          <SectionBand
            step={3}
            title="本地缓存队列与同步记录"
            right={<Pill text={`待传 ${queue.length} 条`} tone={queue.length > 0 ? "amber" : "light"} />}
          >
            <View style={styles.card}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>本地待上传队列（{queue.length} 条）</Text>
                  <Text style={styles.rowHint}>
                    弱网或离线时自动暂存手机私有目录，回到 App 或网络恢复后自动上传
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                <Btn
                  label="扫描系统录音"
                  variant="secondary"
                  icon="folder-open-outline"
                  loading={busy === "scan"}
                  disabled={!nativeOk}
                  onPress={handleScanFolder}
                  style={{ flex: 1 }}
                />
                <Btn
                  label="立即同步上传"
                  variant="primary"
                  icon="cloud-upload-outline"
                  loading={busy === "flush"}
                  disabled={!nativeOk}
                  onPress={handleFlushNow}
                  style={{ flex: 1 }}
                />
              </View>

              {nativeOk && (
                <View style={{ marginTop: 8, alignItems: "flex-end" }}>
                  <Btn
                    label="生成测试录音验证上传"
                    size="sm"
                    variant="ghost"
                    icon="flask-outline"
                    loading={busy === "sim"}
                    onPress={handleSimulateClip}
                  />
                </View>
              )}

              {queue.length > 0 && (
                <View style={{ marginTop: 12, gap: 8 }}>
                  {queue.map((item) => (
                    <View key={item.id} style={styles.queueItem}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.rowTitleLine}>
                          <Pill text={channelShort(item.channel)} tone={channelTone(item.channel)} />
                          <Text style={styles.queuePeer} numberOfLines={1}>
                            {item.peerName || maskPhoneDisplay(item.peerPhone)}
                          </Text>
                        </View>
                        <Text style={styles.rowHint}>
                          {formatDurationCN(item.durationSec)} · {formatTimeShort(item.calledAt)} ·{" "}
                          {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                        </Text>
                      </View>
                      <Pressable
                        accessibilityLabel="删除本地缓存"
                        onPress={() => handleDeleteQueued(item.id)}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="trash-outline" size={17} color={COLORS.ash} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Recent server-synced calls */}
            <Text style={styles.subLabel}>近期已同步通话（云端 AI 分析）</Text>
            {serverErr ? (
              <View style={styles.emptyBox}>
                <Text style={styles.rowHint}>暂无法拉取云端记录：{serverErr}</Text>
              </View>
            ) : recentCalls.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="cloud-done-outline" size={22} color={COLORS.ash} />
                <Text style={styles.rowHint}>暂无同步记录，通话结束后将自动出现在这里</Text>
              </View>
            ) : (
              <View style={styles.card}>
                {recentCalls.map((call, idx) => {
                  const st = STATUS_META[call.status] || { label: call.status, tone: "light" as const };
                  const displayPeer = call.peerName
                    ? `${call.peerName}${call.peerPhoneMasked || call.peerPhone ? ` · ${call.peerPhoneMasked || maskPhoneDisplay(call.peerPhone)}` : ""}`
                    : call.peerPhoneMasked || maskPhoneDisplay(call.peerPhone);
                  return (
                    <View key={call.id}>
                      {idx > 0 && <View style={styles.divider} />}
                      <View style={styles.callRow}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <View style={styles.rowTitleLine}>
                            <Pill text={channelShort(call.channel)} tone={channelTone(call.channel)} />
                            <Text style={styles.callPeer} numberOfLines={1}>
                              {displayPeer}
                            </Text>
                          </View>
                          <Text style={styles.rowHint}>
                            {formatDurationCN(call.durationSec)} · {formatTimeShort(call.calledAt)}
                            {call.analysis?.staffOverallScore != null ? ` · 质检 ${call.analysis.staffOverallScore}分` : ""}
                          </Text>
                          {!!(call.analysis?.summary || call.summary) && (
                            <Text style={styles.callSummary} numberOfLines={2}>
                              {call.analysis?.summary || call.summary}
                            </Text>
                          )}
                        </View>
                        <Pill text={st.label} tone={st.tone} />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </SectionBand>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function StatusPill({ ok, okText, warnText }: { ok: boolean; okText: string; warnText: string }) {
  return (
    <View
      style={[
        styles.statusBadge,
        ok
          ? { backgroundColor: "#E8F8EE", borderColor: "#9AE2B4" }
          : { backgroundColor: "#FFF7DB", borderColor: "#F6B60B" },
      ]}
    >
      <View style={[styles.statusDot, { backgroundColor: ok ? "#10B981" : "#D97706" }]} />
      <Text style={[styles.statusText, { color: ok ? "#0B7A43" : "#7A5700" }]}>
        {ok ? okText : warnText}
      </Text>
    </View>
  );
}

function SwitchRow({
  title,
  hint,
  value,
  disabled,
  bold,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  bold?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={[styles.switchRow, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1, gap: 2, paddingRight: 10 }}>
        <Text style={[styles.rowTitle, bold && { fontWeight: "700" }]}>{title}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: COLORS.fog, true: COLORS.black }}
        thumbColor={value ? COLORS.neonPulse : COLORS.white}
      />
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: COLORS.canvas },
    topBar: {
      height: 54,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.fog,
      backgroundColor: COLORS.canvas,
    },
    backBtn: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: RADIUS.button,
    },
    topTitle: { fontSize: 17, fontWeight: "600", color: COLORS.ink, flex: 1, textAlign: "center" },
    centerBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
    mutedText: { fontSize: 13, color: COLORS.ash },
    darkHero: {
      backgroundColor: COLORS.black,
      paddingHorizontal: 16,
      paddingVertical: 18,
    },
    heroTitle: { fontSize: 18, fontWeight: "700", color: COLORS.white },
    heroSub: { fontSize: 12.5, color: "#CBD5E1", marginTop: 3 },
    infoBanner: {
      marginHorizontal: 16,
      marginTop: 14,
      padding: 12,
      borderRadius: RADIUS.card,
      borderWidth: 1,
      borderColor: "#DFCFFF",
      backgroundColor: "#F4EEFF",
      flexDirection: "row",
      gap: 10,
      alignItems: "flex-start",
    },
    infoBannerTitle: { fontSize: 13.5, fontWeight: "600", color: COLORS.ink },
    infoBannerText: { fontSize: 12.5, lineHeight: 18, color: COLORS.graphite },
    card: {
      backgroundColor: COLORS.white,
      borderRadius: RADIUS.card,
      borderWidth: 1,
      borderColor: COLORS.fog,
      padding: 14,
      ...LIGHT_SHADOW,
    },
    permRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    rowTitleLine: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
    },
    rowTitle: { fontSize: 14.5, fontWeight: "500", color: COLORS.ink },
    rowHint: { fontSize: 12, lineHeight: 17, color: COLORS.ash },
    divider: { height: 1, backgroundColor: COLORS.fog, marginVertical: 12 },
    statusBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: RADIUS.pill,
      borderWidth: 1,
    },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { fontSize: 11, fontWeight: "600" },
    guideBox: {
      marginTop: 10,
      borderRadius: RADIUS.input,
      backgroundColor: COLORS.subtle,
      borderWidth: 1,
      borderColor: COLORS.fog,
      overflow: "hidden",
    },
    guideToggle: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 10,
      paddingVertical: 9,
      gap: 8,
    },
    guideToggleText: { fontSize: 12.5, fontWeight: "500", color: COLORS.violet, flex: 1 },
    guideBody: {
      paddingHorizontal: 10,
      paddingBottom: 10,
      gap: 5,
    },
    guideStep: { fontSize: 12, lineHeight: 18, color: COLORS.graphite },
    subLabel: { fontSize: 13, color: COLORS.ash, marginTop: 14, marginBottom: 8 },
    radioCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      borderRadius: RADIUS.card,
      borderWidth: 1,
      borderColor: COLORS.fog,
      backgroundColor: COLORS.white,
    },
    radioCardOn: {
      borderColor: COLORS.ink,
      borderWidth: 1.5,
    },
    radioDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.5,
      borderColor: COLORS.ash,
      alignItems: "center",
      justifyContent: "center",
    },
    radioDotOn: { borderColor: COLORS.black },
    radioDotInner: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.black },
    radioLabel: { fontSize: 14, fontWeight: "500", color: COLORS.ink },
    queueItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 10,
      borderRadius: RADIUS.input,
      backgroundColor: COLORS.subtle,
      borderWidth: 1,
      borderColor: COLORS.fog,
    },
    queuePeer: { fontSize: 13.5, fontWeight: "500", color: COLORS.ink, flexShrink: 1 },
    emptyBox: {
      padding: 20,
      borderRadius: RADIUS.card,
      borderWidth: 1,
      borderColor: COLORS.fog,
      backgroundColor: COLORS.white,
      alignItems: "center",
      gap: 6,
    },
    callRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
    },
    callPeer: { fontSize: 14, fontWeight: "600", color: COLORS.ink, flexShrink: 1 },
    callSummary: { fontSize: 12.5, lineHeight: 18, color: COLORS.graphite, marginTop: 2 },
  }),
);
