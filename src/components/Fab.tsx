// src/components/Fab.tsx — bouton flottant (en bas à gauche) qui déploie un menu d'actions.
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export type FabAction = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
};

export function Fab({ actions }: { actions: FabAction[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {open ? (
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
      ) : null}
      <View style={styles.container} pointerEvents="box-none">
        {open
          ? actions.map((a) => (
              <Pressable
                key={a.label}
                style={styles.action}
                onPress={() => {
                  setOpen(false);
                  a.onPress();
                }}
              >
                <View style={styles.actionIcon}>
                  <Ionicons name={a.icon} size={22} color={colors.primary} />
                </View>
                <Text style={styles.actionLabel}>{a.label}</Text>
              </Pressable>
            ))
          : null}
        <Pressable style={styles.fab} onPress={() => setOpen(!open)}>
          <Ionicons
            name={open ? "close" : "add"}
            size={32}
            color={colors.primaryText}
          />
        </Pressable>
      </View>
    </>
  );
}

const SIZE = 60;

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet, backgroundColor: "rgba(0,0,0,0.25)" },
  container: {
    position: "absolute",
    right: spacing.md,
    bottom: spacing.xxl,
    gap: spacing.sm,
    alignItems: "flex-start",
  },
  fab: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.backgroundCard,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    elevation: 4,
  },
  actionIcon: { width: 28, alignItems: "center" },
  actionLabel: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: colors.textPrimary,
  },
});
