import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, ImageBackground } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import { useAuth } from "@/src/auth";
import { apiFetch, colors, spacing, radius } from "@/src/api";

type Category = { id: string; name: string; icon: string; color: string };
type Req = { id: string; category: string; status: string; description: string; expected_budget: number };

const HERO = "https://images.unsplash.com/photo-1632829882891-5047ccc421bc?crop=entropy&cs=srgb&fm=jpg&w=800&q=70";

export default function CustomerHome() {
  const router = useRouter();
  const { user } = useAuth();
  const [cats, setCats] = useState<Category[]>([]);
  const [active, setActive] = useState<Req | null>(null);
  const [refresh, setRefresh] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, mine] = await Promise.all([
        apiFetch<Category[]>("/categories", { auth: false }),
        apiFetch<Req[]>("/requests/mine"),
      ]);
      setCats(c);
      const a = mine.find((r) => !["completed", "cancelled"].includes(r.status)) || null;
      setActive(a);
    } catch {}
  }, []);

  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={refresh} onRefresh={async () => { setRefresh(true); await load(); setRefresh(false); }} />}
      >
        <ImageBackground source={{ uri: HERO }} style={styles.hero} imageStyle={{ borderBottomLeftRadius: 24, borderBottomRightRadius: 24 }}>
          <LinearGradient colors={["rgba(0,0,0,0.05)", "rgba(0,0,0,0.75)"]} style={styles.heroGrad}>
            <Text style={styles.helloSmall}>Hello,</Text>
            <Text style={styles.helloName} testID="customer-hello">{user?.name?.split(" ")[0] || "there"}</Text>
            <Text style={styles.heroTag}>What needs fixing today?</Text>
          </LinearGradient>
        </ImageBackground>

        {active && (
          <Pressable testID="active-job-card" onPress={() => router.push(`/customer/${active.id}`)} style={styles.activeCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.activeLabel}>ACTIVE JOB</Text>
              <Text style={styles.activeTitle} numberOfLines={1}>{active.description}</Text>
              <Text style={styles.activeStatus}>{prettyStatus(active.status)}</Text>
            </View>
            <Ionicons name="chevron-forward" color={colors.brandPrimary} size={22} />
          </Pressable>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Services</Text>
          <View style={styles.grid}>
            {cats.map((c) => (
              <Pressable
                key={c.id}
                testID={`cat-${c.id}`}
                style={styles.catTile}
                onPress={() => router.push({ pathname: "/customer/new-request", params: { category: c.id } })}
              >
                <View style={[styles.catIcon, { backgroundColor: colors.brandTertiary }]}>
                  <Ionicons name={c.icon as any} size={26} color={colors.brandPrimary} />
                </View>
                <Text style={styles.catName} numberOfLines={1}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Pressable testID="new-request-fab" style={styles.fab} onPress={() => router.push("/customer/new-request")}>
          <Ionicons name="add" size={22} color={colors.onBrandPrimary} />
          <Text style={styles.fabText}>New request</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

export function prettyStatus(s: string) {
  return ({
    pending_quotes: "Receiving quotes",
    awaiting_visit_payment: "Pay visit fee to dispatch",
    tech_dispatched: "Technician en route",
    in_progress: "Work in progress",
    awaiting_final_payment: "Awaiting final payment",
    completed: "Completed",
  } as any)[s] || s;
}

const styles = StyleSheet.create({
  hero: { height: 200 },
  heroGrad: { flex: 1, padding: spacing.lg, justifyContent: "flex-end", borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  helloSmall: { color: "rgba(255,255,255,0.85)", fontSize: 14 },
  helloName: { color: "#FFF", fontSize: 28, fontWeight: "800" },
  heroTag: { color: "rgba(255,255,255,0.9)", marginTop: 4 },
  activeCard: { marginTop: -24, marginHorizontal: spacing.lg, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, flexDirection: "row", alignItems: "center", shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4, borderWidth: 1, borderColor: colors.divider },
  activeLabel: { fontSize: 10, fontWeight: "800", color: colors.brandPrimary, letterSpacing: 0.8 },
  activeTitle: { fontSize: 15, fontWeight: "700", color: colors.onSurface, marginTop: 2 },
  activeStatus: { fontSize: 12, color: colors.onSurface2, marginTop: 2 },
  section: { padding: spacing.lg },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: colors.onSurface, marginBottom: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  catTile: { width: "30%", alignItems: "center", padding: spacing.sm, gap: spacing.xs },
  catIcon: { width: 60, height: 60, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  catName: { fontSize: 12, color: colors.onSurface, fontWeight: "600", textAlign: "center" },
  fab: { position: "absolute", bottom: spacing.lg, right: spacing.lg, backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.lg, paddingVertical: 14, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, elevation: 6 },
  fabText: { color: colors.onBrandPrimary, fontWeight: "700" },
});
