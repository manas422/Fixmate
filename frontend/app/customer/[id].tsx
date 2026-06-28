import { useCallback, useEffect, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Image, TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiFetch, colors, spacing, radius } from "@/src/api";

type Quote = { id: string; technician_name: string; price: number; eta_minutes: number; distance_km: number; rating: number; ratings_count: number; experience_years: number; note?: string };
type Req = any;

export default function CustomerRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [req, setReq] = useState<Req | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<Req>(`/requests/${id}`);
      setReq(r);
      if (r.status === "pending_quotes") {
        const q = await apiFetch<Quote[]>(`/requests/${id}/quotes`);
        setQuotes(q);
      }
    } catch {}
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(load, 3500);
    return () => clearInterval(t);
  }, [load]);

  if (!req) {
    return <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>;
  }

  async function accept(q: Quote) {
    setBusy(true);
    try {
      await apiFetch("/quotes/accept", { method: "POST", body: { request_id: id, quote_id: q.id } });
      await load();
    } finally { setBusy(false); }
  }
  async function payVisit() {
    setBusy(true);
    try { await apiFetch("/pay", { method: "POST", body: { request_id: id, kind: "visit" } }); await load(); }
    finally { setBusy(false); }
  }
  async function payFinal() {
    setBusy(true);
    try { await apiFetch("/pay", { method: "POST", body: { request_id: id, kind: "final" } }); await load(); }
    finally { setBusy(false); }
  }
  async function decideMaterials(approve: boolean) {
    setBusy(true);
    try { await apiFetch("/customer/materials/decide", { method: "POST", body: { request_id: id, approve } }); await load(); }
    finally { setBusy(false); }
  }
  async function submitRating() {
    setBusy(true);
    try {
      await apiFetch("/rate", { method: "POST", body: { request_id: id, rating, review } });
      router.replace("/customer/jobs");
    } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="chevron-back" size={26} color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>Request</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 160 }}>
        <View style={styles.summary}>
          <Text style={styles.summaryCat}>{req.category?.toUpperCase()}</Text>
          <Text style={styles.summaryDesc}>{req.description}</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryBudget}>Budget: ₹{req.expected_budget}</Text>
            <View style={styles.statusPill}><Text style={styles.statusPillText}>{prettify(req.status)}</Text></View>
          </View>
          {req.image_base64 && <Image source={{ uri: `data:image/jpeg;base64,${req.image_base64}` }} style={styles.summaryImg} />}
        </View>

        {req.status === "pending_quotes" && (
          <View>
            <Text style={styles.sectionTitle}>Quotes ({quotes.length})</Text>
            {quotes.length === 0 ? (
              <View style={styles.radar}>
                <ActivityIndicator color={colors.brandPrimary} />
                <Text style={styles.radarText}>Looking for nearby pros…</Text>
              </View>
            ) : (
              quotes.map((q) => (
                <View key={q.id} style={styles.quoteCard} testID={`quote-${q.id}`}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{q.technician_name?.[0]?.toUpperCase() || "T"}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.qName}>{q.technician_name}</Text>
                    <View style={styles.qMetaRow}>
                      <Ionicons name="star" size={12} color="#F59E0B" />
                      <Text style={styles.qMeta}>{q.rating.toFixed(1)} ({q.ratings_count})</Text>
                      <Text style={styles.qDot}>·</Text>
                      <Text style={styles.qMeta}>{q.distance_km} km</Text>
                      <Text style={styles.qDot}>·</Text>
                      <Text style={styles.qMeta}>ETA {q.eta_minutes}m</Text>
                    </View>
                    {q.note && <Text style={styles.qNote} numberOfLines={1}>{q.note}</Text>}
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.qPrice}>₹{q.price}</Text>
                    <Pressable testID={`accept-${q.id}`} disabled={busy} onPress={() => accept(q)} style={styles.acceptBtn}>
                      <Text style={styles.acceptText}>Accept</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {req.status === "awaiting_visit_payment" && req.selected_quote && (
          <View style={styles.bigCard}>
            <Text style={styles.cardTitle}>Pay visit fee to dispatch</Text>
            <Text style={styles.cardSub}>You selected {req.selected_quote.technician_name} at ₹{req.selected_quote.price}.</Text>
            <View style={{ marginVertical: spacing.md, padding: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md }}>
              <Text style={{ color: colors.brandPrimary, fontWeight: "700" }}>Visit fee</Text>
              <Text style={{ fontSize: 26, fontWeight: "800", color: colors.brandPrimary }}>₹49</Text>
              <Text style={{ fontSize: 12, color: colors.brandPrimary }}>The remainder is paid after the work is complete.</Text>
            </View>
            <Pressable testID="pay-visit" onPress={payVisit} disabled={busy} style={styles.cta}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Pay ₹49 & dispatch</Text>}
            </Pressable>
          </View>
        )}

        {["tech_dispatched", "in_progress"].includes(req.status) && (
          <View>
            <View style={styles.mapMock}>
              <Ionicons name="map" size={48} color={colors.brandPrimary} />
              <Text style={{ color: colors.brandPrimary, fontWeight: "700", marginTop: 8 }}>Live tracking</Text>
              <Text style={{ color: colors.onSurface2, fontSize: 12 }}>Tech status: {req.tech_status}</Text>
            </View>
            <Timeline status={req.tech_status} />

            {!req.otp_verified && (
              <View style={styles.otpCard} testID="otp-card">
                <Text style={styles.otpLabel}>Share this OTP with technician on arrival</Text>
                <Text style={styles.otpCode}>{req.otp}</Text>
              </View>
            )}

            {req.materials_request && req.materials_request.status === "pending" && (
              <View style={styles.matReqCard} testID="materials-approval">
                <Text style={styles.cardTitle}>Approval needed</Text>
                <Text style={styles.cardSub}>Technician needs extra items/labour:</Text>
                {req.materials_request.materials.map((m: any, i: number) => (
                  <View key={i} style={styles.matLine}>
                    <Text style={{ color: colors.onSurface }}>{m.name} x{m.qty}</Text>
                    <Text style={{ color: colors.onSurface, fontWeight: "700" }}>₹{m.price * m.qty}</Text>
                  </View>
                ))}
                {req.materials_request.additional_labour > 0 && (
                  <View style={styles.matLine}>
                    <Text style={{ color: colors.onSurface }}>Additional labour</Text>
                    <Text style={{ color: colors.onSurface, fontWeight: "700" }}>₹{req.materials_request.additional_labour}</Text>
                  </View>
                )}
                <View style={[styles.matLine, { borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 8 }]}>
                  <Text style={{ fontWeight: "800" }}>Total extra</Text>
                  <Text style={{ fontWeight: "800" }}>₹{req.materials_request.total}</Text>
                </View>
                <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
                  <Pressable testID="materials-reject" onPress={() => decideMaterials(false)} style={[styles.cta, { flex: 1, backgroundColor: colors.surface2 }]}>
                    <Text style={[styles.ctaText, { color: colors.onSurface }]}>Reject</Text>
                  </Pressable>
                  <Pressable testID="materials-approve" onPress={() => decideMaterials(true)} style={[styles.cta, { flex: 1 }]}>
                    <Text style={styles.ctaText}>Approve</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {req.before_photo && (
              <PhotoBlock label="BEFORE" b64={req.before_photo} />
            )}
            {req.after_photo && (
              <PhotoBlock label="AFTER" b64={req.after_photo} />
            )}
          </View>
        )}

        {req.status === "awaiting_final_payment" && (
          <View style={styles.bigCard}>
            <Text style={styles.cardTitle}>Final invoice</Text>
            <Row label="Service" value={`₹${req.base_amount}`} />
            {req.extras_amount > 0 && <Row label="Extras (approved)" value={`₹${req.extras_amount}`} />}
            <Row label="Platform fee" value={`₹${req.platform_fee}`} />
            <View style={styles.divider} />
            <Row label="Total" value={`₹${req.final_amount}`} bold />
            <Pressable testID="pay-final" onPress={payFinal} disabled={busy} style={[styles.cta, { marginTop: spacing.md }]}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Pay ₹{req.final_amount}</Text>}
            </Pressable>
          </View>
        )}

        {req.status === "completed" && (
          <View style={styles.bigCard}>
            <Ionicons name="checkmark-circle" size={48} color={colors.success} style={{ alignSelf: "center" }} />
            <Text style={[styles.cardTitle, { textAlign: "center" }]}>Service completed</Text>
            <Text style={[styles.cardSub, { textAlign: "center" }]}>
              Warranty valid for 3 days. AI will remind you of preventive maintenance.
            </Text>
            {!req.rating ? (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.label}>Rate the technician</Text>
                <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginVertical: spacing.md }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} testID={`star-${n}`} onPress={() => setRating(n)}>
                      <Ionicons name={n <= rating ? "star" : "star-outline"} size={32} color="#F59E0B" />
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  testID="review-text" value={review} onChangeText={setReview} placeholder="Leave a review (optional)"
                  placeholderTextColor={colors.onSurface3} style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
                  multiline
                />
                <Pressable testID="submit-rating" onPress={submitRating} disabled={busy} style={[styles.cta, { marginTop: spacing.md }]}>
                  {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Submit rating</Text>}
                </Pressable>
              </View>
            ) : (
              <Text style={{ textAlign: "center", marginTop: spacing.md, color: colors.onSurface2 }}>You rated {req.rating}★</Text>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PhotoBlock({ label, b64 }: { label: string; b64: string }) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      <Image source={{ uri: `data:image/jpeg;base64,${b64}` }} style={styles.bigImg} />
    </View>
  );
}
function Row({ label, value, bold }: any) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
      <Text style={{ color: colors.onSurface2, fontWeight: bold ? "800" : "600", fontSize: bold ? 16 : 14 }}>{label}</Text>
      <Text style={{ color: colors.onSurface, fontWeight: bold ? "800" : "700", fontSize: bold ? 18 : 14 }}>{value}</Text>
    </View>
  );
}
function Timeline({ status }: { status: string }) {
  const steps = [
    { id: "en_route", label: "En route" },
    { id: "arrived", label: "Arrived" },
    { id: "in_progress", label: "Working" },
    { id: "completed", label: "Done" },
  ];
  const idx = steps.findIndex((s) => s.id === status);
  return (
    <View style={styles.timeline}>
      {steps.map((s, i) => (
        <View key={s.id} style={{ flex: 1, alignItems: "center" }}>
          <View style={[styles.dot, i <= idx && { backgroundColor: colors.brandPrimary }]} />
          <Text style={[styles.tlLabel, i <= idx && { color: colors.brandPrimary, fontWeight: "700" }]}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}
function prettify(s: string) {
  return ({
    pending_quotes: "Receiving quotes",
    awaiting_visit_payment: "Pay visit fee",
    tech_dispatched: "En route",
    in_progress: "In progress",
    awaiting_final_payment: "Awaiting payment",
    completed: "Completed",
  } as any)[s] || s;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 17, fontWeight: "700", color: colors.onSurface },
  summary: { backgroundColor: colors.surface2, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.lg },
  summaryCat: { fontSize: 10, fontWeight: "800", color: colors.brandPrimary, letterSpacing: 1 },
  summaryDesc: { color: colors.onSurface, marginTop: 4, fontSize: 15, fontWeight: "600" },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm },
  summaryBudget: { color: colors.onSurface2, fontSize: 13 },
  statusPill: { backgroundColor: colors.brandTertiary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  statusPillText: { color: colors.brandPrimary, fontWeight: "700", fontSize: 11 },
  summaryImg: { width: "100%", height: 140, borderRadius: radius.md, marginTop: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.md },
  radar: { padding: spacing.xl, alignItems: "center", backgroundColor: colors.surface2, borderRadius: radius.md },
  radarText: { color: colors.onSurface2, marginTop: 8 },
  quoteCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.brandPrimary, fontWeight: "800", fontSize: 18 },
  qName: { fontWeight: "800", color: colors.onSurface, fontSize: 14 },
  qMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  qMeta: { fontSize: 12, color: colors.onSurface2 },
  qDot: { color: colors.onSurface3, marginHorizontal: 2 },
  qNote: { fontSize: 11, color: colors.onSurface3, marginTop: 2 },
  qPrice: { fontWeight: "800", fontSize: 16, color: colors.onSurface },
  acceptBtn: { marginTop: 6, backgroundColor: colors.brandPrimary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, minHeight: 36, justifyContent: "center" },
  acceptText: { color: colors.onBrandPrimary, fontWeight: "700", fontSize: 12 },
  bigCard: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  cardTitle: { fontSize: 17, fontWeight: "800", color: colors.onSurface },
  cardSub: { fontSize: 13, color: colors.onSurface2, marginTop: 4 },
  mapMock: { height: 200, backgroundColor: colors.brandTertiary, borderRadius: radius.md, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  timeline: { flexDirection: "row", paddingVertical: spacing.md, paddingHorizontal: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.border, marginBottom: 6 },
  tlLabel: { fontSize: 11, color: colors.onSurface3 },
  otpCard: { padding: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md, alignItems: "center", marginBottom: spacing.md },
  otpLabel: { color: colors.brandPrimary, fontWeight: "600", fontSize: 12 },
  otpCode: { fontSize: 36, fontWeight: "800", color: colors.brandPrimary, letterSpacing: 6, marginTop: 4 },
  matReqCard: { padding: spacing.md, backgroundColor: "#FFFBEB", borderRadius: radius.md, borderWidth: 1, borderColor: "#FCD34D", marginBottom: spacing.md },
  matLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  bigImg: { width: "100%", height: 200, borderRadius: radius.md, marginTop: 6 },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: 14, borderRadius: radius.md, alignItems: "center", minHeight: 48, justifyContent: "center" },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "800" },
  divider: { height: 1, backgroundColor: colors.divider, marginVertical: spacing.sm },
  label: { fontSize: 13, fontWeight: "700", color: colors.onSurface2, marginBottom: 6 },
  input: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: spacing.md, color: colors.onSurface },
});
