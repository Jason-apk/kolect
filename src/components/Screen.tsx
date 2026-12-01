// src/components/Screen.tsx
// Cadre commun de tous les écrans : zone sûre, titre, bouton retour, défilement.
// `floating` : élément posé PAR-DESSUS le contenu (ex : bouton flottant).
import { colors, fontSize, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Props = {
  title: string;
  children: ReactNode;
  showBack?: boolean;
  floating?: ReactNode;
};

export function Screen({ title, children, showBack = true, floating }: Props) {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        {showBack ? (
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="chevron-back" size={28} color={colors.textPrimary} />
          </Pressable>
        ) : null}
        <Text style={styles.title}>{title}</Text>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, floating ? styles.contentWithFab : null]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {floating}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  title: { fontSize: fontSize.lg, fontWeight: "800", color: colors.textPrimary },
  content: { padding: spacing.md, paddingBottom: spacing.xxl },
  contentWithFab: { paddingBottom: 120 }, // laisse la place au bouton flottant
});
