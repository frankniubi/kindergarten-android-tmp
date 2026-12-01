import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { uploadDataUrl } from "./api";

export interface PickedImage {
  localUri: string;
  dataUrl: string;
}

/** Long edge for uploads: plenty for the A4 report and the VLM, and a few hundred KB on 4G. */
const MAX_EDGE = 1600;

/** Downscale a picked photo on the device (full-resolution phone photos are 5–15 MB). */
async function toPicked(a: ImagePicker.ImagePickerAsset): Promise<PickedImage | null> {
  const w = a.width || 0;
  const h = a.height || 0;
  if (Math.max(w, h) > MAX_EDGE) {
    try {
      const ctx = ImageManipulator.manipulate(a.uri);
      ctx.resize(w >= h ? { width: MAX_EDGE, height: null } : { width: null, height: MAX_EDGE });
      const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.82, format: SaveFormat.JPEG, base64: true });
      if (out.base64) return { localUri: out.uri, dataUrl: `data:image/jpeg;base64,${out.base64}` };
    } catch {
      /* fall back to the original file */
    }
  }
  const dataUrl = await uriToDataUrl(a.uri, a.mimeType || "image/jpeg");
  return dataUrl ? { localUri: a.uri, dataUrl } : null;
}

export async function pickPhotosFromLibrary(maxCount = 3): Promise<PickedImage[]> {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error("请在系统设置中允许访问相册");
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: maxCount > 1,
    selectionLimit: maxCount,
    quality: 0.85,
  });
  if (result.canceled) return [];
  const out: PickedImage[] = [];
  for (const a of result.assets.slice(0, maxCount)) {
    const picked = await toPicked(a);
    if (picked) out.push(picked);
  }
  return out;
}

export async function takePhotoWithCamera(): Promise<PickedImage | null> {
  if (Platform.OS === "web") {
    const picked = await pickPhotosFromLibrary(1);
    return picked[0] || null;
  }
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error("请在系统设置中允许使用相机");
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    quality: 0.85,
  });
  if (result.canceled || !result.assets[0]) return null;
  return toPicked(result.assets[0]);
}

export async function uriToBase64(uri: string): Promise<string> {
  if (Platform.OS === "web") {
    const res = await fetch(uri);
    const blob = await res.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const s = String(reader.result || "");
        const idx = s.indexOf(",");
        resolve(idx >= 0 ? s.slice(idx + 1) : s);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  const f = new File(uri);
  return f.base64();
}

export async function uriToDataUrl(uri: string, mime = "image/jpeg"): Promise<string | null> {
  if (uri.startsWith("data:")) return uri;
  try {
    const b64 = await uriToBase64(uri);
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

export async function uploadPickedImage(img: PickedImage) {
  return uploadDataUrl(img.dataUrl, "photos");
}
