import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Image, ActivityIndicator, TextInput, KeyboardAvoidingView, Platform, Modal } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { apiFetch, colors, spacing, radius } from "@/src/api";

export default function TechJobDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [req, setReq] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [showMat, setShowMat] = useState(false);

  const load = useCallback(async () => {
    try { setReq(await apiFetch(`/requests/${id}`)); } catch {}
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  if (!req) return <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>;

  async function setStatus(s: "en_route" | "arrived") {
    setBusy(true);
    try { await apiFetch("/tech/status", { method: "POST", body: { request_id: id, new_status: s } }); await load(); }
    finally { setBusy(false); }
  }
  async function verifyOtp() {
    setBusy(true);
    try { await apiFetch("/tech/verify-otp", { method: "POST", body: { request_id: id, otp } }); setOtp(""); await load(); }
    catch (e: any) { alert(e?.message || "Wrong OTP"); }
    finally { setBusy(false); }
  }
  async function uploadPhoto(kind: "before" | "after") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.55 });
    if (res.canceled || !res.assets[0]?.base64) return;
    setBusy(true);
    try { await apiFetch("/tech/photo", { method: "POST", body: { request_id: id, kind, image_base64: res.assets[0].base64 } }); await load(); }
    finally { setBusy(false); }
  }
  async function completeJob() {
    setBusy(true);
    try { await apiFetch("/tech/complete", { method: "POST", body: { request_id: id } }); await load(); }
    catch (e: any) { alert(e?.message || "Failed"); }
    finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="chevron-back" size={26} color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>Job</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 120 }}>
        <View style={styles.summary}>
          <Text style={styles.summaryCat}>{req.category?.toUpperCase()} · ₹{req.selected_quote?.price}</Text>
          <Text style={styles.summaryDesc}>{req.description}</Text>
          <Text style={styles.address}><Ionicons name="location" size={12} color={colors.onSurface2} /> {req.address}</Text>
          <Text style={styles.customer}>Customer: {req.customer_name}</Text>
        </View>

        {req.status === "tech_dispatched" && req.tech_status === "en_route" && (
          <Pressable testID="mark-arrived" disabled={busy} onPress={() => setStatus("arrived")} style={styles.cta}>
            <Text style={styles.ctaText}>I've arrived</Text>
          </Pressable>
        )}

        {req.tech_status === "arrived" && !req.otp_verified && (
          <View style={styles.bigCard}>
            <Text style={styles.cardTitle}>Enter customer's OTP</Text>
            <Text style={styles.cardSub}>Ask the customer to share their 4-digit OTP.</Text>
            <TextInput
              testID="otp-input" value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={4}
              style={[styles.input, { fontSize: 28, letterSpacing: 12, textAlign: "center", marginTop: spacing.md }]}
              placeholder="••••" placeholderTextColor={colors.onSurface3}
            />
            <Pressable testID="verify-otp" disabled={busy || otp.length !== 4} onPress={verifyOtp} style={[styles.cta, { marginTop: spacing.md, opacity: otp.length === 4 ? 1 : 0.6 }]}>
              <Text style={styles.ctaText}>Verify & start job</Text>
            </Pressable>
          </View>
        )}

        {req.otp_verified && req.status === "in_progress" && (
          <>
            <View style={styles.row}>
              <PhotoSlot label="BEFORE" b64={req.before_photo} onPick={() => uploadPhoto("before")} testID="upload-before" />
              <PhotoSlot label="AFTER" b64={req.after_photo} onPick={() => uploadPhoto("after")} testID="upload-after" />
            </View>

            {req.materials_request?.status === "pending" && (
              <View style={styles.warnCard}><Text style={{ color: "#92400E", fontWeight: "700" }}>Waiting for customer approval on extra materials…</Text></View>
            )}
            {req.materials_request?.status === "approved" && (
              <View style={[styles.warnCard, { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" }]}>
                <Text style={{ color: "#166534", fontWeight: "700" }}>Extra approved: ₹{req.materials_request.total}</Text>
              </View>
            )}

            {!req.materials_request || req.materials_request.status !== "pending" ? (
              <Pressable testID="request-materials" onPress={() => setShowMat(true)} style={[styles.cta, { backgroundColor: colors.surface2, marginTop: spacing.md }]}>
                <Text style={[styles.ctaText, { color: colors.onSurface }]}>Need extra materials / labour</Text>
              </Pressable>
            ) : null}

            <Pressable
              testID="complete-job"
              disabled={busy || !req.before_photo || !req.after_photo}
              onPress={completeJob}
              style={[styles.cta, { marginTop: spacing.md, opacity: req.before_photo && req.after_photo ? 1 : 0.55 }]}
            >
              <Text style={styles.ctaText}>Complete job</Text>
            </Pressable>
            {(!req.before_photo || !req.after_photo) && <Text style={{ fontSize: 12, color: colors.onSurface3, textAlign: "center", marginTop: 6 }}>Upload before & after photos first</Text>}
          </>
        )}

        {req.status === "awaiting_final_payment" && (
          <View style={styles.bigCard}>
            <Ionicons name="hourglass-outline" size={36} color={colors.brandPrimary} style={{ alignSelf: "center" }} />
            <Text style={[styles.cardTitle, { textAlign: "center", marginTop: 6 }]}>Awaiting customer payment</Text>
            <Text style={[styles.cardSub, { textAlign: "center" }]}>Total ₹{req.final_amount}. Earnings credit on payment.</Text>
          </View>
        )}
        {req.status === "completed" && (
          <View style={styles.bigCard}>
            <Ionicons name="checkmark-circle" size={48} color={colors.success} style={{ alignSelf: "center" }} />
            <Text style={[styles.cardTitle, { textAlign: "center" }]}>Job complete</Text>
            {req.rating && <Text style={{ textAlign: "center", color: colors.onSurface2, marginTop: 4 }}>Rated {req.rating}★</Text>}
          </View>
        )}
      </ScrollView>

      <MaterialsModal visible={showMat} onClose={() => setShowMat(false)} onSubmitted={async () => { setShowMat(false); await load(); }} requestId={id!} />
    </SafeAreaView>
  );
}

function PhotoSlot({ label, b64, onPick, testID }: any) {
  return (
    <Pressable testID={testID} onPress={onPick} style={styles.photoSlot}>
      <Text style={styles.photoLabel}>{label}</Text>
      {b64 ? (
        <Image source={{ uri: `data:image/jpeg;base64,${b64}` }} style={styles.photo} />
      ) : (
        <View style={styles.photoEmpty}><Ionicons name="camera" size={26} color={colors.onSurface2} /><Text style={{ color: colors.onSurface2, fontSize: 12, marginTop: 4 }}>Tap to capture</Text></View>
      )}
    </Pressable>
  );
}

function MaterialsModal({ visible, onClose, onSubmitted, requestId }: any) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("1");
  const [labour, setLabour] = useState("0");
  const [items, setItems] = useState<{ name: string; price: number; qty: number }[]>([]);
  const [busy, setBusy] = useState(false);

  function addItem() {
    if (!name || !price) return;
    setItems([...items, { name, price: Number(price), qty: Number(qty) || 1 }]);
    setName(""); setPrice(""); setQty("1");
  }
  async function submit() {
    setBusy(true);
    try {
      await apiFetch("/tech/materials/request", { method: "POST", body: { request_id: requestId, materials: items, additional_labour: Number(labour) || 0 } });
      setItems([]); setLabour("0");
      onSubmitted();
    } finally { setBusy(false); }
  }
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Request extra materials</Text>
            <View style={{ flexDirection: "row", gap: 6, marginTop: spacing.md }}>
              <TextInput testID="mat-name" value={name} onChangeText={setName} placeholder="Item" placeholderTextColor={colors.onSurface3} style={[styles.input, { flex: 2 }]} />
              <TextInput testID="mat-price" value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="₹" placeholderTextColor={colors.onSurface3} style={[styles.input, { flex: 1 }]} />
              <TextInput testID="mat-qty" value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="Qty" placeholderTextColor={colors.onSurface3} style={[styles.input, { flex: 1 }]} />
              <Pressable testID="mat-add" onPress={addItem} style={styles.addBtn}><Ionicons name="add" size={20} color={colors.onBrandPrimary} /></Pressable>
            </View>
            {items.map((it, i) => (
              <View key={i} style={styles.matLine}>
                <Text style={{ color: colors.onSurface, flex: 1 }}>{it.name} x{it.qty}</Text>
                <Text style={{ color: colors.onSurface, fontWeight: "700" }}>₹{it.price * it.qty}</Text>
              </View>
            ))}
            <Text style={[styles.label, { marginTop: spacing.md }]}>Additional labour (₹)</Text>
            <TextInput testID="mat-labour" value={labour} onChangeText={setLabour} keyboardType="number-pad" style={styles.input} />
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
              <Pressable onPress={onClose} style={[styles.cta, { backgroundColor: colors.surface2, flex: 1 }]}><Text style={[styles.ctaText, { color: colors.onSurface }]}>Cancel</Text></Pressable>
              <Pressable testID="mat-send" disabled={busy || items.length === 0} onPress={submit} style={[styles.cta, { flex: 1, opacity: items.length === 0 ? 0.55 : 1 }]}>
                {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Send for approval</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 17, fontWeight: "700", color: colors.onSurface },
  summary: { backgroundColor: colors.surface2, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  summaryCat: { fontSize: 11, fontWeight: "800", color: colors.brandPrimary, letterSpacing: 1 },
  summaryDesc: { color: colors.onSurface, marginTop: 4, fontSize: 15, fontWeight: "600" },
  address: { color: colors.onSurface2, fontSize: 12, marginTop: 6 },
  customer: { color: colors.onSurface2, fontSize: 12, marginTop: 2 },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: 14, borderRadius: radius.md, alignItems: "center", justifyContent: "center", minHeight: 48 },
  ctaText: { color: colors.onBrandPrimary, fontWeight: "800" },
  bigCard: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  cardTitle: { fontSize: 17, fontWeight: "800", color: colors.onSurface },
  cardSub: { fontSize: 13, color: colors.onSurface2, marginTop: 4 },
  input: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: 12, fontSize: 15, color: colors.onSurface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", gap: spacing.md },
  photoSlot: { flex: 1, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2 },
  photoLabel: { fontSize: 10, fontWeight: "800", color: colors.onSurface2, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: colors.surface3, letterSpacing: 1 },
  photo: { width: "100%", height: 140, resizeMode: "cover" },
  photoEmpty: { height: 140, alignItems: "center", justifyContent: "center" },
  warnCard: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FCD34D" },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, padding: spacing.lg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: spacing.xxl, maxHeight: "85%" },
  handle: { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: "center", marginBottom: spacing.md },
  sheetTitle: { fontSize: 20, fontWeight: "800", color: colors.onSurface },
  label: { fontSize: 12, fontWeight: "700", color: colors.onSurface2, marginBottom: 4 },
  addBtn: { backgroundColor: colors.brandPrimary, borderRadius: radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, minWidth: 44 },
  matLine: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.divider },
});
