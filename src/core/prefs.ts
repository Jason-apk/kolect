// src/core/prefs.ts — petites préférences mémorisées (ex : dernier sens utilisé).
// Utilise le stockage clé/valeur fourni par expo-sqlite : aucun module en plus.
import Storage from "expo-sqlite/kv-store";

export async function getPref(key: string): Promise<string | null> {
  try {
    return await Storage.getItem(key);
  } catch (e) {
    console.error("[prefs] lecture", e);
    return null; // une préférence perdue n'est jamais bloquante
  }
}

export async function setPref(key: string, value: string): Promise<void> {
  try {
    await Storage.setItem(key, value);
  } catch (e) {
    console.error("[prefs] écriture", e);
  }
}
