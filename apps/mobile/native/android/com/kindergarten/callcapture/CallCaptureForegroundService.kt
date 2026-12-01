package com.kindergarten.callcapture

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.File
import java.util.UUID

class CallCaptureForegroundService : Service() {

    private var recorder: MediaRecorder? = null
    private var currentFile: File? = null
    private var currentId: String? = null
    private var currentChannel: String = "PHONE"
    private var currentDirection: String = "OUTBOUND"
    private var currentPeerName: String? = null
    private var currentPeerPhone: String? = null
    private var currentProvider: String = "android_accessibility"
    private var startedAtMs: Long = 0L
    private val watchdogHandler = Handler(Looper.getMainLooper())
    private var normalAudioTicks: Int = 0
    private val watchdogRunnable = object : Runnable {
        override fun run() {
            if (recorder == null) return
            val elapsedMs = System.currentTimeMillis() - startedAtMs
            // Hard safety ceiling (60 min) to prevent runaway storage usage
            if (elapsedMs >= MAX_DURATION_MS) {
                Log.w(TAG, "Max recording duration reached; finalizing clip")
                stopCaptureAndSave()
                stopSelf()
                return
            }
            // After initial ring/connect grace window, stop automatically if system call/VoIP audio has returned to NORMAL continuously
            if (elapsedMs > 8_000L) {
                val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                val mode = am?.mode ?: AudioManager.MODE_NORMAL
                if (mode == AudioManager.MODE_NORMAL) {
                    normalAudioTicks++
                    if (normalAudioTicks >= 3) {
                        Log.i(TAG, "Audio mode returned to NORMAL continuously; auto-stopping call capture")
                        stopCaptureAndSave()
                        stopSelf()
                        return
                    }
                } else {
                    normalAudioTicks = 0
                }
            }
            watchdogHandler.postDelayed(this, WATCHDOG_INTERVAL_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: return START_NOT_STICKY
        when (action) {
            ACTION_START -> {
                val channel = intent.getStringExtra(EXTRA_CHANNEL) ?: "PHONE"
                val peerName = intent.getStringExtra(EXTRA_PEER_NAME)
                val peerPhone = intent.getStringExtra(EXTRA_PEER_PHONE)
                val direction = intent.getStringExtra(EXTRA_DIRECTION) ?: "OUTBOUND"
                val provider = intent.getStringExtra(EXTRA_PROVIDER) ?: "android_accessibility"
                startCapture(channel, peerName, peerPhone, direction, provider)
            }
            ACTION_UPDATE_META -> {
                val peerName = intent.getStringExtra(EXTRA_PEER_NAME)
                val peerPhone = intent.getStringExtra(EXTRA_PEER_PHONE)
                if (!peerName.isNullOrBlank() && currentPeerName.isNullOrBlank()) {
                    currentPeerName = peerName
                }
                if (!peerPhone.isNullOrBlank() && currentPeerPhone.isNullOrBlank()) {
                    currentPeerPhone = CallCaptureStore.normalizePhone(peerPhone)
                }
            }
            ACTION_STOP -> {
                stopCaptureAndSave()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (recorder != null) {
            stopCaptureAndSave()
        }
        super.onDestroy()
    }

    private fun startCapture(
        channel: String,
        peerName: String?,
        peerPhone: String?,
        direction: String,
        provider: String
    ) {
        if (recorder != null) {
            if (currentChannel == channel) {
                if (!peerName.isNullOrBlank() && currentPeerName.isNullOrBlank()) currentPeerName = peerName
                if (!peerPhone.isNullOrBlank() && currentPeerPhone.isNullOrBlank()) {
                    currentPeerPhone = CallCaptureStore.normalizePhone(peerPhone)
                }
                return
            }
            // Different channel started — finalize previous clip first
            stopCaptureAndSave()
        }

        val hasAudioPerm = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        ensureNotificationChannel()
        val notification = buildNotification(channel, peerName)

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val serviceType = if (hasAudioPerm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                } else {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                }
                startForeground(NOTIFICATION_ID, notification, serviceType)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to enter foreground", e)
            stopSelf()
            return
        }

        if (!hasAudioPerm) {
            Log.w(TAG, "RECORD_AUDIO not granted; cannot start MediaRecorder")
            stopForegroundCompat()
            stopSelf()
            return
        }

        val store = CallCaptureStore(this)
        val id = "cap_${UUID.randomUUID().toString().replace("-", "").take(16)}"
        val outFile = File(store.getQueueDir(), "$id.m4a")

        val startedRecorder = startRecorderWithFallback(outFile)
        if (startedRecorder == null) {
            Log.e(TAG, "All MediaRecorder audio sources failed")
            if (outFile.exists()) outFile.delete()
            stopForegroundCompat()
            stopSelf()
            return
        }

        recorder = startedRecorder
        currentFile = outFile
        currentId = id
        currentChannel = channel
        currentDirection = direction
        currentPeerName = peerName?.trim()?.takeIf { it.isNotBlank() }
        currentPeerPhone = CallCaptureStore.normalizePhone(peerPhone)
        currentProvider = provider
        startedAtMs = System.currentTimeMillis()

        isRecordingActive = true
        activeChannelName = channel
        normalAudioTicks = 0
        watchdogHandler.removeCallbacks(watchdogRunnable)
        watchdogHandler.postDelayed(watchdogRunnable, WATCHDOG_INTERVAL_MS)
    }

    private fun startRecorderWithFallback(outFile: File): MediaRecorder? {
        val sources = intArrayOf(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            MediaRecorder.AudioSource.MIC
        )

        for (source in sources) {
            val mr = createMediaRecorder()
            try {
                if (outFile.exists()) outFile.delete()
                mr.setAudioSource(source)
                mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                mr.setAudioSamplingRate(16000)
                mr.setAudioChannels(1)
                mr.setAudioEncodingBitRate(32000)
                mr.setOutputFile(outFile.absolutePath)
                mr.prepare()
                mr.start()
                Log.i(TAG, "MediaRecorder started with audioSource=$source")
                return mr
            } catch (e: Exception) {
                Log.w(TAG, "MediaRecorder failed for audioSource=$source: ${e.message}")
                try {
                    mr.reset()
                } catch (_: Exception) {
                }
                try {
                    mr.release()
                } catch (_: Exception) {
                }
            }
        }
        return null
    }

    @Suppress("DEPRECATION")
    private fun createMediaRecorder(): MediaRecorder {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(this)
        } else {
            MediaRecorder()
        }
    }

    private fun stopCaptureAndSave() {
        watchdogHandler.removeCallbacks(watchdogRunnable)
        normalAudioTicks = 0
        val mr = recorder
        val file = currentFile
        val id = currentId
        val channel = currentChannel
        val startMs = startedAtMs
        val initialDirection = currentDirection
        val initialPeerName = currentPeerName
        val initialPeerPhone = currentPeerPhone
        val provider = currentProvider

        recorder = null
        currentFile = null
        currentId = null
        isRecordingActive = false
        activeChannelName = null

        var stopOk = false
        if (mr != null) {
            try {
                mr.stop()
                stopOk = true
            } catch (e: Exception) {
                Log.w(TAG, "MediaRecorder stop error (likely very short clip): ${e.message}")
            } finally {
                try {
                    mr.reset()
                } catch (_: Exception) {
                }
                try {
                    mr.release()
                } catch (_: Exception) {
                }
            }
        }

        stopForegroundCompat()

        if (file == null || id == null || !stopOk || !file.exists() || file.length() < MIN_AUDIO_BYTES) {
            if (file != null && file.exists()) file.delete()
            return
        }

        val elapsedSec = ((System.currentTimeMillis() - startMs) / 1000L).toInt().coerceAtLeast(0)
        val mediaSec = CallCaptureStore.readMediaDurationSec(file)
        val durationSec = maxOf(elapsedSec, mediaSec)

        if (durationSec < MIN_DURATION_SEC) {
            Log.i(TAG, "Discarding short recording ($durationSec s < $MIN_DURATION_SEC s)")
            file.delete()
            return
        }

        try {
            val store = CallCaptureStore(this)
            var peerPhone = initialPeerPhone
            var peerName = initialPeerName
            var direction = initialDirection
            var calledAtMs = startMs
            var finalDurationSec = durationSec

            if (channel == "PHONE") {
                val callLog = store.queryLatestCallLog(aroundTimeMs = System.currentTimeMillis())
                if (callLog != null) {
                    if (peerPhone.isNullOrBlank()) peerPhone = callLog.peerPhone
                    if (peerName.isNullOrBlank()) peerName = callLog.peerName
                    direction = callLog.direction
                    if (callLog.dateMs > 0L) calledAtMs = callLog.dateMs
                    if (callLog.durationSec > finalDurationSec) finalDurationSec = callLog.durationSec
                }
            }

            val hash = CallCaptureStore.computeSha256(file)
            if (store.isHashUploaded(hash) || store.isHashQueued(hash)) {
                file.delete()
                return
            }

            val item = QueuedCallItem(
                id = id,
                channel = channel,
                direction = direction,
                peerPhone = peerPhone,
                peerName = peerName,
                durationSec = finalDurationSec,
                calledAt = CallCaptureStore.isoNow(calledAtMs),
                clientHash = hash,
                provider = provider,
                fileName = "${channel.lowercase()}_$id.m4a",
                mime = "audio/mp4",
                audioFilePath = file.absolutePath,
                sizeBytes = file.length(),
                createdAt = CallCaptureStore.isoNow()
            )
            store.saveQueueItem(item)
            CallCaptureStore.broadcastCaptured(this, item.id, item.channel)
            Log.i(TAG, "Queued captured call id=$id channel=$channel duration=${finalDurationSec}s")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to finalize queued call", e)
            if (file.exists()) file.delete()
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "通话同步状态",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "工作手机通话与企微语音自动同步状态提示"
                setShowBadge(false)
                setSound(null, null)
                enableVibration(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(channel: String, peerName: String?): Notification {
        val label = when (channel) {
            "WECHAT" -> "微信通话"
            "WEWORK" -> "企业微信通话"
            else -> "普通电话"
        }
        val content = if (!peerName.isNullOrBlank()) {
            "正在同步$label · $peerName"
        } else {
            "正在同步$label（结束后自动上传至园所质检）"
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("通话质检同步中 · $label")
            .setContentText(content)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    @Suppress("DEPRECATION")
    private fun stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                stopForeground(true)
            }
        } catch (_: Exception) {
        }
    }

    companion object {
        private const val TAG = "CallCaptureFgService"
        private const val CHANNEL_ID = "call_capture_channel"
        private const val NOTIFICATION_ID = 49110
        private const val MIN_DURATION_SEC = 3
        private const val MIN_AUDIO_BYTES = 1024L
        private const val WATCHDOG_INTERVAL_MS = 4_000L
        private const val MAX_DURATION_MS = 60 * 60 * 1000L

        const val ACTION_START = "com.kindergarten.callcapture.ACTION_START"
        const val ACTION_UPDATE_META = "com.kindergarten.callcapture.ACTION_UPDATE_META"
        const val ACTION_STOP = "com.kindergarten.callcapture.ACTION_STOP"

        const val EXTRA_CHANNEL = "channel"
        const val EXTRA_PEER_NAME = "peer_name"
        const val EXTRA_PEER_PHONE = "peer_phone"
        const val EXTRA_DIRECTION = "direction"
        const val EXTRA_PROVIDER = "provider"

        @Volatile
        var isRecordingActive: Boolean = false
            private set

        @Volatile
        var activeChannelName: String? = null
            private set

        fun isRecordingPhone(): Boolean = isRecordingActive && activeChannelName == "PHONE"

        fun start(
            context: Context,
            channel: String,
            peerName: String? = null,
            peerPhone: String? = null,
            direction: String = "OUTBOUND",
            provider: String = "android_accessibility"
        ) {
            val intent = Intent(context.applicationContext, CallCaptureForegroundService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_CHANNEL, channel)
                if (!peerName.isNullOrBlank()) putExtra(EXTRA_PEER_NAME, peerName)
                if (!peerPhone.isNullOrBlank()) putExtra(EXTRA_PEER_PHONE, peerPhone)
                putExtra(EXTRA_DIRECTION, direction)
                putExtra(EXTRA_PROVIDER, provider)
            }
            try {
                ContextCompat.startForegroundService(context.applicationContext, intent)
            } catch (e: Exception) {
                Log.e(TAG, "Unable to start CallCaptureForegroundService", e)
            }
        }

        fun updateMeta(context: Context, peerName: String?, peerPhone: String?) {
            if (!isRecordingActive) return
            if (peerName.isNullOrBlank() && peerPhone.isNullOrBlank()) return
            val intent = Intent(context.applicationContext, CallCaptureForegroundService::class.java).apply {
                action = ACTION_UPDATE_META
                if (!peerName.isNullOrBlank()) putExtra(EXTRA_PEER_NAME, peerName)
                if (!peerPhone.isNullOrBlank()) putExtra(EXTRA_PEER_PHONE, peerPhone)
            }
            try {
                context.applicationContext.startService(intent)
            } catch (_: Exception) {
            }
        }

        fun stop(context: Context) {
            if (!isRecordingActive) return
            val intent = Intent(context.applicationContext, CallCaptureForegroundService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                context.applicationContext.startService(intent)
            } catch (_: Exception) {
            }
        }
    }
}
