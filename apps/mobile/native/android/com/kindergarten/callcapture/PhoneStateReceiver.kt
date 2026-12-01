package com.kindergarten.callcapture

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.telephony.TelephonyManager
import android.util.Log
import java.util.concurrent.Executors

class PhoneStateReceiver : BroadcastReceiver() {

    @Suppress("DEPRECATION")
    override fun onReceive(context: Context?, intent: Intent?) {
        if (context == null || intent == null) return
        if (intent.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return

        val stateStr = intent.getStringExtra(TelephonyManager.EXTRA_STATE) ?: return
        val incomingNumber = intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER)
        val appCtx = context.applicationContext
        val store = CallCaptureStore(appCtx)
        val prev = store.loadPhoneState()

        when (stateStr) {
            TelephonyManager.EXTRA_STATE_RINGING -> {
                store.savePhoneState(
                    PhoneStateSnapshot(
                        lastState = "RINGING",
                        isInbound = true,
                        incomingNumber = CallCaptureStore.normalizePhone(incomingNumber) ?: prev.incomingNumber,
                        offhookAtMs = 0L
                    )
                )
            }

            TelephonyManager.EXTRA_STATE_OFFHOOK -> {
                val isInbound = prev.lastState == "RINGING"
                store.savePhoneState(
                    PhoneStateSnapshot(
                        lastState = "OFFHOOK",
                        isInbound = isInbound,
                        incomingNumber = if (isInbound) prev.incomingNumber else null,
                        offhookAtMs = System.currentTimeMillis()
                    )
                )
            }

            TelephonyManager.EXTRA_STATE_IDLE -> {
                val wasInCall = prev.lastState == "OFFHOOK" || prev.lastState == "RINGING"
                store.savePhoneState(
                    PhoneStateSnapshot(
                        lastState = "IDLE",
                        isInbound = false,
                        incomingNumber = null,
                        offhookAtMs = 0L
                    )
                )

                // Stop fallback accessibility recorder if it was recording a PHONE call
                if (CallCaptureForegroundService.isRecordingPhone()) {
                    CallCaptureForegroundService.stop(appCtx)
                }

                if (!wasInCall) return

                val cfg = store.getConfig()
                if (cfg.enabled && cfg.capturePhone && cfg.useSystemFolder && cfg.safTreeUri.isNotBlank()) {
                    val pendingResult = goAsync()
                    mainHandler.postDelayed({
                        ioExecutor.execute {
                            try {
                                val added = store.scanSafFolder(sinceHours = 1.0)
                                Log.i(TAG, "Post-call SAF scan complete, added=$added")
                            } catch (e: Exception) {
                                Log.w(TAG, "Post-call SAF scan failed", e)
                            } finally {
                                try {
                                    pendingResult.finish()
                                } catch (_: Exception) {
                                }
                            }
                        }
                    }, SCAN_DELAY_MS)
                }
            }
        }
    }

    companion object {
        private const val TAG = "PhoneStateReceiver"
        private const val SCAN_DELAY_MS = 3000L
        private val mainHandler = Handler(Looper.getMainLooper())
        private val ioExecutor = Executors.newSingleThreadExecutor()
    }
}
