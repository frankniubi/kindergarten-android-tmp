import React, { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { apiFetch } from "../lib/api";
import { uriToBase64 } from "../lib/media";
import { COLORS, RADIUS, themed } from "../lib/theme";
import { haptic } from "../lib/share";

export function VoiceRecordButton({
  hint,
  onTranscript,
  onError,
  label = "点按开始语音口述",
}: {
  hint?: string;
  onTranscript: (text: string) => void;
  onError?: (msg: string) => void;
  label?: string;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopAndTranscribe = async () => {
    stopTimer();
    const duration = (Date.now() - startedAtRef.current) / 1000;
    setRecording(false);
    try {
      await recorder.stop();
      if (duration < 0.8) {
        onError?.("录音时间太短，请多说几句");
        return;
      }
      const uri = recorder.uri;
      if (!uri) {
        onError?.("未获取到录音文件，请重试");
        return;
      }
      setProcessing(true);
      const b64 = await uriToBase64(uri);
      const mime = Platform.OS === "web" ? "audio/webm" : "audio/mp4";
      const res = await apiFetch<{ transcript: string }>("/api/ai/asr", {
        body: { audioBase64: b64, mime, hint },
        timeoutMs: 60000,
      });
      if (!res.transcript) {
        onError?.("没有听清，再说一次试试");
      } else {
        haptic("success");
        onTranscript(res.transcript);
      }
    } catch (e) {
      onError?.((e as Error).message || "语音转写失败，可直接打字或用输入法语音键");
    } finally {
      setProcessing(false);
    }
  };

  const toggle = async () => {
    if (processing) return;
    if (!recording) {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          onError?.("未获得麦克风权限，可直接用手机输入法语音键");
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
        await recorder.prepareToRecordAsync();
        recorder.record();
        haptic("light");
        startedAtRef.current = Date.now();
        setSeconds(0);
        setRecording(true);
        timerRef.current = setInterval(() => {
          const s = Math.floor((Date.now() - startedAtRef.current) / 1000);
          setSeconds(s);
          if (s >= 60) stopAndTranscribe();
        }, 300);
      } catch {
        onError?.("当前环境不支持录音，可直接打字或点击下方示例");
      }
    } else {
      await stopAndTranscribe();
    }
  };

  return (
    <Pressable
      onPress={toggle}
      disabled={processing}
      style={({ pressed }) => [
        styles.btn,
        recording && styles.btnRecording,
        (processing || pressed) && { opacity: 0.86 },
      ]}
    >
      {processing ? (
        <ActivityIndicator size="small" color={COLORS.neonPulse} />
      ) : (
        <Ionicons
          name={recording ? "stop" : "mic-outline"}
          size={18}
          color={recording ? COLORS.white : COLORS.neonPulse}
        />
      )}
      <Text style={styles.text}>
        {processing ? "语音转写中…" : recording ? `停止并转写 · ${seconds}s` : label}
      </Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  btn: {
    height: 44,
    borderRadius: RADIUS.button,
    backgroundColor: COLORS.black,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnRecording: {
    backgroundColor: COLORS.danger,
  },
  text: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "500",
  },
}));
