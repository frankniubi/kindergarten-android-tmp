package com.kindergarten.callcapture

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class CallAccessibilityService : AccessibilityService() {

    private data class ActiveSession(
        val channel: String,
        var peerName: String?,
        var peerPhone: String?,
        val startedAtMs: Long
    )

    private val handler = Handler(Looper.getMainLooper())
    private var activeSession: ActiveSession? = null
    private var pendingEndRunnable: Runnable? = null

    override fun onServiceConnected() {
        super.onServiceConnected()
        Log.i(TAG, "CallAccessibilityService connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val pkg = event.packageName?.toString() ?: return
        val cls = event.className?.toString() ?: ""

        val store = CallCaptureStore(this)
        val config = store.getConfig()
        if (!config.enabled) {
            if (activeSession != null) {
                endActiveSessionNow()
            }
            return
        }

        // If screen is off (e.g. proximity sensor during voice call), never kill an active session.
        if (!isScreenInteractive()) {
            cancelPendingEnd()
            return
        }

        val detected = detectCallScreen(pkg, cls, config)
        if (detected != null) {
            cancelPendingEnd()
            val cur = activeSession
            if (cur == null) {
                activeSession = ActiveSession(
                    channel = detected.channel,
                    peerName = detected.peerName,
                    peerPhone = detected.peerPhone,
                    startedAtMs = System.currentTimeMillis()
                )
                val direction = if (detected.channel == "PHONE") {
                    val snap = store.loadPhoneState()
                    if (snap.isInbound) "INBOUND" else "OUTBOUND"
                } else {
                    "OUTBOUND"
                }
                Log.i(TAG, "Detected call start channel=${detected.channel} peer=${detected.peerName}")
                CallCaptureForegroundService.start(
                    context = this,
                    channel = detected.channel,
                    peerName = detected.peerName,
                    peerPhone = detected.peerPhone,
                    direction = direction,
                    provider = when (detected.channel) {
                        "WECHAT" -> "wechat_accessibility"
                        "WEWORK" -> "wework_accessibility"
                        else -> "phone_accessibility"
                    }
                )
            } else if (cur.channel == detected.channel) {
                // Enrich peer metadata once the UI finishes rendering
                if (cur.peerName.isNullOrBlank() && !detected.peerName.isNullOrBlank()) {
                    cur.peerName = detected.peerName
                    CallCaptureForegroundService.updateMeta(this, cur.peerName, cur.peerPhone)
                }
                if (cur.peerPhone.isNullOrBlank() && !detected.peerPhone.isNullOrBlank()) {
                    cur.peerPhone = detected.peerPhone
                    CallCaptureForegroundService.updateMeta(this, cur.peerName, cur.peerPhone)
                }
            } else {
                // Switched to a different call channel
                endActiveSessionNow()
                activeSession = ActiveSession(
                    channel = detected.channel,
                    peerName = detected.peerName,
                    peerPhone = detected.peerPhone,
                    startedAtMs = System.currentTimeMillis()
                )
                CallCaptureForegroundService.start(
                    context = this,
                    channel = detected.channel,
                    peerName = detected.peerName,
                    peerPhone = detected.peerPhone,
                    direction = "OUTBOUND",
                    provider = "${detected.channel.lowercase()}_accessibility"
                )
            }
            return
        }

        // Not a call screen: if a session is active, schedule debounced end
        if (activeSession != null && event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            // Ignore transient system UI overlays (status bar / volume panel / keyboard)
            if (pkg == "com.android.systemui" || cls.contains("Toast") || cls.contains("PopupWindow")) {
                return
            }
            scheduleEndDebounce()
        } else if (activeSession != null && isMonitoredPackageForActive(pkg)) {
            // Same app changed content and no longer displays call UI
            scheduleEndDebounce()
        }
    }

    override fun onInterrupt() {
        Log.w(TAG, "CallAccessibilityService interrupted")
    }

    override fun onDestroy() {
        endActiveSessionNow()
        super.onDestroy()
    }

    private fun isScreenInteractive(): Boolean {
        return try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isInteractive ?: true
        } catch (_: Exception) {
            true
        }
    }

    private fun isMonitoredPackageForActive(pkg: String): Boolean {
        val ch = activeSession?.channel ?: return false
        return when (ch) {
            "WECHAT" -> pkg == PKG_WECHAT
            "WEWORK" -> pkg == PKG_WEWORK
            "PHONE" -> pkg in DIALER_PACKAGES
            else -> false
        }
    }

    private fun isAudioInCallOrVoip(): Boolean {
        return try {
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            val mode = am?.mode ?: AudioManager.MODE_NORMAL
            mode == AudioManager.MODE_IN_COMMUNICATION || mode == AudioManager.MODE_IN_CALL
        } catch (_: Exception) {
            false
        }
    }

    private fun scheduleEndDebounce() {
        if (pendingEndRunnable != null) return
        val r = Runnable {
            pendingEndRunnable = null
            if (!isScreenInteractive()) return@Runnable
            // Keep recording alive when WeChat/WeCom/Phone is minimized to a floating bubble while VoIP/call audio is active.
            if (activeSession != null && isAudioInCallOrVoip()) {
                scheduleEndDebounce()
                return@Runnable
            }
            // Double check active window before ending
            val root = rootInActiveWindow
            val curPkg = root?.packageName?.toString()
            if (curPkg != null && activeSession != null) {
                val cfg = CallCaptureStore(this).getConfig()
                val stillInCall = detectCallScreen(curPkg, "", cfg)
                if (stillInCall != null && stillInCall.channel == activeSession?.channel) {
                    return@Runnable
                }
            }
            endActiveSessionNow()
        }
        pendingEndRunnable = r
        handler.postDelayed(r, LEAVE_DEBOUNCE_MS)
    }

    private fun cancelPendingEnd() {
        pendingEndRunnable?.let { handler.removeCallbacks(it) }
        pendingEndRunnable = null
    }

    private fun endActiveSessionNow() {
        cancelPendingEnd()
        val prev = activeSession ?: return
        activeSession = null
        Log.i(TAG, "Call ended channel=${prev.channel} peer=${prev.peerName}")
        CallCaptureForegroundService.stop(this)
    }

    private data class DetectionResult(
        val channel: String,
        val peerName: String?,
        val peerPhone: String?
    )

    private fun detectCallScreen(
        pkg: String,
        cls: String,
        config: CallCaptureConfig
    ): DetectionResult? {
        if (!config.useAccessibilityRecorder) return null

        return when {
            pkg == PKG_WECHAT -> {
                if (!config.captureWechat) return null
                detectWeChat(cls)
            }
            pkg == PKG_WEWORK -> {
                if (!config.captureWework) return null
                detectWeWork(cls)
            }
            pkg in DIALER_PACKAGES -> {
                // Only act as PHONE recorder if capturePhone is enabled and system SAF folder is NOT active
                if (!config.capturePhone) return null
                if (config.useSystemFolder && config.safTreeUri.isNotBlank()) return null
                detectDialer(cls)
            }
            else -> null
        }
    }

    private fun detectWeChat(cls: String): DetectionResult? {
        val texts = collectWindowTexts()
        val isVoipActivity = WECHAT_CALL_CLASSES.any { cls.contains(it, ignoreCase = true) }
        val isKnownNonCall = cls.contains("LauncherUI") || cls.contains("ChattingUI")
        if (isKnownNonCall && !hasStrongCallIndicators(texts, WECHAT_STATE_KEYWORDS)) {
            return null
        }

        val hasAction = texts.any { t -> ACTION_KEYWORDS.any { kw -> t.contains(kw) } }
        val hasState = hasStrongCallIndicators(texts, WECHAT_STATE_KEYWORDS)
        if (!isVoipActivity && !(hasAction && hasState)) {
            return null
        }
        // Even if activity matched, avoid false positive on ended call screen if zero call texts exist when texts are populated
        if (texts.isNotEmpty() && !hasAction && !hasState && !isVoipActivity) {
            return null
        }
        val peer = extractPeerMeta(texts)
        return DetectionResult("WECHAT", peer.first, peer.second)
    }

    private fun detectWeWork(cls: String): DetectionResult? {
        val texts = collectWindowTexts()
        val isCallActivity = WEWORK_CALL_CLASSES.any { cls.contains(it, ignoreCase = true) }
        val isKnownNonCall = cls.contains("WwMainActivity") || cls.contains("MessageListActivity")
        if (isKnownNonCall && !hasStrongCallIndicators(texts, WEWORK_STATE_KEYWORDS)) {
            return null
        }

        val hasAction = texts.any { t -> ACTION_KEYWORDS.any { kw -> t.contains(kw) } }
        val hasState = hasStrongCallIndicators(texts, WEWORK_STATE_KEYWORDS)
        if (!isCallActivity && !(hasAction && hasState)) {
            return null
        }
        val peer = extractPeerMeta(texts)
        return DetectionResult("WEWORK", peer.first, peer.second)
    }

    private fun detectDialer(cls: String): DetectionResult? {
        val texts = collectWindowTexts()
        val isInCallActivity = DIALER_CALL_CLASSES.any { cls.contains(it, ignoreCase = true) }
        val hasAction = texts.any { t -> ACTION_KEYWORDS.any { kw -> t.contains(kw) } }
        val hasState = hasStrongCallIndicators(texts, DIALER_STATE_KEYWORDS)
        // DialtactsActivity is also the contacts/recents screen; require in-call indicators unless explicit InCallActivity
        val isGenericDialtacts = cls.contains("DialtactsActivity", ignoreCase = true)
        if (isGenericDialtacts) {
            if (!(hasAction && hasState)) return null
        } else if (!isInCallActivity && !(hasAction && hasState)) {
            return null
        }
        val peer = extractPeerMeta(texts)
        return DetectionResult("PHONE", peer.first, peer.second)
    }

    private fun hasStrongCallIndicators(texts: List<String>, stateKeywords: Set<String>): Boolean {
        return texts.any { text ->
            TIMER_REGEX.matches(text) || stateKeywords.any { kw -> text.contains(kw) }
        }
    }

    private fun collectWindowTexts(): List<String> {
        val root = rootInActiveWindow ?: return emptyList()
        val out = ArrayList<String>(32)
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var visited = 0

        while (queue.isNotEmpty() && visited < MAX_NODES_SCAN) {
            val node = queue.removeFirst()
            visited++
            val t = node.text?.toString()?.trim()
            if (!t.isNullOrEmpty() && t.length <= 60) {
                out.add(t)
            } else {
                val cd = node.contentDescription?.toString()?.trim()
                if (!cd.isNullOrEmpty() && cd.length <= 40) {
                    out.add(cd)
                }
            }
            val count = node.childCount
            for (i in 0 until count) {
                val child = node.getChild(i) ?: continue
                queue.add(child)
            }
        }
        return out
    }

    private fun extractPeerMeta(texts: List<String>): Pair<String?, String?> {
        var phone: String? = null
        var name: String? = null

        for (raw in texts) {
            val text = raw.trim()
            if (text.isEmpty() || TIMER_REGEX.matches(text)) continue
            if (isUiNoiseText(text)) continue

            if (phone == null) {
                val normalized = CallCaptureStore.normalizePhone(text)
                if (normalized != null && normalized.all { it.isDigit() } && normalized.length in 7..13) {
                    phone = normalized
                    continue
                }
            }

            if (name == null && text.length in 1..28) {
                // Skip pure numeric dialpad keys
                if (text.all { it.isDigit() || it == '*' || it == '#' || it == '+' || it == ' ' }) continue
                name = text
            }
            if (name != null && phone != null) break
        }
        return Pair(name, phone)
    }

    private fun isUiNoiseText(text: String): Boolean {
        if (text in IGNORED_LABELS) return true
        return IGNORED_SUBSTRINGS.any { text.contains(it) }
    }

    companion object {
        private const val TAG = "CallAccessibilitySvc"
        private const val LEAVE_DEBOUNCE_MS = 2500L
        private const val MAX_NODES_SCAN = 120

        private const val PKG_WECHAT = "com.tencent.mm"
        private const val PKG_WEWORK = "com.tencent.wework"

        private val DIALER_PACKAGES = setOf(
            "com.android.incallui",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.android.server.telecom",
            "com.huawei.contacts",
            "com.hihonor.contacts",
            "com.android.contacts",
            "com.miui.phone",
            "com.android.phone",
            "com.coloros.incallui",
            "com.oplus.incallui",
            "com.vivo.incallui",
            "com.bbk.incallui",
            "com.samsung.android.incallui",
            "com.samsung.android.dialer"
        )

        private val WECHAT_CALL_CLASSES = listOf(
            "VoipUI",
            "VideoActivity",
            "VoipCSMainUI",
            "MultiTalkMainUI",
            "TalkRoomUI"
        )

        private val WEWORK_CALL_CLASSES = listOf(
            "VoipCallActivity",
            "PstnCallActivity",
            "MultiTalkActivity",
            "CallActivity",
            "VoipActivity"
        )

        private val DIALER_CALL_CLASSES = listOf(
            "InCallActivity",
            "DialtactsActivity",
            "VoipCallActivity"
        )

        private val ACTION_KEYWORDS = setOf(
            "挂断", "免提", "静音", "扬声器", "取消", "切到语音", "转换语音", "录音", "拨号键盘", "结束通话"
        )

        private val WECHAT_STATE_KEYWORDS = setOf(
            "通话中", "语音通话", "视频通话", "等待对方接受邀请", "正在呼叫", "对方已挂断"
        )

        private val WEWORK_STATE_KEYWORDS = setOf(
            "通话中", "语音通话", "视频通话", "工作电话", "企业电话", "正在呼叫", "等待接听"
        )

        private val DIALER_STATE_KEYWORDS = setOf(
            "通话中", "正在拨号", "拨号中", "来电", "通话录音", "HD"
        )

        private val TIMER_REGEX = Regex("""^\d{1,2}:\d{2}(:\d{2})?$""")

        private val IGNORED_LABELS = setOf(
            "挂断", "接听", "拒绝", "免提", "静音", "扬声器", "蓝牙", "听筒", "麦克风已开", "麦克风已关",
            "扬声器已开", "扬声器已关", "摄像头已开", "摄像头已关", "切换摄像头", "切到语音", "切到语音通话",
            "模糊背景", "悬浮窗", "最小化", "收缩", "返回", "更多", "拨号键盘", "添加通话", "保持",
            "联系人", "录音", "备注", "转语音", "取消", "确认", "高清", "HD"
        )

        private val IGNORED_SUBSTRINGS = listOf(
            "通话中", "语音通话", "视频通话", "工作电话", "正在等待", "正在呼叫", "正在拨号",
            "按住", "点击", "微信", "企业微信", "SIM", "中国移动", "中国联通", "中国电信", "5G", "4G"
        )
    }
}
