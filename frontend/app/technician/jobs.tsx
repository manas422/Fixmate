import { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, colors, spacing, radius } from "@/src/api";

export default function TechJobs() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [refresh, setRefresh] = useState(false);
  const load = useCallback(async () => {
    try { setItems(await apiFetch<any[]>("/requests/mine")); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}><Text style={styles.title}>My jobs</Text></View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 80 }}
        refreshControl={<RefreshControl refreshing={refresh} onRefresh={async () => { setRefresh(true); await load(); setRefresh(false); }} />}
        ListEmptyComponent={<View style={styles.empty}><Ionicons name="briefcase-outline" size={48} color={colors.onSurface3} /><Text style={{ color: colors.onSurface2, marginTop: 8 }}>No assigned jobs yet</Text></View>}
        renderItem={({ item }) => (
          <Pressable testID={`my-job-${item.id}`} onPress={() => router.push(`/technician/${item.id}`)} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cat}>{item.category.toUpperCase()}</Text>
              <Text style={styles.desc} numberOfLines={1}>{item.description}</Text>
              <Text style={styles.status}>{item.status} · ₹{item.selected_quote?.price || item.expected_budget}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.onSurface3} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 22, fontWeight: "800", color: colors.onSurface },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm, flexDirection: "row", alignItems: "center" },
  cat: { fontSize: 10, fontWeight: "800", color: colors.brandPrimary, letterSpacing: 1 },
  desc: { fontSize: 15, fontWeight: "700", color: colors.onSurface, marginTop: 2 },
  status: { fontSize: 12, color: colors.onSurface2, marginTop: 2 },
  empty: { alignItems: "center", padding: spacing.xxl },
});
