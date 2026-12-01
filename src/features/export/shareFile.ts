// src/features/export/shareFile.ts
// Écrit le fichier dans le cache puis ouvre la feuille de partage Android
// (WhatsApp, Drive, Gmail, "Enregistrer dans Fichiers"...), ou copie le texte.
import { AppError } from "@/core/errors";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

export type ExportFile = { filename: string; content: string; mimeType: string };

export async function shareExport(file: ExportFile): Promise<void> {
  try {
    const target = new File(Paths.cache, file.filename);
    if (target.exists) target.delete(); // create() échoue si le fichier existe déjà
    target.create();
    target.write(file.content);

    if (!(await Sharing.isAvailableAsync())) {
      throw new AppError("EXPORT_FAILED", "Le partage de fichiers n'est pas disponible ici.");
    }
    await Sharing.shareAsync(target.uri, {
      mimeType: file.mimeType,
      dialogTitle: file.filename,
    });
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
    console.error("[export share]", cause);
    throw new AppError("EXPORT_FAILED", "Impossible de créer ou de partager le fichier.", cause);
  }
}

export async function copyExport(file: ExportFile): Promise<void> {
  try {
    await Clipboard.setStringAsync(file.content);
  } catch (cause) {
    throw new AppError("EXPORT_FAILED", "Impossible de copier dans le presse-papiers.", cause);
  }
}
