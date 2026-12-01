package com.kindergarten.callcapture

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.sin

class CallCaptureModule(
    private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

    private val store = CallCaptureStore(reactCtx.applicationContext)
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private var pendingFolderPromise: Promise? = null
    private var receiverRegistered = false

    private val captureReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != CallCaptureStore.ACTION_CALL_CAPTURED) return
            val payload = Arguments.createMap().apply {
                putString("id", intent.getStringExtra(CallCaptureStore.EXTRA_ITEM_ID) ?: "")
                putString("channel", intent.getStringExtra(CallCaptureStore.EXTRA_CHANNEL) ?: "PHONE")
            }
            emitEvent("onCallCaptured", payload)
        }
    }

    private val activityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != REQ_PICK_FOLDER) return
            val promise = pendingFolderPromise ?: return
            pendingFolderPromise = null

            if (resultCode != Activity.RESULT_OK || data?.data == null) {
                promise.resolve(Arguments.createMap().apply {
                    putBoolean("configured", false)
                    putBoolean("cancelled", true)
                })
                return
            }

            val treeUri: Uri = data.data!!
            try {
                val flags = data.flags and (
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                )
                val takeFlags = if (flags != 0) flags else Intent.FLAG_GRANT_READ_URI_PERMISSION
                reactCtx.contentResolver.takePersistableUriPermission(treeUri, takeFlags)
            } catch (e: Exception) {
                Log.w(TAG, "takePersistableUriPermission warning: ${e.message}")
            }

            val uriStr = treeUri.toString()
            store.setSafTreeUri(uriStr)
            promise.resolve(Arguments.createMap().apply {
                putBoolean("configured", true)
                putBoolean("cancelled", false)
                putString("uri", uriStr)
                putString("label", CallCaptureStore.friendlySafLabel(uriStr))
            })
        }
    }

    init {
        reactCtx.addActivityEventListener(activityEventListener)
    }

    override fun getName(): String = "CallCaptureModule"

    override fun initialize() {
        super.initialize()
        if (!receiverRegistered) {
            try {
                val filter = IntentFilter(CallCaptureStore.ACTION_CALL_CAPTURED)
                ContextCompat.registerReceiver(
                    reactCtx,
                    captureReceiver,
                    filter,
                    ContextCompat.RECEIVER_NOT_EXPORTED
                )
                receiverRegistered = true
            } catch (e: Exception) {
                Log.w(TAG, "Failed to register captureReceiver", e)
            }
        }
    }

    override fun invalidate() {
        if (receiverRegistered) {
            try {
                reactCtx.unregisterReceiver(captureReceiver)
            } catch (_: Exception) {
            }
            receiverRegistered = false
        }
        try {
            reactCtx.removeActivityEventListener(activityEventListener)
        } catch (_: Exception) {
        }
        super.invalidate()
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN NativeEventEmitter contract
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN NativeEventEmitter contract
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        try {
            promise.resolve(buildStatusMap())
        } catch (e: Exception) {
            promise.reject("STATUS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setConfig(configMap: ReadableMap, promise: Promise) {
        try {
            val patch = mutableMapOf<String, Any?>()
            if (configMap.hasKey("enabled")) patch["enabled"] = configMap.getBoolean("enabled")
            if (configMap.hasKey("capturePhone")) patch["capturePhone"] = configMap.getBoolean("capturePhone")
            if (configMap.hasKey("captureWechat")) patch["captureWechat"] = configMap.getBoolean("captureWechat")
            if (configMap.hasKey("captureWework")) patch["captureWework"] = configMap.getBoolean("captureWework")
            if (configMap.hasKey("useSystemFolder")) patch["useSystemFolder"] = configMap.getBoolean("useSystemFolder")
            if (configMap.hasKey("useAccessibilityRecorder")) {
                patch["useAccessibilityRecorder"] = configMap.getBoolean("useAccessibilityRecorder")
            }
            if (configMap.hasKey("defaultCallType")) {
                patch["defaultCallType"] = configMap.getString("defaultCallType")
            }
            if (configMap.hasKey("safTreeUri")) {
                patch["safTreeUri"] = configMap.getString("safTreeUri") ?: ""
            }
            store.updateConfig(patch)
            promise.resolve(buildStatusMap())
        } catch (e: Exception) {
            promise.reject("CONFIG_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openAppDetailsSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", reactCtx.packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestRuntimePermissions(promise: Promise) {
        val required = mutableListOf(
            Manifest.permission.READ_PHONE_STATE,
            Manifest.permission.READ_CALL_LOG,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            required.add(Manifest.permission.READ_MEDIA_AUDIO)
            required.add(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            required.add(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

        val missing = required.filter { perm ->
            ContextCompat.checkSelfPermission(reactCtx, perm) != PackageManager.PERMISSION_GRANTED
        }

        if (missing.isEmpty()) {
            promise.resolve(buildPermissionsMap())
            return
        }

        val activity = reactCtx.currentActivity as? PermissionAwareActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "当前无可用界面，无法拉起权限弹窗")
            return
        }

        try {
            activity.requestPermissions(
                missing.toTypedArray(),
                REQ_PERMISSIONS,
                PermissionListener { requestCode, _, _ ->
                    if (requestCode != REQ_PERMISSIONS) return@PermissionListener false
                    promise.resolve(buildPermissionsMap())
                    true
                }
            )
        } catch (e: Exception) {
            promise.reject("PERM_ERROR", e.message, e)
        }
    }

    @SuppressLint("BatteryLife")
    @ReactMethod
    fun requestBatteryOptimizationExemption(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as? PowerManager
                if (pm?.isIgnoringBatteryOptimizations(reactCtx.packageName) == true) {
                    promise.resolve(true)
                    return
                }
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${reactCtx.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                try {
                    reactCtx.startActivity(intent)
                } catch (_: Exception) {
                    val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    reactCtx.startActivity(fallback)
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("BATTERY_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun pickSystemRecordingFolder(promise: Promise) {
        val activity = reactCtx.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "当前无可用界面，无法选择录音目录")
            return
        }
        if (pendingFolderPromise != null) {
            promise.reject("BUSY", "正在选择目录，请稍候")
            return
        }
        pendingFolderPromise = promise
        try {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                )
            }
            activity.startActivityForResult(intent, REQ_PICK_FOLDER)
        } catch (e: Exception) {
            pendingFolderPromise = null
            promise.reject("PICKER_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun scanSystemRecordingFolder(sinceHours: Double, promise: Promise) {
        ioExecutor.execute {
            try {
                val added = store.scanSafFolder(sinceHours)
                val pending = store.listPendingQueue().size
                promise.resolve(Arguments.createMap().apply {
                    putInt("added", added)
                    putInt("pendingCount", pending)
                })
            } catch (e: Exception) {
                promise.reject("SCAN_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun listPendingQueue(promise: Promise) {
        ioExecutor.execute {
            try {
                val items = store.listPendingQueue()
                val arr = Arguments.createArray()
                for (item in items) {
                    arr.pushMap(itemToMap(item))
                }
                promise.resolve(arr)
            } catch (e: Exception) {
                promise.reject("QUEUE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun readQueuedFileBase64(id: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val item = store.getQueuedItem(id)
                if (item == null) {
                    promise.reject("NOT_FOUND", "队列中未找到该录音")
                    return@execute
                }
                val file = File(item.audioFilePath)
                if (!file.exists()) {
                    promise.reject("FILE_MISSING", "本地录音文件不存在")
                    return@execute
                }
                val bytes = file.readBytes()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                promise.resolve(b64)
            } catch (e: Exception) {
                promise.reject("READ_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun markUploaded(id: String, promise: Promise) {
        ioExecutor.execute {
            try {
                promise.resolve(store.markUploaded(id))
            } catch (e: Exception) {
                promise.reject("MARK_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun deleteQueuedItem(id: String, promise: Promise) {
        ioExecutor.execute {
            try {
                promise.resolve(store.deleteQueuedItem(id))
            } catch (e: Exception) {
                promise.reject("DELETE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun simulateTestClip(channel: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val cleanChannel = when (channel.uppercase()) {
                    "WECHAT" -> "WECHAT"
                    "WEWORK" -> "WEWORK"
                    else -> "PHONE"
                }
                val id = "test_${UUID.randomUUID().toString().replace("-", "").take(12)}"
                val file = File(store.getQueueDir(), "$id.wav")
                val wavBytes = generateTestWav(durationSec = 4, sampleRate = 16000)
                FileOutputStream(file).use { it.write(wavBytes) }

                val hash = CallCaptureStore.computeSha256(file)
                val nowIso = CallCaptureStore.isoNow()
                val peerName = when (cleanChannel) {
                    "WECHAT" -> "微信家长测试"
                    "WEWORK" -> "企微家长测试"
                    else -> "电话模拟测试"
                }
                val item = QueuedCallItem(
                    id = id,
                    channel = cleanChannel,
                    direction = "OUTBOUND",
                    peerPhone = if (cleanChannel == "PHONE") "13800138000" else null,
                    peerName = peerName,
                    durationSec = 4,
                    calledAt = nowIso,
                    clientHash = hash,
                    provider = "android_qa_simulator",
                    fileName = "${cleanChannel.lowercase()}_$id.wav",
                    mime = "audio/wav",
                    audioFilePath = file.absolutePath,
                    sizeBytes = file.length(),
                    createdAt = nowIso
                )
                store.saveQueueItem(item)
                CallCaptureStore.broadcastCaptured(reactCtx, item.id, item.channel)
                promise.resolve(itemToMap(item))
            } catch (e: Exception) {
                promise.reject("SIMULATE_ERROR", e.message, e)
            }
        }
    }

    private fun buildStatusMap(): WritableMap {
        val cfg = store.getConfig()
        val pendingCount = store.listPendingQueue().size
        return Arguments.createMap().apply {
            putBoolean("nativeAvailable", true)
            putBoolean("accessibilityEnabled", isAccessibilityServiceEnabled())
            putMap("permissions", buildPermissionsMap())
            putBoolean("batteryOptimizationIgnored", isIgnoringBatteryOptimizations())
            putBoolean("safFolderConfigured", cfg.safTreeUri.isNotBlank())
            putString("safFolderLabel", CallCaptureStore.friendlySafLabel(cfg.safTreeUri))
            putBoolean("isRecording", CallCaptureForegroundService.isRecordingActive)
            putString("activeChannel", CallCaptureForegroundService.activeChannelName)
            putInt("pendingCount", pendingCount)
            putInt("androidSdkInt", Build.VERSION.SDK_INT)
            putString("manufacturer", Build.MANUFACTURER ?: "")
            putMap("config", Arguments.createMap().apply {
                putBoolean("enabled", cfg.enabled)
                putBoolean("capturePhone", cfg.capturePhone)
                putBoolean("captureWechat", cfg.captureWechat)
                putBoolean("captureWework", cfg.captureWework)
                putBoolean("useSystemFolder", cfg.useSystemFolder)
                putBoolean("useAccessibilityRecorder", cfg.useAccessibilityRecorder)
                putString("defaultCallType", cfg.defaultCallType)
                putString("safTreeUri", cfg.safTreeUri)
            })
        }
    }

    private fun buildPermissionsMap(): WritableMap {
        val phone = hasPermission(Manifest.permission.READ_PHONE_STATE)
        val callLog = hasPermission(Manifest.permission.READ_CALL_LOG)
        val mic = hasPermission(Manifest.permission.RECORD_AUDIO)
        val audioRead = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPermission(Manifest.permission.READ_MEDIA_AUDIO)
        } else {
            hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        val notif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPermission(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            true
        }
        return Arguments.createMap().apply {
            putBoolean("readPhoneState", phone)
            putBoolean("readCallLog", callLog)
            putBoolean("recordAudio", mic)
            putBoolean("readAudio", audioRead)
            putBoolean("postNotifications", notif)
            putBoolean("allGranted", phone && callLog && mic && audioRead && notif)
        }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(reactCtx, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun isAccessibilityServiceEnabled(): Boolean {
        return try {
            val enabledServices = Settings.Secure.getString(
                reactCtx.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            val expected = ComponentName(reactCtx, CallAccessibilityService::class.java)
            val fullName = expected.flattenToString()
            val shortName = expected.flattenToShortString()
            enabledServices.split(':').any { entry ->
                entry.equals(fullName, ignoreCase = true) ||
                    entry.equals(shortName, ignoreCase = true) ||
                    (entry.contains(reactCtx.packageName) && entry.contains("CallAccessibilityService"))
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as? PowerManager
                pm?.isIgnoringBatteryOptimizations(reactCtx.packageName) == true
            } catch (_: Exception) {
                false
            }
        } else {
            true
        }
    }

    private fun itemToMap(item: QueuedCallItem): WritableMap = Arguments.createMap().apply {
        putString("id", item.id)
        putString("channel", item.channel)
        putString("direction", item.direction)
        if (item.peerPhone != null) putString("peerPhone", item.peerPhone) else putNull("peerPhone")
        if (item.peerName != null) putString("peerName", item.peerName) else putNull("peerName")
        putInt("durationSec", item.durationSec)
        putString("calledAt", item.calledAt)
        putString("clientHash", item.clientHash)
        putString("provider", item.provider)
        putString("fileName", item.fileName)
        putString("mime", item.mime)
        putDouble("sizeBytes", item.sizeBytes.toDouble())
        putString("createdAt", item.createdAt)
    }

    private fun emitEvent(name: String, params: WritableMap) {
        try {
            if (reactCtx.hasActiveReactInstance()) {
                reactCtx
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(name, params)
            }
        } catch (_: Exception) {
        }
    }

    private fun generateTestWav(durationSec: Int, sampleRate: Int): ByteArray {
        val numSamples = durationSec * sampleRate
        val dataSize = numSamples * 2 // 16-bit mono
        val out = ByteArrayOutputStream(44 + dataSize)

        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray(Charsets.US_ASCII))
            putInt(36 + dataSize)
            put("WAVE".toByteArray(Charsets.US_ASCII))
            put("fmt ".toByteArray(Charsets.US_ASCII))
            putInt(16) // PCM chunk size
            putShort(1) // PCM format
            putShort(1) // mono
            putInt(sampleRate)
            putInt(sampleRate * 2) // byte rate
            putShort(2) // block align
            putShort(16) // bits per sample
            put("data".toByteArray(Charsets.US_ASCII))
            putInt(dataSize)
        }
        out.write(header.array())

        val pcm = ByteBuffer.allocate(dataSize).order(ByteOrder.LITTLE_ENDIAN)
        val freq = 440.0
        for (i in 0 until numSamples) {
            val sample = (sin(2.0 * PI * freq * i / sampleRate) * 2800.0).toInt().toShort()
            pcm.putShort(sample)
        }
        out.write(pcm.array())
        return out.toByteArray()
    }

    companion object {
        private const val TAG = "CallCaptureModule"
        private const val REQ_PICK_FOLDER = 49101
        private const val REQ_PERMISSIONS = 49102
    }
}
