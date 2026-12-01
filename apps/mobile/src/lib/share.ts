import { Linking, Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { authHeaders, resolveUrl } from "./api";

export function haptic(kind: "light" | "success" = "light") {
  if (Platform.OS === "web") return;
  if (kind === "success") {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } else {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export async function copyToClipboard(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
  haptic("light");
}

export async function shareText(message: string, title?: string): Promise<void> {
  if (Platform.OS === "web") {
    await copyToClipboard(message);
    return;
  }
  await Share.share({ message, title });
}

export async function openExternalUrl(pathOrUrl: string): Promise<void> {
  const url = resolveUrl(pathOrUrl);
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await Linking.openURL(url);
}

/**
 * Download PNG/PDF from the backend and invoke the native Android/iOS share sheet
 * (Save Image / Save to Files / Send to WeChat). On web, triggers a direct download.
 */
export async function downloadAndShareFile(
  pathOrUrl: string,
  filename: string,
  mimeType: "image/png" | "application/pdf",
): Promise<void> {
  const url = resolveUrl(pathOrUrl);
  if (Platform.OS === "web") {
    if (typeof document !== "undefined") {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    return;
  }

  const safe = filename.replace(/[\\/:*?"<>|\s]+/g, "_");
  const dest = new File(Paths.cache, `${Date.now()}_${safe}`);
  const downloaded = await File.downloadFileAsync(url, dest, {
    headers: authHeaders(),
    idempotent: true,
  });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(downloaded.uri, {
      mimeType,
      dialogTitle: filename,
      UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : "public.png",
    });
  } else {
    await Linking.openURL(url);
  }
}
