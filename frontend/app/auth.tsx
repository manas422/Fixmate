import { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { colors, spacing, radius, apiFetch } from "@/src/api";

type Cat = { id: string; name: string };

export default function Auth() {
  const router = useRouter();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [role, setRole] = useState<"customer" | "technician">("customer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [category, setCategory] = useState("electrician");
  const [exp, setExp] = useState("2");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);

  useState(() => {
    apiFetch<Cat[]>("/categories", { auth: false }).then(setCats).catch(() => {});
  });

  async function submit() {
    setErr(null);
    setBusy(true);
    try {
      if (mode === "login") {
        const u = await login(email.trim(), password);
        router.replace(u.role === "customer" ? "/customer/home" : "/technician/feed");
      } else {
        const u = await register({
          email: email.trim(),
          password,
          name: name.trim() || "User",
          phone: phone.trim() || undefined,
          role,
          category: role === "technician" ? category : undefined,
          experience_years: role === "technician" ? Number(exp) || 0 : undefined,
        });
        router.replace(u.role === "customer" ? "/customer/home" : "/technician/feed");
      }
    } catch (e: any) {
      setErr(e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Ionicons name="construct" size={28} color={colors.onBrandPrimary} />
            </View>
            <View>
              <Text style={styles.brandName}>FixMate</Text>
              <Text style={styles.brandTag}>AI-powered home services</Text>
            </View>
          </View>

          <View style={styles.tabs}>
            <Pressable testID="auth-tab-login" onPress={() => setMode("login")} style={[styles.tab, mode === "login" && styles.tabActive]}>
              <Text style={[styles.tabText, mode === "login" && styles.tabTextActive]}>Log in</Text>
            </Pressable>
            <Pressable testID="auth-tab-register" onPress={() => setMode("register")} style={[styles.tab, mode === "register" && styles.tabActive]}>
              <Text style={[styles.tabText, mode === "register" && styles.tabTextActive]}>Sign up</Text>
            </Pressable>
          </View>

          {mode === "register" && (
            <>
              <View style={styles.roleRow}>
                {(["customer", "technician"] as const).map((r) => (
                  <Pressable
                    key={r}
                    testID={`role-${r}`}
                    onPress={() => setRole(r)}
                    style={[styles.roleCard, role === r && styles.roleCardActive]}
                  >
                    <Ionicons
                      name={r === "customer" ? "home" : "hammer"}
                      size={22}
                      color={role === r ? colors.onBrandPrimary : colors.onSurface2}
                    />
                    <Text style={[styles.roleText, role === r && styles.roleTextActive]}>
                      {r === "customer" ? "I need a repair" : "I'm a technician"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Field label="Full name">
                <TextInput testID="reg-name" value={name} onChangeText={setName} style={styles.input} placeholder="John Doe" placeholderTextColor={colors.onSurface3} />
              </Field>
              <Field label="Phone (optional)">
                <TextInput testID="reg-phone" value={phone} onChangeText={setPhone} style={styles.input} placeholder="+91 9xxxxxxxxx" placeholderTextColor={colors.onSurface3} keyboardType="phone-pad" />
              </Field>

              {role === "technician" && (
                <>
                  <Field label="Category">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.xs }}>
                      {cats.map((c) => (
                        <Pressable key={c.id} onPress={() => setCategory(c.id)} style={[styles.chip, category === c.id && styles.chipActive]}>
                          <Text style={[styles.chipText, category === c.id && styles.chipTextActive]}>{c.name}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </Field>
                  <Field label="Experience (years)">
                    <TextInput testID="reg-exp" value={exp} onChangeText={setExp} keyboardType="number-pad" style={styles.input} placeholderTextColor={colors.onSurface3} />
                  </Field>
                </>
              )}
            </>
          )}

          <Field label="Email">
            <TextInput
              testID="auth-email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor={colors.onSurface3}
              style={styles.input}
            />
          </Field>
          <Field label="Password">
            <TextInput
              testID="auth-password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={colors.onSurface3}
              style={styles.input}
            />
          </Field>

          {err && <Text style={styles.err} testID="auth-error">{err}</Text>}

          <Pressable testID="auth-submit" onPress={submit} disabled={busy} style={[styles.cta, busy && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
              <Text style={styles.ctaText}>{mode === "login" ? "Log in" : "Create account"}</Text>
            )}
          </Pressable>

          <Text style={styles.hint}>
            By continuing you agree to FixMate's terms. A 3-day workmanship warranty applies to every job.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, children }: any) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xl, marginTop: spacing.md },
  brandIcon: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  brandName: { fontSize: 26, fontWeight: "800", color: colors.onSurface },
  brandTag: { fontSize: 13, color: colors.onSurface2, marginTop: 2 },
  tabs: { flexDirection: "row", backgroundColor: colors.surface2, padding: 4, borderRadius: radius.pill, marginBottom: spacing.lg },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.surface, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, elevation: 2 },
  tabText: { color: colors.onSurface2, fontWeight: "600" },
  tabTextActive: { color: colors.onSurface, fontWeight: "700" },
  roleRow: { flexDirection: "row", gap: spacing.md, marginBottom: spacing.lg },
  roleCard: { flex: 1, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: "center", gap: 6, minHeight: 80, justifyContent: "center" },
  roleCardActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  roleText: { color: colors.onSurface2, fontWeight: "600", textAlign: "center", fontSize: 13 },
  roleTextActive: { color: colors.onBrandPrimary },
  label: { fontSize: 13, color: colors.onSurface2, marginBottom: 6, fontWeight: "600" },
  input: { backgroundColor: colors.surface2, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 14, fontSize: 16, color: colors.onSurface, borderWidth: 1, borderColor: colors.border },
  chip: { flexShrink: 0, paddingHorizontal: spacing.lg, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary },
  chipText: { color: colors.onSurface2, fontWeight: "600", fontSize: 13 },
  chipTextActive: { color: colors.brandPrimary },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.md, alignItems: "center", marginTop: spacing.md, minHeight: 52 },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 16 },
  err: { color: colors.error, marginBottom: spacing.sm, fontSize: 13 },
  hint: { fontSize: 12, color: colors.onSurface3, textAlign: "center", marginTop: spacing.lg },
});
