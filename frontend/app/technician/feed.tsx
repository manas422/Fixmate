import { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, TextInput, Modal, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useAuth } from "@/src/auth";
import { apiFetch, colors, spacing, radius } from "@/src/api";

type Req = { id: string; category: string; description: string; expected_budget: number; address: string; ai_diagnosis?: any; created_at: string };

export default function TechFeed() {
  const { user, refresh } = useAuth();
  const [items, setItems] = useState<Req[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState(!!user?.is_online);
  const [quoteFor, setQuoteFor] = useState<Req | null>(null);

  const load = useCallback(async () => {
    try { setItems(await apiFetch<Req[]>("/tech/feed")); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function toggleOnline() {
    const next = !online;
    setOnline(next);
    try { await apiFetch(`/tech/online?is_online=${next}`, { method: "POST" }); await refresh(); } catch {}
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Available requests</Text>
          <Text style={styles.subtitle}>{user?.category?.toUpperCase()} · ★ {user?.rating?.toFixed(1)} · ₹{(user?.earnings ?? 0).toFixed(0)}</Text>
        </View>
        <Pressable testID="online-toggle" onPress={toggleOnline} style={[styles.onlinePill, online && { backgroundColor: colors.success }]}>
          <View style={[styles.onlineDot, { backgroundColor: online ? "#FFF" : colors.onSurface3 }]} />
          <Text style={[styles.onlineText, online && { color: "#FFF" }]}>{online ? "Online" : "Offline"}</Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="flash-outline" size={48} color={colors.onSurface3} />
            <Text style={{ color: colors.onSurface2, marginTop: 8 }}>No nearby requests right now</Text>
            <Text style={{ color: colors.onSurface3, fontSize: 12, marginTop: 4 }}>Pull to refresh</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card} testID={`feed-${item.id}`}>
            <View style={styles.cardTop}>
              <View style={styles.catPill}><Text style={styles.catPillText}>{item.category.toUpperCase()}</Text></View>
              <Text style={styles.budget}>Budget ₹{item.expected_budget}</Text>
            </View>
            <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="location-outline" size={14} color={colors.onSurface3} />
              <Text style={styles.meta} numberOfLines={1}>{item.address}</Text>
            </View>
            {item.ai_diagnosis?.estimated_total_inr && (
              <View style={styles.aiRow}>
                <Ionicons name="sparkles" size={12} color={colors.brandPrimary} />
                <Text style={styles.aiText}>AI estimate: ₹{item.ai_diagnosis.estimated_total_inr[0]}-{item.ai_diagnosis.estimated_total_inr[1]}</Text>
              </View>
            )}
            <Pressable testID={`quote-${item.id}`} onPress={() => setQuoteFor(item)} style={styles.quoteBtn}>
              <Text style={styles.quoteBtnText}>Submit quote</Text>
            </Pressable>
          </View>
        )}
      />

      <QuoteModal req={quoteFor} onClose={() => setQuoteFor(null)} onSubmitted={() => { setQuoteFor(null); load(); }} />
    </SafeAreaView>
  );
}

function QuoteModal({ req, onClose, onSubmitted }: { req: Req | null; onClose: () => void; onSubmitted: () => void }) {
  const [price, setPrice] = useState("");
  const [eta, setEta] = useState("20");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    if (req) { setPrice(String(req.expected_budget || "")); setEta("20"); setNote(""); setErr(null); }
  }, [req]));

  async function submit() {
    if (!req) return;
    setErr(null); setBusy(true);
    try {
      await apiFetch("/quotes", { method: "POST", body: { request_id: req.id, price: Number(price) || 0, eta_minutes: Number(eta) || 0, note: note || undefined } });
      onSubmitted();
    } catch (e: any) {
      setErr(e?.message || "Failed");
    } finally { setBusy(false); }
  }

  return (
    <Modal visible={!!req} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalScrim}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Your quote</Text>
            <Text style={styles.sheetSub}>Customer budget: ₹{req?.expected_budget}</Text>
            <Text style={styles.label}>Price (₹)</Text>
            <TextInput testID="quote-price" value={price} onChangeText={setPrice} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>ETA (minutes)</Text>
            <TextInput testID="quote-eta" value={eta} onChangeText={setEta} keyboardType="number-pad" style={styles.input} />
            <Text style={styles.label}>Note (optional)</Text>
            <TextInput testID="quote-note" value={note} onChangeText={setNote} placeholder="Includes materials, 30-min job" placeholderTextColor={colors.onSurface3} style={styles.input} />
            {err && <Text style={{ color: colors.error, marginTop: 6 }}>{err}</Text>}
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
              <Pressable testID="quote-cancel" onPress={onClose} style={[styles.cta, { backgroundColor: colors.surface2, flex: 1 }]}><Text style={[styles.ctaText, { color: colors.onSurface }]}>Cancel</Text></Pressable>
              <Pressable testID="quote-submit" onPress={submit} disabled={busy} style={[styles.cta, { flex: 1 }]}>
                {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Submit</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  subtitle: { color: colors.onSurface2, fontSize: 12, marginTop: 2 },
  onlinePill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface2, minHeight: 36 },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  onlineText: { fontWeight: "700", color: colors.onSurface2, fontSize: 12 },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  catPill: { backgroundColor: colors.brandTertiary, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill },
  catPillText: { color: colors.brandPrimary, fontWeight: "800", fontSize: 10, letterSpacing: 0.8 },
  budget: { fontWeight: "800", color: colors.onSurface },
  desc: { fontSize: 15, fontWeight: "600", color: colors.onSurface, marginTop: spacing.sm },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  meta: { color: colors.onSurface2, fontSize: 12, flex: 1 },
  aiRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  aiText: { fontSize: 12, color: colors.brandPrimary, fontWeight: "600" },
  quoteBtn: { marginTop: spacing.md, backgroundColor: colors.brandPrimary, paddingVertical: 12, borderRadius: radius.md, alignItems: "center", minHeight: 44 },
  quoteBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
  empty: { padding: spacing.xxl, alignItems: "center" },
  modalScrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, padding: spacing.lg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: spacing.xxl },
  sheetHandle: { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: "center", marginBottom: spacing.md },
  sheetTitle: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  sheetSub: { color: colors.onSurface2, marginBottom: spacing.md },
  label: { fontSize: 12, fontWeight: "700", color: colors.onSurface2, marginTop: spacing.md, marginBottom: 4 },
  input: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: 12, fontSize: 15, color: colors.onSurface, borderWidth: 1, borderColor: colors.border },
  cta: { paddingVertical: 14, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandPrimary, minHeight: 48 },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "800" },
});
