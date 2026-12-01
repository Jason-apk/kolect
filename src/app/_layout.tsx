// src/app/_layout.tsx
import { DATABASE_NAME, initializeDatabase } from "@/db/database";
import { colors } from "@/theme/tokens";
import { Stack } from "expo-router";
import { SQLiteProvider } from "expo-sqlite";
import { Suspense } from "react";
import { ActivityIndicator, View } from "react-native";

// Import "pour effet de bord" : enregistre la tâche GPS d'arrière-plan
// (TaskManager.defineTask) dès le démarrage de l'app. Ne pas supprimer.
import "@/features/recording/locationTask";

function DbLoading() {
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export default function RootLayout() {
  return (
    // Suspense + useSuspense : l'app ne s'affiche qu'une fois la base migrée.
    <Suspense fallback={<DbLoading />}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={initializeDatabase} useSuspense>
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
        />
      </SQLiteProvider>
    </Suspense>
  );
}
