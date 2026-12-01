// src/components/Dropdown.tsx
// Listes déroulantes SANS module natif : un champ qui ouvre une feuille de choix.
//  - Dropdown      : un seul choix
//  - MultiDropdown : plusieurs choix (affichés ensuite sous forme de pastilles)
import { colors, fontSize, radius, spacing } from "@/theme/tokens";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "./Button";
import { Chip } from "./Chip";

type Value = string | number;

export type DropdownOption<T extends Value> = {
  value: T;
  label: string;
  shortLabel?: string; // texte des pastilles (multi)
  subtitle?: string;
};

export type DropdownEmpty = {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
};

// --- Champ qui ouvre la liste -----------------------------------------------
function Trigger({ text, placeholder, onPress }: { text: string | null; placeholder: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.trigger}>
      <Text style={[styles.triggerText, !text && styles.placeholder]} numberOfLines={1}>
        {text ?? placeholder}
      </Text>
      <Ionicons name="chevron-down" size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

// --- Feuille de choix (commune aux deux versions) -----------------------------
type SheetProps<T extends Value> = {
  visible: boolean;
  title: string;
  options: DropdownOption<T>[];
  isSelected: (value: T) => boolean;
  onPick: (value: T) => void;
  onClose: () => void;
  multiple: boolean;
  empty?: DropdownEmpty;
};

function OptionSheet<T extends Value>({
  visible,
  title,
  options,
  isSelected,
  onPick,
  onClose,
  multiple,
  empty,
}: SheetProps<T>) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* Ce Pressable vide empêche un tap DANS la feuille de la fermer */}
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>{title}</Text>

          {options.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>{empty?.text ?? "Aucun choix disponible."}</Text>
              {empty?.actionLabel && empty.onAction ? (
                <Button
                  label={empty.actionLabel}
                  onPress={() => {
                    onClose();
                    empty.onAction?.();
                  }}
                />
              ) : null}
            </View>
          ) : (
            <ScrollView style={styles.list}>
              {options.map((o) => {
                const selected = isSelected(o.value);
                const icon = multiple
                  ? selected ? "checkbox" : "square-outline"
                  : selected ? "radio-button-on" : "radio-button-off";
                return (
                  <Pressable key={String(o.value)} onPress={() => onPick(o.value)} style={styles.row}>
                    <Ionicons name={icon} size={22} color={selected ? colors.primary : colors.textMuted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowLabel}>{o.label}</Text>
                      {o.subtitle ? <Text style={styles.rowSub}>{o.subtitle}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {multiple ? <Button label="Terminé" onPress={onClose} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// --- Un seul choix -------------------------------------------------------------
type DropdownProps<T extends Value> = {
  label?: string;
  placeholder: string;
  options: DropdownOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  empty?: DropdownEmpty;
};

export function Dropdown<T extends Value>({ label, placeholder, options, value, onChange, empty }: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Trigger text={selected?.label ?? null} placeholder={placeholder} onPress={() => setOpen(true)} />
      <OptionSheet
        visible={open}
        title={label ?? placeholder}
        options={options}
        multiple={false}
        isSelected={(v) => v === value}
        onPick={(v) => {
          onChange(v);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
        empty={empty}
      />
    </View>
  );
}

// --- Plusieurs choix --------------------------------------------------------------
type MultiProps<T extends Value> = {
  label?: string;
  placeholder: string;
  options: DropdownOption<T>[];
  value: T[];
  onChange: (value: T[]) => void;
  empty?: DropdownEmpty;
};

export function MultiDropdown<T extends Value>({ label, placeholder, options, value, onChange, empty }: MultiProps<T>) {
  const [open, setOpen] = useState(false);
  const toggle = (v: T) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const selectedOptions = options.filter((o) => value.includes(o.value));
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Trigger
        text={value.length > 0 ? `${value.length} sélectionné(s)` : null}
        placeholder={placeholder}
        onPress={() => setOpen(true)}
      />
      {selectedOptions.length > 0 ? (
        <View style={styles.chips}>
          {selectedOptions.map((o) => (
            <Chip key={String(o.value)} label={o.shortLabel ?? o.label} selected onRemove={() => toggle(o.value)} />
          ))}
        </View>
      ) : null}
      <OptionSheet
        visible={open}
        title={label ?? placeholder}
        options={options}
        multiple
        isSelected={(v) => value.includes(v)}
        onPick={toggle}
        onClose={() => setOpen(false)}
        empty={empty}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  label: { fontSize: fontSize.base, color: colors.textSecondary, fontWeight: "600" },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.background,
  },
  triggerText: { flex: 1, fontSize: fontSize.md, color: colors.textPrimary },
  placeholder: { color: colors.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  backdrop: { flex: 1, justifyContent: "center", padding: spacing.lg, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    backgroundColor: colors.backgroundCard,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: "80%",
  },
  title: { fontSize: fontSize.lg, fontWeight: "800", color: colors.textPrimary },
  list: { flexGrow: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  rowLabel: { fontSize: fontSize.md, color: colors.textPrimary, fontWeight: "600" },
  rowSub: { fontSize: fontSize.sm, color: colors.textSecondary },
  emptyBox: { gap: spacing.md, paddingVertical: spacing.sm },
  emptyText: { fontSize: fontSize.base, color: colors.textSecondary },
});
