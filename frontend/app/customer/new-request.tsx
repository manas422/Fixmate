import { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, TextInput, Pressable, ScrollView, ActivityIndicator,
  KeyboardAvoidingView, Platform, Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { apiFetch, colors, spacing, radius } from "@/src/api";

type Cat = { id: string; name: string };
type Diagnosis = {
  identified_problem: string;
  probable_cause: string;
  category: string;
  estimated_total_inr: [number, number];
  estimated_duration_minutes: [number, number];
  materials_needed: string[];
  urgency: string;
};

export default function NewRequest() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const [cats, setCats] = useState<Cat[]>([]);
  const [category, setCategory] = useState<string>(params.category || "electrician");
  const [desc, setDesc] = useState("");
  const [budget, setBudget] = useState("500");
  const [address, setAddress] = useState("");
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [diag, setDiag] = useState<Diagnosis | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Cat[]>("/categories", { auth: false }).then(setCats).catch(() => {});
  }, []);

  async function pickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"], base64: true, quality: 0.6, allowsEditing: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      setImageB64(res.assets[0].base64);
    }
  }

  async function runDiagnose() {
    if (!desc.trim()) { setErr("Please describe the issue first"); return; }
    setErr(null); setDiagLoading(true); setDiag(null);
    try {
      const r = await apiFetch<{ diagnosis: Diagnosis }>("/ai/diagnose", {
        method: "POST", body: { description: desc, category, image_base64: imageB64 },
      });
      setDiag(r.diagnosis);
      if (r.diagnosis.estimated_total_inr) {
        const avg = Math.round((r.diagnosis.estimated_total_inr[0] + r.diagnosis.estimated_total_inr[1]) / 2);
        setBudget(String(avg));
      }
      if (r.diagnosis.category) setCategory(r.diagnosis.category);
    } catch (e: any) {
      setErr(e?.message || "AI diagnosis failed");
    } finally {
      setDiagLoading(false);
    }
  }

  async function submit() {
    if (!desc.trim() || !address.trim()) { setErr("Description and address required"); return; }
    setErr(null); setSubmitting(true);
    try {
      const req = await apiFetch<{ id: string }>("/requests", {
        method: "POST",
        body: {
          category, description: desc, expected_budget: Number(budget) || 0, address,
          image_base64: imageB64, ai_diagnosis: diag,
        },
      });
      router.replace(`/customer/${req.id}`);
    } catch (e: any) {
      setErr(e?.message || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}>
        <Pressable testID="back-btn" onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>New request</Text>
        <View style={{ width: 26 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 4 }}>
            {cats.map((c) => (
              <Pressable key={c.id} testID={`cat-chip-${c.id}`} onPress={() => setCategory(c.id)}
                style={[styles.chip, category === c.id && styles.chipActive]}>
                <Text style={[styles.chipText, category === c.id && styles.chipTextActive]}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={[styles.label, { marginTop: spacing.lg }]}>Describe the problem</Text>
          <TextInput
            testID="req-description"
            value={desc} onChangeText={setDesc} multiline numberOfLines={4}
            style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
            placeholder="E.g. The kitchen sink P-trap is leaking and water collects under the cabinet…"
            placeholderTextColor={colors.onSurface3}
          />

          <Text style={[styles.label, { marginTop: spacing.lg }]}>Photo (optional)</Text>
          <Pressable testID="pick-image" onPress={pickImage} style={styles.imagePick}>
            {imageB64 ? (
              <Image source={{ uri: `data:image/jpeg;base64,${imageB64}` }} style={styles.imgPreview} />
            ) : (
              <View style={styles.imagePlaceholder}>
                <Ionicons name="camera" size={28} color={colors.onSurface2} />
                <Text style={{ color: colors.onSurface2, marginTop: 6 }}>Tap to add a photo</Text>
              </View>
            )}
          </Pressable>

          <Pressable testID="ai-diagnose-btn" onPress={runDiagnose} style={styles.aiBtn} disabled={diagLoading}>
            {diagLoading ? <ActivityIndicator color={colors.brandPrimary} /> : (
              <>
                <Ionicons name="sparkles" size={18} color={colors.brandPrimary} />
                <Text style={styles.aiBtnText}>Diagnose with AI</Text>
              </>
            )}
          </Pressable>

          {diag && (
            <View style={styles.diagCard} testID="ai-diagnosis-result">
              <View style={styles.diagHeader}>
                <Ionicons name="sparkles" size={16} color={colors.brandPrimary} />
                <Text style={styles.diagHeaderText}>AI Diagnosis</Text>
                <View style={[styles.urgencyPill, { backgroundColor: urgencyColor(diag.urgency) }]}>
                  <Text style={styles.urgencyText}>{(diag.urgency || "medium").toUpperCase()}</Text>
                </View>
              </View>
              <Text style={styles.diagProblem}>{diag.identified_problem}</Text>
              <Text style={styles.diagCause}>{diag.probable_cause}</Text>
              <View style={styles.diagRow}>
                <Stat label="Estimated cost" value={`₹${diag.estimated_total_inr?.[0] || 0} - ₹${diag.estimated_total_inr?.[1] || 0}`} />
                <Stat label="Duration" value={`${diag.estimated_duration_minutes?.[0] || 0}-${diag.estimated_duration_minutes?.[1] || 60} min`} />
              </View>
              {diag.materials_needed?.length > 0 && (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.matLabel}>Likely materials</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {diag.materials_needed.map((m, i) => (
                      <View key={i} style={styles.matChip}><Text style={styles.matChipText}>{m}</Text></View>
                    ))}
                  </View>
                </View>
              )}
            </View>
          )}

          <Text style={[styles.label, { marginTop: spacing.lg }]}>Your expected budget (₹)</Text>
          <TextInput
            testID="req-budget" value={budget} onChangeText={setBudget} keyboardType="number-pad"
            style={styles.input} placeholderTextColor={colors.onSurface3}
          />

          <Text style={[styles.label, { marginTop: spacing.lg }]}>Service address</Text>
          <TextInput
            testID="req-address" value={address} onChangeText={setAddress}
            placeholder="Flat 502, Greenview Apartments, Pune"
            style={styles.input} placeholderTextColor={colors.onSurface3}
          />

          {err && <Text style={styles.err}>{err}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        <Pressable testID="submit-request" onPress={submit} disabled={submitting} style={[styles.cta, submitting && { opacity: 0.6 }]}>
          {submitting ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Request quotes</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}
function urgencyColor(u?: string) {
  return u === "high" ? "#FEE2E2" : u === "low" ? "#DCFCE7" : "#FEF3C7";
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 17, fontWeight: "700", color: colors.onSurface },
  label: { fontSize: 13, fontWeight: "700", color: colors.onSurface2, marginBottom: 6 },
  input: { backgroundColor: colors.surface2, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 15, color: colors.onSurface, borderWidth: 1, borderColor: colors.border },
  chip: { flexShrink: 0, paddingHorizontal: spacing.lg, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary },
  chipText: { color: colors.onSurface2, fontWeight: "600", fontSize: 13 },
  chipTextActive: { color: colors.brandPrimary },
  imagePick: { borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", minHeight: 140, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2 },
  imagePlaceholder: { alignItems: "center", justifyContent: "center", padding: spacing.xl },
  imgPreview: { width: "100%", height: 180, resizeMode: "cover" },
  aiBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.brandTertiary, paddingVertical: 14, borderRadius: radius.md, marginTop: spacing.md, minHeight: 48 },
  aiBtnText: { color: colors.brandPrimary, fontWeight: "700" },
  diagCard: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  diagHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  diagHeaderText: { fontWeight: "800", color: colors.brandPrimary, flex: 1 },
  urgencyPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  urgencyText: { fontSize: 10, fontWeight: "800", color: "#000" },
  diagProblem: { fontSize: 17, fontWeight: "800", color: colors.onSurface, marginTop: 6 },
  diagCause: { fontSize: 13, color: colors.onSurface2, marginTop: 4 },
  diagRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md },
  statLabel: { fontSize: 11, color: colors.onSurface3, fontWeight: "700" },
  statValue: { fontSize: 15, color: colors.onSurface, fontWeight: "800", marginTop: 2 },
  matLabel: { fontSize: 11, color: colors.onSurface3, fontWeight: "700", marginBottom: 4 },
  matChip: { backgroundColor: colors.surface2, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  matChipText: { fontSize: 12, color: colors.onSurface2 },
  err: { color: colors.error, fontSize: 13, marginTop: spacing.md },
  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.surface },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: 16, borderRadius: radius.md, alignItems: "center", minHeight: 52 },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 16 },
});
