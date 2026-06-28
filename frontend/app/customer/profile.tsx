import { View, Text, StyleSheet, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { colors, spacing, radius } from "@/src/api";

export default function Profile() {
  const { user, logout } = useAuth();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={["top"]}>
      <View style={styles.header}><Text style={styles.title}>Profile</Text></View>
      <View style={{ padding: spacing.lg }}>
        <View style={styles.card}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{user?.name?.[0]?.toUpperCase() || "U"}</Text></View>
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.email}>{user?.email}</Text>
          {user?.role === "technician" && (
            <View style={styles.metaRow}>
              <Meta icon="star" label={`${user.rating?.toFixed(1)} (${user.ratings_count})`} />
              <Meta icon="wallet" label={`₹${(user.earnings ?? 0).toFixed(0)}`} />
              <Meta icon="hammer" label={user.category || "—"} />
            </View>
          )}
        </View>

        <Pressable testID="logout" onPress={async () => { await logout(); router.replace("/auth"); }} style={styles.logout}>
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={{ color: colors.error, fontWeight: "700", marginLeft: 8 }}>Log out</Text>
        </Pressable>

        <View style={{ marginTop: spacing.xl }}>
          <Text style={{ color: colors.onSurface3, fontSize: 12, textAlign: "center" }}>
            FixMate · v1 MVP · 3-day workmanship warranty on every job
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
function Meta({ icon, label }: any) {
  return (
    <View style={styles.meta}>
      <Ionicons name={icon} size={14} color={colors.brandPrimary} />
      <Text style={{ color: colors.brandPrimary, fontWeight: "700", fontSize: 12 }}>{label}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { fontSize: 22, fontWeight: "800", color: colors.onSurface },
  card: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: spacing.lg, alignItems: "center" },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.onBrandPrimary, fontSize: 28, fontWeight: "800" },
  name: { fontSize: 20, fontWeight: "800", color: colors.onSurface, marginTop: spacing.md },
  email: { color: colors.onSurface2, marginTop: 4 },
  metaRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md, flexWrap: "wrap", justifyContent: "center" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.brandTertiary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  logout: { flexDirection: "row", alignItems: "center", justifyContent: "center", padding: spacing.md, marginTop: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 48 },
});
