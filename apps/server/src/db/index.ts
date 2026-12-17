import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import * as schema from './schema.js';

export type DB = BetterSQLite3Database<typeof schema>;

/** Ordered, append-only migrations. Never edit a shipped entry; add a new one. */
export const migrations: string[] = [
  `
  CREATE TABLE frames (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    host TEXT NOT NULL,
    device_id TEXT,
    model TEXT,
    firmware TEXT,
    width INTEGER NOT NULL DEFAULT 1200,
    height INTEGER NOT NULL DEFAULT 1600,
    orientation TEXT NOT NULL DEFAULT 'portrait',
    rotate INTEGER NOT NULL DEFAULT 90,
    battery INTEGER,
    online INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER,
    last_info TEXT,
    mode TEXT NOT NULL DEFAULT 'push',
    upstream_token TEXT NOT NULL,
    pull_interval_min INTEGER NOT NULL DEFAULT 60,
    pending_image_id INTEGER,
    pending_opts TEXT,
    current_image_id INTEGER,
    current_render TEXT,
    next_wake INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX frames_token ON frames(upstream_token);

  CREATE TABLE images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    immich_asset_id TEXT UNIQUE,
    file_path TEXT,
    original_name TEXT,
    width INTEGER,
    height INTEGER,
    taken_at INTEGER,
    favorite INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE image_crops (
    image_id INTEGER NOT NULL,
    aspect TEXT NOT NULL,
    x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
    PRIMARY KEY (image_id, aspect)
  );

  CREATE TABLE collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    config TEXT NOT NULL DEFAULT '{}',
    last_sync INTEGER,
    sync_error TEXT,
    item_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE collection_items (
    collection_id INTEGER NOT NULL,
    image_id INTEGER NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (collection_id, image_id)
  );
  CREATE INDEX collection_items_image ON collection_items(image_id);

  CREATE TABLE assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    frame_id INTEGER NOT NULL UNIQUE,
    collection_id INTEGER NOT NULL,
    order_mode TEXT NOT NULL DEFAULT 'random',
    interval_min INTEGER NOT NULL DEFAULT 60,
    active_from TEXT,
    active_to TEXT,
    fit TEXT NOT NULL DEFAULT 'cover',
    bg TEXT NOT NULL DEFAULT '#ffffff',
    enabled INTEGER NOT NULL DEFAULT 1,
    last_change INTEGER
  );

  CREATE TABLE history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    frame_id INTEGER NOT NULL,
    image_id INTEGER NOT NULL,
    shown_at INTEGER NOT NULL,
    method TEXT NOT NULL,
    pull_id TEXT,
    success INTEGER,
    battery INTEGER
  );
  CREATE INDEX history_frame ON history(frame_id, shown_at DESC);
  CREATE INDEX history_pull ON history(pull_id);

  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE sessions (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  `,
  // v2: minute intervals → schedule presets (min 1 h; ≥ 1 day becomes "daily at 07:00").
  `
  ALTER TABLE assignments ADD COLUMN schedule TEXT NOT NULL DEFAULT '{"kind":"days","days":1,"at":"07:00"}';
  ALTER TABLE assignments ADD COLUMN next_change INTEGER;
  UPDATE assignments SET schedule = CASE
    WHEN interval_min <= 60 THEN '{"kind":"interval","hours":1}'
    WHEN interval_min <= 180 THEN '{"kind":"interval","hours":3}'
    WHEN interval_min <= 360 THEN '{"kind":"interval","hours":6}'
    WHEN interval_min < 1440 THEN '{"kind":"interval","hours":12}'
    ELSE '{"kind":"days","days":1,"at":"07:00"}' END;
  UPDATE assignments SET active_from = NULL, active_to = NULL WHERE interval_min >= 1440;
  ALTER TABLE assignments DROP COLUMN interval_min;

  ALTER TABLE frames ADD COLUMN pull_schedule TEXT NOT NULL DEFAULT '{"kind":"days","days":1,"at":"07:00"}';
  UPDATE frames SET pull_schedule = CASE
    WHEN pull_interval_min <= 60 THEN '{"kind":"interval","hours":1}'
    WHEN pull_interval_min <= 180 THEN '{"kind":"interval","hours":3}'
    WHEN pull_interval_min <= 360 THEN '{"kind":"interval","hours":6}'
    WHEN pull_interval_min < 1440 THEN '{"kind":"interval","hours":12}'
    ELSE '{"kind":"days","days":1,"at":"07:00"}' END;
  ALTER TABLE frames DROP COLUMN pull_interval_min;
  `,
  // v3: optional date caption on rotated photos (on by default for "on this day" memories).
  `
  ALTER TABLE assignments ADD COLUMN show_date INTEGER NOT NULL DEFAULT 0;
  UPDATE assignments SET show_date = 1
    WHERE collection_id IN (SELECT id FROM collections WHERE type = 'immich_memories');
  `,
  // v4: welcome picture (logo + QR to the hub) on first contact; existing canvases already have content.
  `
  ALTER TABLE frames ADD COLUMN welcome_shown INTEGER NOT NULL DEFAULT 0;
  UPDATE frames SET welcome_shown = 1;
  `,
  // v5: the single "public URL" becomes the LAN URL; a separate external URL feeds the QR code.
  `
  UPDATE settings SET key = 'localUrl' WHERE key = 'publicUrl';
  `,
  // v6: Bluetooth wake. The address comes from deviceInfo.bt_mac; auto-wake is opt-in (battery).
  `
  ALTER TABLE frames ADD COLUMN ble_mac TEXT;
  ALTER TABLE frames ADD COLUMN ble_auto_wake INTEGER NOT NULL DEFAULT 0;
  `,
  // v7: battery level over time, recorded only while Settings → statistics is on.
  `
  CREATE TABLE battery_samples (
    frame_id INTEGER NOT NULL,
    at INTEGER NOT NULL,
    level INTEGER NOT NULL
  );
  CREATE INDEX battery_samples_frame ON battery_samples(frame_id, at DESC);
  `,
  // v8: other brands and DIY frames. Everything already added is a BLOOMIN8.
  `
  ALTER TABLE frames ADD COLUMN kind TEXT NOT NULL DEFAULT 'bloomin8';
  ALTER TABLE frames ADD COLUMN config TEXT NOT NULL DEFAULT '{}';
  `,
  // v9: physical size (null = inferred) and how the frame looks in the mockups.
  `
  ALTER TABLE frames ADD COLUMN diagonal REAL;
  ALTER TABLE frames ADD COLUMN appearance TEXT NOT NULL DEFAULT '{}';
  `,
  // v10: user accounts with roles. The single admin password becomes the user "admin";
  // open sessions are kept and belong to it.
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'member',
    created_at INTEGER NOT NULL,
    last_login_at INTEGER
  );
  INSERT INTO users (username, password_hash, role, created_at)
    SELECT 'admin', value, 'admin', CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM settings WHERE key = 'auth.hash';
  DELETE FROM settings WHERE key = 'auth.hash';
  ALTER TABLE sessions ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
  UPDATE sessions SET user_id = (SELECT id FROM users ORDER BY id LIMIT 1);
  DELETE FROM sessions WHERE user_id IS NULL;
  CREATE TABLE invites (
    token_hash TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  `,
  // v11: passkeys (WebAuthn), each tied to the hostname it was registered on.
  `
  CREATE TABLE passkeys (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    rp_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
  );
  CREATE INDEX passkeys_user ON passkeys(user_id);
  `,
  // v12: optional location caption (city / country) next to the date. NULL = not looked up yet, '' = Immich has none.
  `
  ALTER TABLE images ADD COLUMN city TEXT;
  ALTER TABLE images ADD COLUMN country TEXT;
  ALTER TABLE assignments ADD COLUMN show_location TEXT NOT NULL DEFAULT 'off';
  ALTER TABLE assignments ADD COLUMN hide_home_country INTEGER NOT NULL DEFAULT 0;
  `,
  // v13: several schedules per Canvas. Rebuild `assignments` without its UNIQUE(frame_id);
  // every existing schedule keeps its row (and id).
  `
  CREATE TABLE assignments_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    frame_id INTEGER NOT NULL,
    collection_id INTEGER NOT NULL,
    order_mode TEXT NOT NULL DEFAULT 'random',
    schedule TEXT NOT NULL DEFAULT '{"kind":"days","days":1,"at":"07:00"}',
    next_change INTEGER,
    active_from TEXT,
    active_to TEXT,
    fit TEXT NOT NULL DEFAULT 'cover',
    bg TEXT NOT NULL DEFAULT '#ffffff',
    show_date INTEGER NOT NULL DEFAULT 0,
    show_location TEXT NOT NULL DEFAULT 'off',
    hide_home_country INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_change INTEGER
  );
  INSERT INTO assignments_new (id, frame_id, collection_id, order_mode, schedule, next_change, active_from, active_to, fit, bg, show_date, show_location, hide_home_country, enabled, last_change)
    SELECT id, frame_id, collection_id, order_mode, schedule, next_change, active_from, active_to, fit, bg, show_date, show_location, hide_home_country, enabled, last_change FROM assignments;
  DROP TABLE assignments;
  ALTER TABLE assignments_new RENAME TO assignments;
  CREATE INDEX assignments_frame ON assignments(frame_id);
  `,
  // v14: a schedule can be limited to pictures that suit the way the Canvas hangs.
  `
  ALTER TABLE assignments ADD COLUMN match_orientation INTEGER NOT NULL DEFAULT 0;
  `,
  // v15: the weather in the photo label (JSON: highLow, rain, hours). NULL = no weather.
  `
  ALTER TABLE assignments ADD COLUMN show_weather TEXT;
  `,
  // v16: failures of outside services (Immich, Canvas, SwitchBot, AI, weather) for Logs. Repeats
  // of the same failure share a row with a count. `error` is lib/errors.ts storeError()'s text.
  `
  CREATE TABLE service_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service TEXT NOT NULL,
    action TEXT NOT NULL,
    context TEXT,
    frame_id INTEGER,
    collection_id INTEGER,
    error TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    first_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL
  );
  CREATE INDEX service_errors_last ON service_errors(last_at DESC);
  CREATE INDEX service_errors_fingerprint ON service_errors(fingerprint, last_at DESC);
  `,
  // v17: what a source says about a picture (NASA, Wikimedia, ...), drawn as a plate with a title
  // and text when the schedule asks for it (assignments.show_text).
  `
  ALTER TABLE images ADD COLUMN title TEXT;
  ALTER TABLE images ADD COLUMN description TEXT;
  ALTER TABLE images ADD COLUMN credit TEXT;
  ALTER TABLE assignments ADD COLUMN show_text INTEGER NOT NULL DEFAULT 0;
  `,
  // v18: Test Canvases (BLOOMIN8 simulators inside the hub, listed in the 'simulators' setting)
  // become Virtual frames, shown by a browser. They keep their name, size, schedules and history.
  `
  UPDATE frames SET
    kind = 'virtual', mode = 'pull', host = 'virtual', online = 0,
    device_id = NULL, model = NULL, firmware = NULL, battery = NULL, last_info = NULL,
    ble_mac = NULL, ble_auto_wake = 0, welcome_shown = 0,
    config = json_set(coalesce(config, '{}'), '$.sizeMode', 'auto')
  WHERE id IN (
    SELECT json_extract(j.value, '$.frameId')
    FROM settings s, json_each(CASE WHEN json_valid(s.value) THEN s.value ELSE '[]' END) j
    WHERE s.key = 'simulators'
  );
  DELETE FROM settings WHERE key = 'simulators';
  `,
  // v19: uploads with no date of their own were dated the moment they were added (#82). Clear those
  // dates: a date label then shows nothing. AI pictures and weather reports keep theirs (when made).
  `
  UPDATE images SET taken_at = NULL
  WHERE source = 'local' AND taken_at IS NOT NULL AND abs(taken_at - created_at) < 1000
    AND coalesce(original_name, '') NOT GLOB 'ai-*' AND coalesce(original_name, '') NOT GLOB 'weather-*';
  `,
  // v20: Canvases can be put in any order (Mis Canvas › Ordenar). They start in the order they were added.
  `
  ALTER TABLE frames ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
  UPDATE frames SET position = id;
  `,
  // v21: a paused schedule can resume by itself at a set time (#91); NULL = paused until resumed by
  // hand (or running). paused_with_canvas: paused by pausing its Canvas, so resuming the Canvas brings
  // it back (and not one kept aside by hand).
  `
  ALTER TABLE assignments ADD COLUMN paused_until INTEGER;
  ALTER TABLE assignments ADD COLUMN paused_with_canvas INTEGER NOT NULL DEFAULT 0;
  `,
  // v22: low-battery alerts (#92). battery_low_since: when the battery first dropped under the
  // threshold (NULL = not low, or already recovered), so one alert goes out per low spell.
  // push_subscriptions: browser Web Push endpoints, one row per browser, removed with their user
  // (user_id is NULL with AUTH_DISABLED, where the implicit admin has no users row).
  `
  ALTER TABLE frames ADD COLUMN battery_low_since INTEGER;
  CREATE TABLE push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  `,
  // v23: a schedule can have a name of its own (renamed from its page); NULL = its collection's name.
  `
  ALTER TABLE assignments ADD COLUMN name TEXT;
  `,
];

function migrate(sqlite: Database.Database) {
  const current = sqlite.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < migrations.length; v++) {
    sqlite.transaction(() => {
      sqlite.exec(migrations[v]);
      sqlite.pragma(`user_version = ${v + 1}`);
    })();
  }
}

export function openDb(file: string): DB {
  const sqlite = new Database(file);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  migrate(sqlite);
  return drizzle(sqlite, { schema });
}

export function getSetting(db: DB, key: string): string | undefined {
  return db.select().from(schema.settings).where(eq(schema.settings.key, key)).get()?.value;
}

export function setSetting(db: DB, key: string, value: string) {
  db.insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value } })
    .run();
}

export { schema };
