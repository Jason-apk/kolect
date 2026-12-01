// src/db/migrations.ts
// ---------------------------------------------------------------------------
// RÈGLE D'OR : on n'édite JAMAIS une migration déjà exécutée sur un téléphone.
// Pour changer le schéma plus tard → on AJOUTE un objet à la fin du tableau
// (version: 2, 3, ...). SQLite retient la version dans `PRAGMA user_version`.
// ---------------------------------------------------------------------------

export type Migration = {
  version: number;
  description: string;
  up: string; // SQL exécuté tel quel via db.execAsync
};

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: "Schéma initial : lignes, sens, arrêts, tracés",
    up: `
      -- Une ligne SOTRAL (ex: L18)
      CREATE TABLE lines (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        code        TEXT    NOT NULL UNIQUE,            -- "L18"
        name        TEXT,                               -- "Adakpamé - Campus"
        created_at  INTEGER NOT NULL                    -- epoch ms
      );

      -- Une ligne dans UN sens (ex: L18 aller). Équivalent d'un "trip/shape" GTFS.
      CREATE TABLE line_directions (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        line_id   INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
        direction TEXT    NOT NULL CHECK (direction IN ('aller', 'retour')),
        UNIQUE (line_id, direction)
      );

      -- Un arrêt PHYSIQUE (un côté de la route). Indépendant des lignes.
      CREATE TABLE stops (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        stop_code     TEXT    NOT NULL UNIQUE,          -- code exportable, ex "C0001"
        name          TEXT    NOT NULL,
        name_key      TEXT    NOT NULL,                 -- nom normalisé (détection doublons)
        lat           REAL    NOT NULL,
        lon           REAL    NOT NULL,
        accuracy_m    REAL,                             -- précision GPS retenue
        samples_count INTEGER NOT NULL DEFAULT 1,       -- nb de mesures moyennées
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
      );
      CREATE INDEX idx_stops_name_key ON stops(name_key);

      -- Relation arrêt <-> (ligne, sens).
      -- ordre = NULL tant que l'ordre n'a pas été collecté (Mode Arrêts).
      -- ordre rempli pendant un enregistrement "avec arrêts".
      CREATE TABLE line_direction_stops (
        line_direction_id INTEGER NOT NULL REFERENCES line_directions(id) ON DELETE CASCADE,
        stop_id           INTEGER NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
        ordre             INTEGER,
        passed_at         INTEGER,                      -- moment où l'arrêt a été atteint
        PRIMARY KEY (line_direction_id, stop_id)
      );
      -- Deux arrêts d'une même ligne/sens ne peuvent pas avoir le même ordre
      -- (les NULL sont ignorés par l'index partiel).
      CREATE UNIQUE INDEX uq_ld_stops_ordre
        ON line_direction_stops(line_direction_id, ordre)
        WHERE ordre IS NOT NULL;

      -- Une session d'enregistrement de tracé.
      CREATE TABLE recordings (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        line_direction_id INTEGER NOT NULL REFERENCES line_directions(id) ON DELETE CASCADE,
        status            TEXT    NOT NULL CHECK (status IN ('recording', 'completed', 'discarded')),
        is_current        INTEGER NOT NULL DEFAULT 0,   -- 1 = tracé "officiel" du sens
        with_stops        INTEGER NOT NULL DEFAULT 0,
        started_at        INTEGER NOT NULL,
        ended_at          INTEGER
      );
      -- Au plus UN tracé officiel par (ligne, sens).
      CREATE UNIQUE INDEX uq_recordings_current
        ON recordings(line_direction_id)
        WHERE is_current = 1;

      -- Les points GPS bruts d'un enregistrement.
      CREATE TABLE track_points (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
        lat          REAL    NOT NULL,
        lon          REAL    NOT NULL,
        accuracy_m   REAL,
        speed_ms     REAL,
        recorded_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_track_points_recording ON track_points(recording_id, id);
    `,
  },

  // Exemple d'une future migration (NE PAS décommenter maintenant) :
  // {
  //   version: 2,
  //   description: "Ajoute une note libre sur les arrêts",
  //   up: `ALTER TABLE stops ADD COLUMN note TEXT;`,
  // },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
