package com.kindergarten.callcapture

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.CallLog
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.URLDecoder
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class CallCaptureConfig(
    val enabled: Boolean = false,
    val capturePhone: Boolean = true,
    val captureWechat: Boolean = true,
    val captureWework: Boolean = true,
    val useSystemFolder: Boolean = true,
    val useAccessibilityRecorder: Boolean = true,
    val defaultCallType: String = "AUTO", // AUTO | SALES | PARENT_TEACHER
    val safTreeUri: String = ""
)

data class QueuedCallItem(
    val id: String,
    val channel: String, // PHONE | WECHAT | WEWORK
    val direction: String, // INBOUND | OUTBOUND
    val peerPhone: String?,
    val peerName: String?,
    val durationSec: Int,
    val calledAt: String,
    val clientHash: String,
    val provider: String,
    val fileName: String,
    val mime: String,
    val audioFilePath: String,
    val sizeBytes: Long,
    val createdAt: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("channel", channel)
        put("direction", direction)
        put("peerPhone", peerPhone ?: JSONObject.NULL)
        put("peerName", peerName ?: JSONObject.NULL)
        put("durationSec", durationSec)
        put("calledAt", calledAt)
        put("clientHash", clientHash)
        put("provider", provider)
        put("fileName", fileName)
        put("mime", mime)
        put("audioFilePath", audioFilePath)
        put("sizeBytes", sizeBytes)
        put("createdAt", createdAt)
    }

    companion object {
        fun fromJson(obj: JSONObject): QueuedCallItem = QueuedCallItem(
            id = obj.getString("id"),
            channel = obj.optString("channel", "PHONE"),
            direction = obj.optString("direction", "OUTBOUND"),
            peerPhone = obj.optString("peerPhone", "").takeIf { it.isNotBlank() && it != "null" },
            peerName = obj.optString("peerName", "").takeIf { it.isNotBlank() && it != "null" },
            durationSec = obj.optInt("durationSec", 0),
            calledAt = obj.optString("calledAt", ""),
            clientHash = obj.optString("clientHash", ""),
            provider = obj.optString("provider", "android_work_phone"),
            fileName = obj.optString("fileName", ""),
            mime = obj.optString("mime", "audio/mp4"),
            audioFilePath = obj.optString("audioFilePath", ""),
            sizeBytes = obj.optLong("sizeBytes", 0L),
            createdAt = obj.optString("createdAt", "")
        )
    }
}

data class CallLogMatch(
    val peerPhone: String?,
    val peerName: String?,
    val direction: String,
    val durationSec: Int,
    val dateMs: Long
)

data class PhoneStateSnapshot(
    val lastState: String,
    val isInbound: Boolean,
    val incomingNumber: String?,
    val offhookAtMs: Long
)

class CallCaptureStore(private val context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getConfig(): CallCaptureConfig = synchronized(LOCK) {
        CallCaptureConfig(
            enabled = prefs.getBoolean(KEY_ENABLED, false),
            capturePhone = prefs.getBoolean(KEY_CAPTURE_PHONE, true),
            captureWechat = prefs.getBoolean(KEY_CAPTURE_WECHAT, true),
            captureWework = prefs.getBoolean(KEY_CAPTURE_WEWORK, true),
            useSystemFolder = prefs.getBoolean(KEY_USE_SYSTEM_FOLDER, true),
            useAccessibilityRecorder = prefs.getBoolean(KEY_USE_ACCESSIBILITY_RECORDER, true),
            defaultCallType = prefs.getString(KEY_DEFAULT_CALL_TYPE, "AUTO") ?: "AUTO",
            safTreeUri = prefs.getString(KEY_SAF_TREE_URI, "") ?: ""
        )
    }

    fun updateConfig(patch: Map<String, Any?>): CallCaptureConfig = synchronized(LOCK) {
        val editor = prefs.edit()
        (patch["enabled"] as? Boolean)?.let { editor.putBoolean(KEY_ENABLED, it) }
        (patch["capturePhone"] as? Boolean)?.let { editor.putBoolean(KEY_CAPTURE_PHONE, it) }
        (patch["captureWechat"] as? Boolean)?.let { editor.putBoolean(KEY_CAPTURE_WECHAT, it) }
        (patch["captureWework"] as? Boolean)?.let { editor.putBoolean(KEY_CAPTURE_WEWORK, it) }
        (patch["useSystemFolder"] as? Boolean)?.let { editor.putBoolean(KEY_USE_SYSTEM_FOLDER, it) }
        (patch["useAccessibilityRecorder"] as? Boolean)?.let { editor.putBoolean(KEY_USE_ACCESSIBILITY_RECORDER, it) }
        (patch["defaultCallType"] as? String)?.let {
            if (it in VALID_CALL_TYPES) editor.putString(KEY_DEFAULT_CALL_TYPE, it)
        }
        (patch["safTreeUri"] as? String)?.let { editor.putString(KEY_SAF_TREE_URI, it) }
        editor.apply()
        getConfig()
    }

    fun setSafTreeUri(uriString: String) = synchronized(LOCK) {
        prefs.edit().putString(KEY_SAF_TREE_URI, uriString).apply()
    }

    fun savePhoneState(snapshot: PhoneStateSnapshot) = synchronized(LOCK) {
        prefs.edit()
            .putString(KEY_PHONE_LAST_STATE, snapshot.lastState)
            .putBoolean(KEY_PHONE_IS_INBOUND, snapshot.isInbound)
            .putString(KEY_PHONE_INCOMING_NUMBER, snapshot.incomingNumber ?: "")
            .putLong(KEY_PHONE_OFFHOOK_AT, snapshot.offhookAtMs)
            .apply()
    }

    fun loadPhoneState(): PhoneStateSnapshot = synchronized(LOCK) {
        PhoneStateSnapshot(
            lastState = prefs.getString(KEY_PHONE_LAST_STATE, "IDLE") ?: "IDLE",
            isInbound = prefs.getBoolean(KEY_PHONE_IS_INBOUND, false),
            incomingNumber = prefs.getString(KEY_PHONE_INCOMING_NUMBER, "")?.takeIf { it.isNotBlank() },
            offhookAtMs = prefs.getLong(KEY_PHONE_OFFHOOK_AT, 0L)
        )
    }

    fun getQueueDir(): File {
        val dir = File(context.applicationContext.filesDir, QUEUE_DIR_NAME)
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun isHashUploaded(hash: String): Boolean = synchronized(LOCK) {
        if (hash.isBlank()) return false
        readUploadedHashes().contains(hash)
    }

    fun recordUploadedHash(hash: String) = synchronized(LOCK) {
        if (hash.isBlank()) return
        val list = readUploadedHashes().toMutableList()
        if (!list.contains(hash)) {
            list.add(hash)
            while (list.size > MAX_UPLOADED_HASHES) {
                list.removeAt(0)
            }
            val arr = JSONArray()
            list.forEach { arr.put(it) }
            prefs.edit().putString(KEY_UPLOADED_HASHES, arr.toString()).apply()
        }
    }

    private fun readUploadedHashes(): List<String> {
        val raw = prefs.getString(KEY_UPLOADED_HASHES, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = ArrayList<String>(arr.length())
            for (i in 0 until arr.length()) {
                val item = arr.optString(i, "")
                if (item.isNotBlank()) result.add(item)
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun isHashQueued(hash: String): Boolean = synchronized(LOCK) {
        if (hash.isBlank()) return false
        listPendingQueue().any { it.clientHash == hash }
    }

    fun saveQueueItem(item: QueuedCallItem) = synchronized(LOCK) {
        val dir = getQueueDir()
        val tmp = File(dir, "${item.id}.json.tmp")
        val target = File(dir, "${item.id}.json")
        tmp.writeText(item.toJson().toString(), Charsets.UTF_8)
        if (target.exists()) target.delete()
        if (!tmp.renameTo(target)) {
            target.writeText(item.toJson().toString(), Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun listPendingQueue(): List<QueuedCallItem> = synchronized(LOCK) {
        val dir = getQueueDir()
        val jsonFiles = dir.listFiles { file -> file.isFile && file.name.endsWith(".json") } ?: return emptyList()
        val items = mutableListOf<QueuedCallItem>()
        for (file in jsonFiles) {
            try {
                val obj = JSONObject(file.readText(Charsets.UTF_8))
                val item = QueuedCallItem.fromJson(obj)
                val audioFile = File(item.audioFilePath)
                if (!audioFile.exists() || audioFile.length() == 0L) {
                    file.delete()
                    continue
                }
                items.add(item)
            } catch (e: Exception) {
                Log.w(TAG, "Corrupt queue metadata ${file.name}, removing", e)
                file.delete()
            }
        }
        items.sortByDescending { it.calledAt }
        items
    }

    fun getQueuedItem(id: String): QueuedCallItem? = synchronized(LOCK) {
        val safeId = sanitizeId(id) ?: return null
        val file = File(getQueueDir(), "$safeId.json")
        if (!file.exists()) return null
        return try {
            QueuedCallItem.fromJson(JSONObject(file.readText(Charsets.UTF_8)))
        } catch (e: Exception) {
            Log.w(TAG, "Failed to parse queued item $safeId", e)
            null
        }
    }

    fun markUploaded(id: String): Boolean = synchronized(LOCK) {
        val item = getQueuedItem(id) ?: return false
        recordUploadedHash(item.clientHash)
        deleteQueuedFiles(item)
        true
    }

    fun deleteQueuedItem(id: String): Boolean = synchronized(LOCK) {
        val item = getQueuedItem(id) ?: return false
        deleteQueuedFiles(item)
        true
    }

    private fun deleteQueuedFiles(item: QueuedCallItem) {
        try {
            val audioFile = File(item.audioFilePath)
            if (audioFile.exists()) audioFile.delete()
        } catch (_: Exception) {
        }
        try {
            val metaFile = File(getQueueDir(), "${item.id}.json")
            if (metaFile.exists()) metaFile.delete()
        } catch (_: Exception) {
        }
    }

    fun queryLatestCallLog(
        aroundTimeMs: Long,
        windowBeforeMs: Long = 10 * 60 * 1000L,
        windowAfterMs: Long = 2 * 60 * 1000L
    ): CallLogMatch? {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
            return null
        }
        val projection = arrayOf(
            CallLog.Calls.NUMBER,
            CallLog.Calls.CACHED_NAME,
            CallLog.Calls.TYPE,
            CallLog.Calls.DATE,
            CallLog.Calls.DURATION
        )
        return try {
            val minDate = aroundTimeMs - windowBeforeMs
            val maxDate = aroundTimeMs + windowAfterMs
            val selection = "${CallLog.Calls.DATE} >= ? AND ${CallLog.Calls.DATE} <= ?"
            val selectionArgs = arrayOf(minDate.toString(), maxDate.toString())
            val sortOrder = "${CallLog.Calls.DATE} DESC"

            var best: CallLogMatch? = null
            var bestDelta = Long.MAX_VALUE

            context.contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                sortOrder
            )?.use { cursor ->
                val idxNum = cursor.getColumnIndex(CallLog.Calls.NUMBER)
                val idxName = cursor.getColumnIndex(CallLog.Calls.CACHED_NAME)
                val idxType = cursor.getColumnIndex(CallLog.Calls.TYPE)
                val idxDate = cursor.getColumnIndex(CallLog.Calls.DATE)
                val idxDur = cursor.getColumnIndex(CallLog.Calls.DURATION)

                var checked = 0
                while (cursor.moveToNext() && checked < 15) {
                    checked++
                    val rawNumber = if (idxNum >= 0) cursor.getString(idxNum) else null
                    val cachedName = if (idxName >= 0) cursor.getString(idxName) else null
                    val callType = if (idxType >= 0) cursor.getInt(idxType) else CallLog.Calls.OUTGOING_TYPE
                    val dateMs = if (idxDate >= 0) cursor.getLong(idxDate) else 0L
                    val durationSec = if (idxDur >= 0) cursor.getInt(idxDur) else 0

                    val callEndMs = dateMs + durationSec * 1000L
                    val delta = minOf(
                        kotlin.math.abs(aroundTimeMs - callEndMs),
                        kotlin.math.abs(aroundTimeMs - dateMs)
                    )
                    if (delta < bestDelta) {
                        bestDelta = delta
                        val direction = when (callType) {
                            CallLog.Calls.INCOMING_TYPE, CallLog.Calls.MISSED_TYPE, CallLog.Calls.REJECTED_TYPE -> "INBOUND"
                            else -> "OUTBOUND"
                        }
                        best = CallLogMatch(
                            peerPhone = normalizePhone(rawNumber),
                            peerName = cachedName?.trim()?.takeIf { it.isNotBlank() },
                            direction = direction,
                            durationSec = durationSec.coerceAtLeast(0),
                            dateMs = dateMs
                        )
                    }
                }
            }
            best
        } catch (e: SecurityException) {
            Log.w(TAG, "No READ_CALL_LOG permission", e)
            null
        } catch (e: Exception) {
            Log.w(TAG, "Failed to query CallLog", e)
            null
        }
    }

    fun scanSafFolder(sinceHours: Double = 24.0): Int {
        val cfg = getConfig()
        val uriStr = cfg.safTreeUri
        if (uriStr.isBlank()) return 0

        val treeUri = try {
            Uri.parse(uriStr)
        } catch (_: Exception) {
            return 0
        }

        val root = try {
            DocumentFile.fromTreeUri(context.applicationContext, treeUri)
        } catch (e: Exception) {
            Log.w(TAG, "Invalid SAF tree URI: $uriStr", e)
            return 0
        } ?: return 0

        if (!root.exists() || !root.canRead()) {
            Log.w(TAG, "SAF tree not readable: $uriStr")
            return 0
        }

        val clampedHours = sinceHours.coerceIn(0.1, 720.0)
        val cutoffMs = System.currentTimeMillis() - (clampedHours * 3600_000.0).toLong()
        val candidates = mutableListOf<DocumentFile>()
        collectAudioFiles(root, cutoffMs, depth = 0, out = candidates)
        candidates.sortBy { it.lastModified() }

        var added = 0
        for (doc in candidates) {
            try {
                val docName = doc.name ?: continue
                val ext = extractExtension(docName) ?: continue
                val size = doc.length()
                if (size < MIN_SAF_AUDIO_BYTES) continue

                val id = "saf_${UUID.randomUUID().toString().replace("-", "").take(16)}"
                val destFile = File(getQueueDir(), "$id.$ext")
                val hash = copyAndHashDocument(doc.uri, destFile)
                if (hash == null) {
                    destFile.delete()
                    continue
                }

                if (isHashUploaded(hash) || isHashQueued(hash)) {
                    destFile.delete()
                    continue
                }

                val modifiedMs = doc.lastModified().takeIf { it > 0L } ?: System.currentTimeMillis()
                val parsed = parseOemFileName(docName)
                val callLog = queryLatestCallLog(aroundTimeMs = modifiedMs)
                val mediaDuration = readMediaDurationSec(destFile)

                val durationSec = when {
                    mediaDuration > 0 -> mediaDuration
                    (callLog?.durationSec ?: 0) > 0 -> callLog!!.durationSec
                    else -> 0
                }
                if (durationSec in 1..2) {
                    // Too short (<3s), skip accidental clip
                    destFile.delete()
                    recordUploadedHash(hash)
                    continue
                }

                val peerPhone = callLog?.peerPhone ?: parsed.phone
                val peerName = callLog?.peerName ?: parsed.name
                val direction = callLog?.direction ?: "OUTBOUND"
                val calledAtMs = callLog?.dateMs?.takeIf { it > 0L }
                    ?: (modifiedMs - durationSec * 1000L).coerceAtLeast(0L)

                val item = QueuedCallItem(
                    id = id,
                    channel = "PHONE",
                    direction = direction,
                    peerPhone = peerPhone,
                    peerName = peerName,
                    durationSec = durationSec,
                    calledAt = isoNow(calledAtMs),
                    clientHash = hash,
                    provider = "android_system_recorder",
                    fileName = docName,
                    mime = mimeForExt(ext),
                    audioFilePath = destFile.absolutePath,
                    sizeBytes = destFile.length(),
                    createdAt = isoNow()
                )
                saveQueueItem(item)
                broadcastCaptured(context, item.id, item.channel)
                added++
            } catch (e: Exception) {
                Log.w(TAG, "Error importing SAF recording ${doc.name}", e)
            }
        }
        return added
    }

    private fun collectAudioFiles(
        dir: DocumentFile,
        cutoffMs: Long,
        depth: Int,
        out: MutableList<DocumentFile>
    ) {
        if (depth > 3 || out.size >= 100) return
        val children = try {
            dir.listFiles()
        } catch (_: Exception) {
            return
        }
        for (child in children) {
            if (out.size >= 100) break
            if (child.isDirectory) {
                collectAudioFiles(child, cutoffMs, depth + 1, out)
            } else if (child.isFile) {
                val name = child.name ?: continue
                if (extractExtension(name) == null) continue
                val modified = child.lastModified()
                if (modified == 0L || modified >= cutoffMs) {
                    out.add(child)
                }
            }
        }
    }

    private fun copyAndHashDocument(uri: Uri, dest: File): String? {
        return try {
            val md = MessageDigest.getInstance("SHA-256")
            context.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(dest).use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        md.update(buf, 0, read)
                        output.write(buf, 0, read)
                    }
                    output.flush()
                }
            } ?: return null
            bytesToHex(md.digest())
        } catch (e: Exception) {
            Log.w(TAG, "Failed to copy SAF file $uri", e)
            null
        }
    }

    companion object {
        private const val TAG = "CallCaptureStore"
        private const val PREFS_NAME = "kg_call_capture_prefs"
        private const val QUEUE_DIR_NAME = "call_queue"
        private const val MAX_UPLOADED_HASHES = 500
        private const val MIN_SAF_AUDIO_BYTES = 2048L

        private const val KEY_ENABLED = "enabled"
        private const val KEY_CAPTURE_PHONE = "capture_phone"
        private const val KEY_CAPTURE_WECHAT = "capture_wechat"
        private const val KEY_CAPTURE_WEWORK = "capture_wework"
        private const val KEY_USE_SYSTEM_FOLDER = "use_system_folder"
        private const val KEY_USE_ACCESSIBILITY_RECORDER = "use_accessibility_recorder"
        private const val KEY_DEFAULT_CALL_TYPE = "default_call_type"
        private const val KEY_SAF_TREE_URI = "saf_tree_uri"
        private const val KEY_UPLOADED_HASHES = "uploaded_hashes"

        private const val KEY_PHONE_LAST_STATE = "phone_last_state"
        private const val KEY_PHONE_IS_INBOUND = "phone_is_inbound"
        private const val KEY_PHONE_INCOMING_NUMBER = "phone_incoming_number"
        private const val KEY_PHONE_OFFHOOK_AT = "phone_offhook_at"

        const val ACTION_CALL_CAPTURED = "com.kindergarten.callcapture.ACTION_CALL_CAPTURED"
        const val EXTRA_ITEM_ID = "item_id"
        const val EXTRA_CHANNEL = "channel"

        private val VALID_CALL_TYPES = setOf("AUTO", "SALES", "PARENT_TEACHER")
        private val SUPPORTED_EXTS = setOf("m4a", "mp3", "amr", "wav", "aac", "ogg", "3gp")
        private val MOBILE_REGEX = Regex("""(?<!\d)(?:\+?86[\s-]?)?(1[3-9]\d{9})(?!\d)""")
        private val LANDLINE_REGEX = Regex("""(?<!\d)(0\d{2,3}[-]?\d{7,8}|400[-]?\d{7})(?!\d)""")
        private val MIUI_NAME_REGEX = Regex("""通话录音@([^(]+)\(([^)]+)\)""")

        private val LOCK = Any()

        fun computeSha256(file: File): String {
            val md = MessageDigest.getInstance("SHA-256")
            FileInputStream(file).use { input ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    md.update(buf, 0, read)
                }
            }
            return bytesToHex(md.digest())
        }

        private fun bytesToHex(bytes: ByteArray): String {
            val sb = StringBuilder(bytes.size * 2)
            for (b in bytes) {
                sb.append(String.format(Locale.US, "%02x", b))
            }
            return sb.toString()
        }

        fun isoNow(ms: Long = System.currentTimeMillis()): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            return sdf.format(Date(ms))
        }

        fun extractExtension(fileName: String): String? {
            val dot = fileName.lastIndexOf('.')
            if (dot <= 0 || dot >= fileName.length - 1) return null
            val ext = fileName.substring(dot + 1).lowercase(Locale.US)
            return if (ext in SUPPORTED_EXTS) ext else null
        }

        fun mimeForExt(ext: String): String = when (ext.lowercase(Locale.US)) {
            "m4a" -> "audio/mp4"
            "mp3" -> "audio/mpeg"
            "amr" -> "audio/amr"
            "wav" -> "audio/wav"
            "aac" -> "audio/aac"
            "ogg" -> "audio/ogg"
            "3gp" -> "audio/3gpp"
            else -> "audio/mp4"
        }

        fun normalizePhone(raw: String?): String? {
            if (raw.isNullOrBlank()) return null
            var cleaned = raw.trim().replace(Regex("""[\s\-()（）]"""), "")
            if (cleaned.startsWith("+86")) cleaned = cleaned.substring(3)
            else if (cleaned.startsWith("0086")) cleaned = cleaned.substring(4)
            else if (cleaned.length == 13 && cleaned.startsWith("861")) cleaned = cleaned.substring(2)
            return cleaned.takeIf { it.length >= 5 }
        }

        data class ParsedFileName(val phone: String?, val name: String?)

        fun parseOemFileName(fileName: String): ParsedFileName {
            val base = fileName.substringBeforeLast('.')
            // Xiaomi MIUI: 通话录音@张妈妈(13800138000)_20261201143022
            val miuiMatch = MIUI_NAME_REGEX.find(base)
            if (miuiMatch != null) {
                val rawName = miuiMatch.groupValues[1].trim()
                val rawPhone = normalizePhone(miuiMatch.groupValues[2])
                val cleanName = rawName.takeIf { it.isNotBlank() && normalizePhone(it) != rawPhone }
                return ParsedFileName(phone = rawPhone, name = cleanName)
            }

            // Generic mobile or landline extraction (Huawei / OPPO / vivo / Samsung)
            val phone = MOBILE_REGEX.find(base)?.groupValues?.get(1)
                ?: LANDLINE_REGEX.find(base)?.groupValues?.get(1)?.replace("-", "")

            // Try to extract human name prefix before phone/timestamp
            val stripped = base
                .replace(Regex("""^(通话录音|Call\s*recording|Record)[_\s@-]*""", RegexOption.IGNORE_CASE), "")
                .replace(Regex("""[_@\s-]*\d{6,14}(?:[_-]\d{4,6})?$"""), "")
                .replace(phone ?: "", "")
                .trim(' ', '_', '-', '@', '(', ')', '（', '）')

            val name = stripped.takeIf {
                it.isNotBlank() && it.length in 1..24 && !it.all { ch -> ch.isDigit() || ch == '_' || ch == '-' }
            }
            return ParsedFileName(phone = normalizePhone(phone), name = name)
        }

        fun readMediaDurationSec(file: File): Int {
            val retriever = MediaMetadataRetriever()
            return try {
                retriever.setDataSource(file.absolutePath)
                val ms = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                (ms / 1000L).toInt().coerceAtLeast(0)
            } catch (_: Exception) {
                0
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                }
            }
        }

        fun friendlySafLabel(uriString: String): String {
            if (uriString.isBlank()) return ""
            return try {
                val decoded = URLDecoder.decode(uriString, "UTF-8")
                val treeIdx = decoded.indexOf("/tree/")
                val tail = if (treeIdx >= 0) decoded.substring(treeIdx + 6) else decoded
                val colonIdx = tail.indexOf(':')
                if (colonIdx >= 0 && colonIdx + 1 < tail.length) {
                    tail.substring(colonIdx + 1)
                } else {
                    tail
                }
            } catch (_: Exception) {
                uriString
            }
        }

        fun sanitizeId(id: String): String? {
            val trimmed = id.trim()
            if (trimmed.isEmpty() || trimmed.contains("..") || trimmed.contains("/") || trimmed.contains("\\")) {
                return null
            }
            return trimmed
        }

        fun broadcastCaptured(context: Context, itemId: String, channel: String) {
            try {
                val intent = Intent(ACTION_CALL_CAPTURED).apply {
                    setPackage(context.packageName)
                    putExtra(EXTRA_ITEM_ID, itemId)
                    putExtra(EXTRA_CHANNEL, channel)
                }
                context.applicationContext.sendBroadcast(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to broadcast captured event", e)
            }
        }
    }
}
