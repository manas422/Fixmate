import { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { colors } from "@/src/api";

export default function Index() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/auth");
    else if (user.role === "customer") router.replace("/customer/home");
    else router.replace("/technician/feed");
  }, [user, loading, router]);

  return (
    <View style={styles.center} testID="boot-screen">
      <ActivityIndicator size="large" color={colors.brandPrimary} />
    </View>
  );
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
});
