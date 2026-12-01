// src/core/ui.ts — petites aides d'interface partagées par tous les écrans.
import { Alert } from "react-native";
import { toAppError } from "./errors";

export type ChoiceButton<T extends string> = {
  label: string;
  value: T;
  style?: "default" | "cancel" | "destructive";
};

/** Alert à plusieurs boutons, utilisable avec await. */
export function askChoice<T extends string>(
  title: string,
  message: string,
  buttons: ChoiceButton<T>[],
): Promise<T> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      buttons.map((b) => ({
        text: b.label,
        style: b.style,
        onPress: () => resolve(b.value),
      })),
      { cancelable: false },
    );
  });
}

/** Affiche n'importe quelle erreur sous forme de message lisible. */
export function showError(error: unknown) {
  Alert.alert("Oups", toAppError(error).userMessage);
}
