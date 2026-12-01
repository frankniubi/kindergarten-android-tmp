import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/lib/context";
import { detectDefaultBaseUrl } from "@/lib/api";
import { COLORS, RADIUS, themed } from "@/lib/theme";
import { Btn } from "./UI";

/** Sign-in for teachers / 教研 / 园长. Accounts are created by the 园长 in the web admin. */
export function LoginScreen() {
  const { login, baseUrl, updateBaseUrl } = useApp();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [server, setServer] = useState(baseUrl);

  const submit = async () => {
    setLoading(true);
    setError("");
    try {
      if (server.trim() && server.trim().replace(/\/$/, "") !== baseUrl) await updateBaseUrl(server);
      await login(phone, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.wrap}>
        <View>
          <Text style={styles.product}>Kindergarten</Text>
          <Text style={styles.title}>登录</Text>
        </View>

        <View style={{ gap: 14 }}>
          <View>
            <Text style={styles.label}>手机号</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              autoComplete="username"
              textContentType="username"
              style={styles.input}
              placeholderTextColor={COLORS.ash}
            />
          </View>
          <View>
            <Text style={styles.label}>密码</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              onSubmitEditing={submit}
              style={styles.input}
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Btn label="登录" size="lg" loading={loading} disabled={!phone.trim() || !password} onPress={submit} />
          <Text style={styles.hint}>账号由园长在后台开通，忘记密码请联系园长重置。</Text>
        </View>

        <View>
          <Pressable onPress={() => setShowServer((v) => !v)} hitSlop={8}>
            <Text style={styles.serverToggle}>服务器：{baseUrl}</Text>
          </Pressable>
          {showServer && (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <TextInput
                value={server}
                onChangeText={setServer}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[styles.input, { flex: 1 }]}
              />
              <Btn label="默认" variant="secondary" onPress={() => setServer(detectDefaultBaseUrl())} />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.canvas },
  wrap: { flex: 1, paddingHorizontal: 24, paddingVertical: 28, justifyContent: "space-between" },
  product: { fontSize: 14, color: COLORS.ash },
  title: { marginTop: 8, fontSize: 30, fontWeight: "700", color: COLORS.ink, letterSpacing: -0.5 },
  label: { fontSize: 13, color: COLORS.graphite, marginBottom: 6 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.fog,
    borderRadius: RADIUS.button,
    paddingHorizontal: 12,
    fontSize: 15,
    color: COLORS.ink,
    backgroundColor: COLORS.white,
  },
  error: { color: COLORS.danger, fontSize: 13 },
  hint: { color: COLORS.ash, fontSize: 12.5 },
  serverToggle: { color: COLORS.ash, fontSize: 12.5 },
}));
