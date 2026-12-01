import { NativeEventEmitter, NativeModules, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CallChannel, CallDirection, CallStatus, CallType } from "@tracy/shared";
import { apiFetch, hasSession } from "./api";

const STORAGE_SYNC_LOG = "kg_call_sync_log";
const MAX_SYNC_LOG = 30;

export type DefaultCallType = "AUTO" | "SALES" | "PARENT_TEACHER";

export interface CallCaptureConfig {
  enabled: boolean;
  capturePhone: boolean;
  captureWechat: boolean;
  captureWework: boolean;
  useSystemFolder: boolean;
  useAccessibilityRecorder: boolean;
  defaultCallType: DefaultCallType;
  safTreeUri: string;
}

export interface CallCapturePermissions {
  readPhoneState: boolean;
  readCallLog: boolean;
  recordAudio: boolean;
  readAudio: boolean;
  postNotifications: boolean;
  allGranted: boolean;
}

export interface CallCaptureStatus {
  nativeAvailable: boolean;
  unavailableReason?: string;
  accessibilityEnabled: boolean;
  permissions: CallCapturePermissions;
  batteryOptimizationIgnored: boolean;
  safFolderConfigured: boolean;
  safFolderLabel: string;
  isRecording: boolean;
  activeChannel: "PHONE" | "WECHAT" | "WEWORK" | null;
  pendingCount: number;
  androidSdkInt: number;
  manufacturer: string;
  config: CallCaptureConfig;
}

export interface QueuedCallItem {
  id: string;
  channel: "PHONE" | "WECHAT" | "WEWORK";
  direction: CallDirection;
  peerPhone: string | null;
  peerName: string | null;
  durationSec: number;
  calledAt: string;
  clientHash: string;
  provider: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  createdAt: string;
}

export interface LocalSyncLogEntry {
  id: string;
  channel: string;
  peerName: string | null;
  peerPhone: string | null;
  durationSec: number;
  status: "OK" | "DUPLICATE" | "ERROR";
  error?: string;
  syncedAt: string;
}

export interface IngestedCallSummary {
  id: string;
  channel: CallChannel;
  callType?: CallType;
  direction?: CallDirection;
  peerPhone?: string | null;
  peerPhoneMasked?: string | null;
  peerName?: string | null;
  durationSec: number;
  calledAt: string;
  status: CallStatus;
  error?: string | null;
  summary?: string | null;
  analysis?: {
    summary?: string | null;
    staffOverallScore?: number | null;
    riskLevel?: string | null;
  } | null;
}

export interface FlushResult {
  uploaded: number;
  failed: number;
  skipped: number;
  lastError: string | null;
}

interface NativeCallCaptureSpec {
  getStatus(): Promise<CallCaptureStatus>;
  setConfig(config: Partial<CallCaptureConfig>): Promise<CallCaptureStatus>;
  openAccessibilitySettings(): Promise<boolean>;
  openAppDetailsSettings(): Promise<boolean>;
  requestRuntimePermissions(): Promise<CallCapturePermissions>;
  requestBatteryOptimizationExemption(): Promise<boolean>;
  pickSystemRecordingFolder(): Promise<{
    configured: boolean;
    cancelled?: boolean;
    uri?: string;
    label?: string;
  }>;
  scanSystemRecordingFolder(sinceHours: number): Promise<{ added: number; pendingCount: number }>;
  listPendingQueue(): Promise<QueuedCallItem[]>;
  readQueuedFileBase64(id: string): Promise<string>;
  markUploaded(id: string): Promise<boolean>;
  deleteQueuedItem(id: string): Promise<boolean>;
  simulateTestClip(channel: string): Promise<QueuedCallItem>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

const DEFAULT_CONFIG: CallCaptureConfig = {
  enabled: false,
  capturePhone: true,
  captureWechat: true,
  captureWework: true,
  useSystemFolder: true,
  useAccessibilityRecorder: true,
  defaultCallType: "AUTO",
  safTreeUri: "",
};

const DEFAULT_PERMS: CallCapturePermissions = {
  readPhoneState: false,
  readCallLog: false,
  recordAudio: false,
  readAudio: false,
  postNotifications: false,
  allGranted: false,
};

function getNativeModule(): NativeCallCaptureSpec | null {
  if (Platform.OS !== "android") return null;
  const mod = (NativeModules as { CallCaptureModule?: NativeCallCaptureSpec }).CallCaptureModule;
  return mod && typeof mod.getStatus === "function" ? mod : null;
}

export function isNativeCallCaptureAvailable(): boolean {
  return getNativeModule() !== null;
}

function unavailableStatus(): CallCaptureStatus {
  const reason =
    Platform.OS !== "android"
      ? "当前为 iOS / Web 端：系统限制仅支持在 Android 工作手机（Release / Dev Client APK 安装包）中启用无障碍通话与微信/企微监听。"
      : "当前运行环境不含原生通话监听模块（如 Expo Go）。请安装打包后的 Android 正式版或 Dev Client APK 以启用无障碍监听。";

  return {
    nativeAvailable: false,
    unavailableReason: reason,
    accessibilityEnabled: false,
    permissions: { ...DEFAULT_PERMS },
    batteryOptimizationIgnored: false,
    safFolderConfigured: false,
    safFolderLabel: "",
    isRecording: false,
    activeChannel: null,
    pendingCount: 0,
    androidSdkInt: typeof Platform.Version === "number" ? Platform.Version : 0,
    manufacturer: "",
    config: { ...DEFAULT_CONFIG },
  };
}

export async function getCallCaptureStatus(): Promise<CallCaptureStatus> {
  const mod = getNativeModule();
  if (!mod) return unavailableStatus();
  return mod.getStatus();
}

export async function setCallCaptureConfig(patch: Partial<CallCaptureConfig>): Promise<CallCaptureStatus> {
  const mod = getNativeModule();
  if (!mod) return unavailableStatus();
  return mod.setConfig(patch);
}

export async function openAccessibilitySettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.openAccessibilitySettings();
}

export async function openAppDetailsSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.openAppDetailsSettings();
}

export async function requestRuntimePermissions(): Promise<CallCapturePermissions> {
  const mod = getNativeModule();
  if (!mod) return { ...DEFAULT_PERMS };
  return mod.requestRuntimePermissions();
}

export async function requestBatteryOptimizationExemption(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.requestBatteryOptimizationExemption();
}

export async function pickSystemRecordingFolder(): Promise<{
  configured: boolean;
  cancelled?: boolean;
  uri?: string;
  label?: string;
}> {
  const mod = getNativeModule();
  if (!mod) return { configured: false, cancelled: true };
  return mod.pickSystemRecordingFolder();
}

export async function scanSystemRecordingFolder(
  sinceHours = 24,
): Promise<{ added: number; pendingCount: number }> {
  const mod = getNativeModule();
  if (!mod) return { added: 0, pendingCount: 0 };
  return mod.scanSystemRecordingFolder(sinceHours);
}

export async function listPendingCallQueue(): Promise<QueuedCallItem[]> {
  const mod = getNativeModule();
  if (!mod) return [];
  return mod.listPendingQueue();
}

export async function deleteQueuedCall(id: string): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  return mod.deleteQueuedItem(id);
}

export async function simulateTestClip(
  channel: "PHONE" | "WECHAT" | "WEWORK" = "WECHAT",
): Promise<QueuedCallItem | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  return mod.simulateTestClip(channel);
}

export function subscribeCallCaptured(
  listener: (event: { id: string; channel: string }) => void,
): () => void {
  const mod = getNativeModule();
  if (!mod) return () => {};
  const emitter = new NativeEventEmitter(mod);
  const sub = emitter.addListener("onCallCaptured", (ev: { id?: string; channel?: string }) => {
    listener({ id: ev?.id || "", channel: ev?.channel || "PHONE" });
  });
  return () => sub.remove();
}

async function appendSyncLog(entry: LocalSyncLogEntry): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_SYNC_LOG);
    const list: LocalSyncLogEntry[] = raw ? JSON.parse(raw) : [];
    const next = [entry, ...list].slice(0, MAX_SYNC_LOG);
    await AsyncStorage.setItem(STORAGE_SYNC_LOG, JSON.stringify(next));
  } catch {
    /* ignore storage errors */
  }
}

export async function getLocalSyncLog(): Promise<LocalSyncLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_SYNC_LOG);
    return raw ? (JSON.parse(raw) as LocalSyncLogEntry[]) : [];
  } catch {
    return [];
  }
}

// Concurrency-safe mutex so overlapping AppState/event/manual triggers never double-upload.
let activeFlush: Promise<FlushResult> | null = null;

export function flushCallQueue(): Promise<FlushResult> {
  if (activeFlush) return activeFlush;
  activeFlush = runFlushQueue().finally(() => {
    activeFlush = null;
  });
  return activeFlush;
}

async function runFlushQueue(): Promise<FlushResult> {
  const mod = getNativeModule();
  if (!mod || !hasSession()) {
    return { uploaded: 0, failed: 0, skipped: 0, lastError: null };
  }

  let uploaded = 0;
  let failed = 0;
  let skipped = 0;
  let lastError: string | null = null;

  try {
    const [status, items] = await Promise.all([mod.getStatus(), mod.listPendingQueue()]);
    if (!items.length) return { uploaded: 0, failed: 0, skipped: 0, lastError: null };

    const explicitCallType =
      status.config.defaultCallType === "SALES" || status.config.defaultCallType === "PARENT_TEACHER"
        ? status.config.defaultCallType
        : undefined;

    for (const item of items) {
      if (!hasSession()) {
        skipped += 1;
        continue;
      }
      try {
        const audioBase64 = await mod.readQueuedFileBase64(item.id);
        const body: Record<string, unknown> = {
          audioBase64,
          mime: item.mime || "audio/mp4",
          fileName: item.fileName || `${item.id}.m4a`,
          channel: item.channel,
          direction: item.direction,
          peerPhone: item.peerPhone,
          peerName: item.peerName,
          durationSec: item.durationSec,
          calledAt: item.calledAt,
          clientHash: item.clientHash,
          provider: item.provider || "android_work_phone",
        };
        if (explicitCallType) {
          body.callType = explicitCallType;
        }

        const res = await apiFetch<{ duplicate?: boolean; deduplicated?: boolean }>("/api/calls/ingest", {
          method: "POST",
          body,
          timeoutMs: 120000,
        });

        await mod.markUploaded(item.id);
        uploaded += 1;
        await appendSyncLog({
          id: item.id,
          channel: item.channel,
          peerName: item.peerName,
          peerPhone: item.peerPhone,
          durationSec: item.durationSec,
          status: res?.duplicate || res?.deduplicated ? "DUPLICATE" : "OK",
          syncedAt: new Date().toISOString(),
        });
      } catch (e) {
        failed += 1;
        const msg = (e as Error).message || "上传失败";
        lastError = msg;
        await appendSyncLog({
          id: item.id,
          channel: item.channel,
          peerName: item.peerName,
          peerPhone: item.peerPhone,
          durationSec: item.durationSec,
          status: "ERROR",
          error: msg,
          syncedAt: new Date().toISOString(),
        });
      }
    }
  } catch (e) {
    lastError = (e as Error).message || "同步异常";
  }

  return { uploaded, failed, skipped, lastError };
}

export async function fetchMyIngestedCalls(): Promise<IngestedCallSummary[]> {
  if (!hasSession()) return [];
  const res = await apiFetch<{ calls?: IngestedCallSummary[]; items?: IngestedCallSummary[] } | IngestedCallSummary[]>(
    "/api/calls/ingest",
  );
  if (Array.isArray(res)) return res;
  return res?.calls || res?.items || [];
}

export function maskPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return "未知号码";
  const clean = phone.trim();
  if (clean.includes("*")) return clean;
  if (clean.length >= 11) {
    return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
  }
  if (clean.length >= 7) {
    return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
  }
  return clean;
}

export function formatDurationCN(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r > 0 ? `${m}分${r}秒` : `${m}分钟`;
}
