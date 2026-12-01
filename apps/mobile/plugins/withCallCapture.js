// Expo Config Plugin for Android native Call / WeChat / WeCom capture & sync.
// Strictly Android-only: never modifies iOS or Web build outputs.
const fs = require("fs");
const path = require("path");

let configPlugins;
try {
  configPlugins = require("expo/config-plugins");
} catch {
  configPlugins = require("@expo/config-plugins");
}

const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = configPlugins;

const PACKAGE_DIR_REL = path.join("com", "kindergarten", "callcapture");
const FULL_PACKAGE_NAME = "com.kindergarten.callcapture";

const REQUIRED_PERMISSIONS = [
  { name: "android.permission.READ_PHONE_STATE" },
  { name: "android.permission.READ_CALL_LOG" },
  { name: "android.permission.READ_MEDIA_AUDIO" },
  { name: "android.permission.READ_EXTERNAL_STORAGE", maxSdkVersion: "32" },
  { name: "android.permission.FOREGROUND_SERVICE" },
  { name: "android.permission.FOREGROUND_SERVICE_MICROPHONE" },
  { name: "android.permission.FOREGROUND_SERVICE_DATA_SYNC" },
  { name: "android.permission.POST_NOTIFICATIONS" },
  { name: "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" },
];

const ACCESSIBILITY_PACKAGES = [
  // Standard / AOSP / Google dialers
  "com.android.incallui",
  "com.android.dialer",
  "com.google.android.dialer",
  "com.android.server.telecom",
  // Huawei / Honor
  "com.huawei.contacts",
  "com.hihonor.contacts",
  "com.android.contacts",
  // Xiaomi / MIUI / HyperOS
  "com.miui.phone",
  "com.android.phone",
  // OPPO / OnePlus / Realme (ColorOS)
  "com.coloros.incallui",
  "com.oplus.incallui",
  // vivo / iQOO (OriginOS / FuntouchOS)
  "com.vivo.incallui",
  "com.bbk.incallui",
  // Samsung (OneUI)
  "com.samsung.android.incallui",
  "com.samsung.android.dialer",
  // WeChat & WeCom (企业微信)
  "com.tencent.mm",
  "com.tencent.wework",
];

const ACCESSIBILITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagReportViewIds|flagRetrieveInteractiveWindows"
    android:canRetrieveWindowContent="true"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="250"
    android:packageNames="${ACCESSIBILITY_PACKAGES.join(",")}" />
`;

const STRINGS_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="accessibility_service_description">用于工作手机自动识别普通电话、微信语音通话及企业微信通话起止状态，并同步至园所 AI 通话质检与家校沟通系统。仅在已开启同步且处于通话界面时工作，不采集无关页面内容。</string>
</resources>
`;

function ensurePermission(manifest, perm) {
  manifest["uses-permission"] = manifest["uses-permission"] || [];
  const list = manifest["uses-permission"];
  const existing = list.find((item) => item?.$?.["android:name"] === perm.name);
  if (existing) {
    if (perm.maxSdkVersion && !existing.$["android:maxSdkVersion"]) {
      existing.$["android:maxSdkVersion"] = perm.maxSdkVersion;
    }
    return;
  }
  const attrs = { "android:name": perm.name };
  if (perm.maxSdkVersion) {
    attrs["android:maxSdkVersion"] = perm.maxSdkVersion;
  }
  list.push({ $: attrs });
}

function upsertByName(list, name, entry) {
  const idx = list.findIndex((item) => item?.$?.["android:name"] === name);
  if (idx >= 0) {
    list[idx] = entry;
  } else {
    list.push(entry);
  }
}

function addAndroidManifestComponents(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    for (const perm of REQUIRED_PERMISSIONS) {
      ensurePermission(manifest, perm);
    }

    const app = manifest.application?.[0];
    if (!app) return mod;

    app.service = app.service || [];
    app.receiver = app.receiver || [];

    const accessibilityName = `${FULL_PACKAGE_NAME}.CallAccessibilityService`;
    upsertByName(app.service, accessibilityName, {
      $: {
        "android:name": accessibilityName,
        "android:label": "通话与企微同步服务",
        "android:permission": "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [
            {
              $: {
                "android:name": "android.accessibilityservice.AccessibilityService",
              },
            },
          ],
        },
      ],
      "meta-data": [
        {
          $: {
            "android:name": "android.accessibilityservice",
            "android:resource": "@xml/call_accessibility_config",
          },
        },
      ],
    });

    const fgServiceName = `${FULL_PACKAGE_NAME}.CallCaptureForegroundService`;
    upsertByName(app.service, fgServiceName, {
      $: {
        "android:name": fgServiceName,
        "android:exported": "false",
        "android:foregroundServiceType": "microphone|dataSync",
      },
    });

    const receiverName = `${FULL_PACKAGE_NAME}.PhoneStateReceiver`;
    upsertByName(app.receiver, receiverName, {
      $: {
        "android:name": receiverName,
        "android:exported": "true",
      },
      "intent-filter": [
        {
          action: [
            {
              $: {
                "android:name": "android.intent.action.PHONE_STATE",
              },
            },
          ],
        },
      ],
    });

    return mod;
  });
}

function copyNativeSourcesAndResources(config) {
  return withDangerousMod(config, [
    "android",
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const androidMainDir = path.join(mod.modRequest.platformProjectRoot, "app", "src", "main");

      // 1. Write accessibility config XML & Chinese description string resource
      const resXmlDir = path.join(androidMainDir, "res", "xml");
      const resValuesDir = path.join(androidMainDir, "res", "values");
      fs.mkdirSync(resXmlDir, { recursive: true });
      fs.mkdirSync(resValuesDir, { recursive: true });

      fs.writeFileSync(
        path.join(resXmlDir, "call_accessibility_config.xml"),
        ACCESSIBILITY_CONFIG_XML,
        "utf8"
      );
      fs.writeFileSync(
        path.join(resValuesDir, "call_capture_strings.xml"),
        STRINGS_XML,
        "utf8"
      );

      // 2. Copy all Kotlin native module files
      const srcKotlinDir = path.join(projectRoot, "native", "android", PACKAGE_DIR_REL);
      const dstKotlinDir = path.join(androidMainDir, "java", PACKAGE_DIR_REL);
      fs.mkdirSync(dstKotlinDir, { recursive: true });

      if (fs.existsSync(srcKotlinDir)) {
        const entries = fs.readdirSync(srcKotlinDir);
        for (const file of entries) {
          if (!file.endsWith(".kt")) continue;
          fs.copyFileSync(path.join(srcKotlinDir, file), path.join(dstKotlinDir, file));
        }
      }

      return mod;
    },
  ]);
}

function registerPackageInMainApplication(config) {
  return withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    const isKotlin = mod.modResults.language === "kt";
    const importLine = isKotlin
      ? `import ${FULL_PACKAGE_NAME}.CallCapturePackage`
      : `import ${FULL_PACKAGE_NAME}.CallCapturePackage;`;

    if (!contents.includes(`${FULL_PACKAGE_NAME}.CallCapturePackage`)) {
      if (contents.includes("import com.facebook.react.PackageList")) {
        contents = contents.replace(
          /import com\.facebook\.react\.PackageList;?/,
          (match) => `${match}\n${importLine}`
        );
      } else {
        contents = contents.replace(/^(package [^\n]+\n)/, `$1\n${importLine}\n`);
      }
    }

    if (!contents.includes("CallCapturePackage()")) {
      if (isKotlin) {
        if (contents.includes("PackageList(this).packages.apply {")) {
          contents = contents.replace(
            "PackageList(this).packages.apply {",
            "PackageList(this).packages.apply {\n            add(CallCapturePackage())"
          );
        } else if (contents.includes("val packages = PackageList(this).packages")) {
          contents = contents.replace(
            "val packages = PackageList(this).packages",
            "val packages = PackageList(this).packages\n          packages.add(CallCapturePackage())"
          );
        } else if (/return\s+PackageList\(this\)\.packages/.test(contents)) {
          contents = contents.replace(
            /return\s+PackageList\(this\)\.packages/,
            "return PackageList(this).packages.apply { add(CallCapturePackage()) }"
          );
        }
      } else {
        if (contents.includes("List<ReactPackage> packages = new PackageList(this).getPackages();")) {
          contents = contents.replace(
            "List<ReactPackage> packages = new PackageList(this).getPackages();",
            "List<ReactPackage> packages = new PackageList(this).getPackages();\n      packages.add(new CallCapturePackage());"
          );
        }
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

function ensureDocumentFileDependency(config) {
  return withAppBuildGradle(config, (mod) => {
    const dep = 'implementation("androidx.documentfile:documentfile:1.0.1")';
    if (mod.modResults.contents.includes("androidx.documentfile:documentfile")) {
      return mod;
    }
    const isGroovy = mod.modResults.language === "groovy";
    const depLine = isGroovy
      ? `    implementation "androidx.documentfile:documentfile:1.0.1"`
      : `    ${dep}`;
    if (mod.modResults.contents.includes("dependencies {")) {
      mod.modResults.contents = mod.modResults.contents.replace(
        "dependencies {",
        `dependencies {\n${depLine}`
      );
    }
    return mod;
  });
}

function withCallCapture(config) {
  config = addAndroidManifestComponents(config);
  config = copyNativeSourcesAndResources(config);
  config = registerPackageInMainApplication(config);
  config = ensureDocumentFileDependency(config);
  return config;
}

module.exports = withCallCapture;
