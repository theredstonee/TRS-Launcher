import type { DatabaseSync } from 'node:sqlite'
import { BUILTIN_ROLES } from '../../shared/team'

/**
 * Schema-Migrationen. Nur anhängen, nie bestehende ändern – jede läuft genau
 * einmal in einer Transaktion (Tabelle `schema_migrations`).
 * Zeitstempel sind Millisekunden seit 1970 (UTC).
 * `sql` = festes Skript; `run` = Code für Schritte, die vom Bestand abhängen (idempotent schreiben).
 */
export interface Migration {
  version: number
  sql?: string
  run?: (db: DatabaseSync) => void
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE users (
  uuid TEXT PRIMARY KEY CHECK (length(uuid) = 32),
  name TEXT NOT NULL,
  name_lower TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL,
  show_badge INTEGER NOT NULL DEFAULT 1,
  show_cape INTEGER NOT NULL DEFAULT 1,
  presence_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (presence_visibility IN ('friends', 'nobody')),
  share_server INTEGER NOT NULL DEFAULT 0,
  active_cape_id TEXT REFERENCES capes(id) ON DELETE SET NULL
);
CREATE INDEX users_name_lower ON users(name_lower);

-- Sperren überleben das Löschen des Kontos (berechtigtes Interesse: kein Umgehen per Neuanmeldung).
CREATE TABLE bans (
  uuid TEXT PRIMARY KEY CHECK (length(uuid) = 32),
  reason TEXT,
  banned_at INTEGER NOT NULL,
  banned_by TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX sessions_uuid ON sessions(uuid);
CREATE INDEX sessions_expires ON sessions(expires_at);

CREATE TABLE challenges (
  server_id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX challenges_expires ON challenges(expires_at);

CREATE TABLE capes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('builtin', 'upload')),
  name TEXT NOT NULL,
  owner_uuid TEXT REFERENCES users(uuid) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('approved', 'pending', 'rejected')),
  unlock TEXT NOT NULL CHECK (unlock IN ('free', 'code', 'admin', 'owner')),
  sha256 TEXT NOT NULL,
  -- Maße EINES Frames; animierte Umhänge liegen als senkrechter Streifen (frames × height) vor.
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  frames INTEGER NOT NULL DEFAULT 1 CHECK (frames >= 1 AND frames <= 64),
  frame_time_ms INTEGER CHECK (frame_time_ms IS NULL OR (frame_time_ms >= 20 AND frame_time_ms <= 10000)),
  sort INTEGER NOT NULL DEFAULT 0,
  retired INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT,
  reject_reason TEXT
);
CREATE INDEX capes_owner ON capes(owner_uuid);
CREATE INDEX capes_status ON capes(status);

CREATE TABLE user_capes (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cape_id)
);

CREATE TABLE codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  max_uses INTEGER NOT NULL CHECK (max_uses >= 1),
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  revoked_at INTEGER,
  note TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL
);

CREATE TABLE code_redemptions (
  code_id INTEGER NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  redeemed_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, uuid)
);

CREATE TABLE cape_reports (
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  reporter_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (cape_id, reporter_uuid)
);

CREATE TABLE friendships (
  a TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (a, b),
  CHECK (a < b)
);
CREATE INDEX friendships_b ON friendships(b);

CREATE TABLE friend_requests (
  from_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  to_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_uuid, to_uuid),
  CHECK (from_uuid <> to_uuid)
);
CREATE INDEX friend_requests_to ON friend_requests(to_uuid);

CREATE TABLE blocks (
  blocker TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  blocked TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker, blocked),
  CHECK (blocker <> blocked)
);
CREATE INDEX blocks_blocked ON blocks(blocked);

CREATE TABLE admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT
);
`,
  },
  {
    // Kosmetik (Hüte, Flügel, Rücken, Aura) + Emotes; Codes können jetzt auch Kosmetik freischalten.
    version: 2,
    sql: `
ALTER TABLE users ADD COLUMN show_cosmetics INTEGER NOT NULL DEFAULT 1;

CREATE TABLE cosmetics (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('builtin', 'upload')),
  slot TEXT NOT NULL CHECK (slot IN ('hat', 'wings', 'back', 'aura', 'emote')),
  -- Vorlage aus assets/cosmetics/templates.json; Emotes haben weder Vorlage noch Textur.
  template TEXT,
  name TEXT NOT NULL,
  owner_uuid TEXT REFERENCES users(uuid) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('approved', 'pending', 'rejected')),
  unlock TEXT NOT NULL CHECK (unlock IN ('free', 'code', 'admin', 'owner')),
  sha256 TEXT,
  -- Maße EINES Frames in Pixeln (Vorlagen-Texturgröße × scale); Frames liegen senkrecht übereinander.
  width INTEGER,
  height INTEGER,
  scale INTEGER CHECK (scale IS NULL OR (scale >= 1 AND scale <= 8)),
  frames INTEGER NOT NULL DEFAULT 1 CHECK (frames >= 1 AND frames <= 64),
  frame_time_ms INTEGER CHECK (frame_time_ms IS NULL OR (frame_time_ms >= 20 AND frame_time_ms <= 10000)),
  emissive INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  retired INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT,
  reject_reason TEXT,
  CHECK ((slot = 'emote') = (template IS NULL)),
  CHECK ((template IS NULL) = (sha256 IS NULL)),
  CHECK (slot <> 'emote' OR kind = 'builtin')
);
CREATE INDEX cosmetics_owner ON cosmetics(owner_uuid);
CREATE INDEX cosmetics_status ON cosmetics(status);

CREATE TABLE user_cosmetics (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cosmetic_id)
);

CREATE TABLE equipped_cosmetics (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('hat', 'wings', 'back', 'aura')),
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  PRIMARY KEY (uuid, slot)
);
CREATE INDEX equipped_cosmetics_item ON equipped_cosmetics(cosmetic_id);

CREATE TABLE cosmetic_reports (
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  reporter_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (cosmetic_id, reporter_uuid)
);

-- codes neu aufbauen: cape_id wird optional, dazu cosmetic_id (genau eins von beiden).
CREATE TABLE codes_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  cape_id TEXT REFERENCES capes(id) ON DELETE CASCADE,
  cosmetic_id TEXT REFERENCES cosmetics(id) ON DELETE CASCADE,
  max_uses INTEGER NOT NULL CHECK (max_uses >= 1),
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  revoked_at INTEGER,
  note TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  CHECK ((cape_id IS NULL) <> (cosmetic_id IS NULL))
);
INSERT INTO codes_v2 (id, code_hash, hint, cape_id, cosmetic_id, max_uses, uses, expires_at, revoked_at, note, created_at, created_by)
  SELECT id, code_hash, hint, cape_id, NULL, max_uses, uses, expires_at, revoked_at, note, created_at, created_by FROM codes;
CREATE TABLE code_redemptions_v2 (
  code_id INTEGER NOT NULL REFERENCES codes_v2(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  redeemed_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, uuid)
);
INSERT INTO code_redemptions_v2 (code_id, uuid, redeemed_at) SELECT code_id, uuid, redeemed_at FROM code_redemptions;
DROP TABLE code_redemptions;
DROP TABLE codes;
ALTER TABLE codes_v2 RENAME TO codes;
ALTER TABLE code_redemptions_v2 RENAME TO code_redemptions;
`,
  },
  {
    // Admin-Login der Website: Code auf der Website, Bestätigung im TRS Launcher, dann Cookie-Sitzung.
    version: 3,
    sql: `
CREATE TABLE web_logins (
  code_hash TEXT PRIMARY KEY,
  poll_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  approved_uuid TEXT REFERENCES users(uuid) ON DELETE CASCADE
);
CREATE INDEX web_logins_expires ON web_logins(expires_at);

CREATE TABLE web_sessions (
  token_hash TEXT PRIMARY KEY,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX web_sessions_uuid ON web_sessions(uuid);
`,
  },
  {
    // TRS-Sync: eigene Skins (PNG als BLOB), Grabsteine gelöschter Skins, Presets + Launcher-Einstellungen.
    version: 4,
    sql: `
CREATE TABLE sync_skins (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) = 12),
  name TEXT NOT NULL,
  variant TEXT NOT NULL CHECK (variant IN ('classic', 'slim')),
  png BLOB NOT NULL,
  sha256 TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, id)
);

CREATE TABLE sync_skin_tombstones (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) = 12),
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, id)
);
CREATE INDEX sync_skin_tombstones_deleted ON sync_skin_tombstones(deleted_at);

-- Ein JSON-Dokument je Konto und Art; updated_at = Änderungszeit des Clients (letzter Schreiber gewinnt).
CREATE TABLE sync_docs (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('presets', 'settings')),
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, kind)
);
`,
  },
  {
    // TRS-Client-Sync: eigene Dokumente für die Client-Einstellungen (Module, HUD, Tasten, Einführung)
    // und die Garderobe (Outfits, Favoriten). SQLite kann den CHECK nicht ändern → Tabelle neu anlegen.
    version: 5,
    sql: `
CREATE TABLE sync_docs_v5 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('presets', 'settings', 'client', 'wardrobe')),
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, kind)
);
INSERT INTO sync_docs_v5 (uuid, kind, data, updated_at) SELECT uuid, kind, data, updated_at FROM sync_docs;
DROP TABLE sync_docs;
ALTER TABLE sync_docs_v5 RENAME TO sync_docs;
`,
  },
  {
    // Eigene (freigegebene) Umhänge mit Freunden teilen: Angebot → annehmen → Umhang in der Sammlung des Freundes.
    // granted_by = wer angeboten hat (Ersteller oder ein Freund, der weiterteilt) → Baum je Umhang, Entzug
    // nimmt den ganzen Ast mit (im Code, rekursiv). Umhang weg / Konto weg → Zeilen per FK weg.
    version: 6,
    sql: `
CREATE TABLE cape_shares (
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  holder_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  granted_by TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted')),
  created_at INTEGER NOT NULL,
  accepted_at INTEGER,
  PRIMARY KEY (cape_id, holder_uuid),
  CHECK (holder_uuid <> granted_by),
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);
CREATE INDEX cape_shares_holder ON cape_shares(holder_uuid, status);
CREATE INDEX cape_shares_granted_by ON cape_shares(granted_by, cape_id);
`,
  },
  {
    // Sozial/Chat: Unterhaltungen (DM + Gruppen), Nachrichten (Inhalte AES-GCM-verschlüsselt, s. crypto.ts),
    // Bilder (Dateien in <DATA_DIR>/chat, ebenfalls verschlüsselt), Reaktionen, Lese-/Tipp-Einstellungen,
    // Meldungen mit Beweis-Schnappschuss, Sanktionen (Verwarnung/Stumm), Wortfilter, Audit-Bezug.
    version: 7,
    sql: `
ALTER TABLE users ADD COLUMN chat_read_receipts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN chat_typing INTEGER NOT NULL DEFAULT 1;
ALTER TABLE admin_log ADD COLUMN ref TEXT;
CREATE INDEX admin_log_ref ON admin_log(ref);
CREATE INDEX admin_log_at ON admin_log(at);

CREATE TABLE chat_conversations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('dm', 'group')),
  -- DM: "<uuid-a>:<uuid-b>" (sortiert) – höchstens eine DM je Paar.
  dm_key TEXT UNIQUE,
  -- Gruppenname, verschlüsselt (AAD "grp:<id>").
  name BLOB,
  owner_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  -- Letzte Aktivität (Nachricht oder Änderung) – Sortierung der Liste.
  updated_at INTEGER NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,
  CHECK ((kind = 'dm') = (dm_key IS NOT NULL)),
  CHECK ((kind = 'group') = (name IS NOT NULL))
);

CREATE TABLE chat_members (
  conversation_id TEXT NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at INTEGER NOT NULL,
  -- Neue Gruppenmitglieder sehen erst Nachrichten ab ihrem Beitritt.
  visible_from_seq INTEGER NOT NULL DEFAULT 1,
  -- Eigener Lesestand (darf beim „ungelesen markieren“ zurückgehen) …
  read_seq INTEGER NOT NULL DEFAULT 0,
  -- … und die Lesebestätigung für andere (steigt nur).
  receipt_seq INTEGER NOT NULL DEFAULT 0,
  receipt_at INTEGER,
  marked_unread INTEGER NOT NULL DEFAULT 0,
  -- NULL = nicht stummgeschaltet; 253402300799000 = unbefristet.
  muted_until INTEGER,
  PRIMARY KEY (conversation_id, uuid)
);
CREATE INDEX chat_members_uuid ON chat_members(uuid);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  sender_uuid TEXT REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'system')),
  -- JSON {text?, invite?, system?}, verschlüsselt (AAD "msg:<id>"); NULL nach dem Löschen (Grabstein).
  body BLOB,
  reply_to TEXT,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER,
  deleted_by TEXT CHECK (deleted_by IS NULL OR deleted_by IN ('sender', 'owner', 'admin')),
  -- Idempotenz: gleiche nonce vom gleichen Absender = dieselbe Nachricht.
  nonce TEXT,
  UNIQUE (conversation_id, seq)
);
CREATE INDEX chat_messages_sender ON chat_messages(sender_uuid, created_at);
CREATE UNIQUE INDEX chat_messages_nonce ON chat_messages(sender_uuid, nonce) WHERE nonce IS NOT NULL;

CREATE TABLE chat_attachments (
  id TEXT PRIMARY KEY,
  uploader_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  -- NULL = hochgeladen, aber noch keiner Nachricht zugeordnet (verfällt nach 1 h).
  message_id TEXT REFERENCES chat_messages(id) ON DELETE CASCADE,
  position INTEGER,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  thumb_mime TEXT NOT NULL CHECK (thumb_mime IN ('image/png', 'image/jpeg')),
  thumb_width INTEGER NOT NULL,
  thumb_height INTEGER NOT NULL,
  thumb_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  key_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX chat_attachments_message ON chat_attachments(message_id);
CREATE INDEX chat_attachments_uploader ON chat_attachments(uploader_uuid, created_at);

CREATE TABLE chat_reactions (
  message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, uuid, emoji)
);

CREATE TABLE chat_reports (
  id TEXT PRIMARY KEY,
  reporter_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  -- Gemeldeter Spieler (bei Gruppen: Besitzer zur Meldezeit). Ohne FK: überlebt die Kontolöschung.
  target_uuid TEXT CHECK (target_uuid IS NULL OR length(target_uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'image', 'player', 'group')),
  conversation_id TEXT,
  message_id TEXT,
  attachment_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other')),
  note BLOB,
  -- Schnappschuss zur Meldezeit (JSON, verschlüsselt, AAD "rep:<id>"); NULL nach Ablauf der Aufbewahrung.
  evidence BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('actioned', 'dismissed')),
  -- Melder mit vielen abgewiesenen Meldungen: zählt nicht für die Auto-Stummschaltung.
  low_trust INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  evidence_purged_at INTEGER,
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);
CREATE INDEX chat_reports_status ON chat_reports(status, created_at);
CREATE INDEX chat_reports_target ON chat_reports(target_uuid, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports(reporter_uuid, status);

CREATE TABLE chat_report_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES chat_reports(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text BLOB NOT NULL
);
CREATE INDEX chat_report_notes_report ON chat_report_notes(report_id);

-- Kopien der gemeldeten Bilder (Dateien in <DATA_DIR>/chat/evidence), unabhängig vom Löschen der Nachricht.
CREATE TABLE chat_evidence_files (
  report_id TEXT NOT NULL REFERENCES chat_reports(id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  key_id TEXT NOT NULL,
  PRIMARY KEY (report_id, attachment_id)
);

-- Verwarnungen und Stummschaltungen. Ohne FK: aktive Stummschaltungen überleben die Kontolöschung (wie Sperren).
CREATE TABLE chat_sanctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL CHECK (length(uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('warn', 'mute')),
  reason TEXT,
  report_id TEXT,
  auto TEXT CHECK (auto IS NULL OR auto IN ('reports', 'spam')),
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  -- NULL bei 'mute' = bis zur Prüfung / unbefristet.
  expires_at INTEGER,
  lifted_at INTEGER,
  lifted_by TEXT
);
CREATE INDEX chat_sanctions_uuid ON chat_sanctions(uuid, kind);

CREATE TABLE chat_reporter_stats (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  actioned INTEGER NOT NULL DEFAULT 0,
  dismissed INTEGER NOT NULL DEFAULT 0
);

-- Optionaler Wortfilter (Admin): normalisierte Wörter, keine Regex (kein ReDoS).
CREATE TABLE chat_word_filter (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('word', 'contains')),
  action TEXT NOT NULL CHECK (action IN ('block', 'mask')),
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL
);
`,
  },
  {
    // Welt-Hosting: Räume (Host-Welt für Freunde), Mitglieder je Raum (eingeladen/angefragt/angenommen/
    // gesperrt) und dauerhafte Sperren je Host. Räume leben nur, solange der Host Herzschläge schickt.
    version: 8,
    sql: `
CREATE TABLE hosting_rooms (
  id TEXT PRIMARY KEY,
  host_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  mc_version TEXT NOT NULL,
  loader TEXT NOT NULL,
  max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 10),
  game_mode TEXT NOT NULL CHECK (game_mode IN ('survival', 'creative', 'adventure', 'spectator')),
  pvp INTEGER NOT NULL,
  cheats INTEGER NOT NULL,
  open INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('friends', 'invited')),
  players INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  heartbeat_at INTEGER NOT NULL
);
CREATE INDEX hosting_rooms_host ON hosting_rooms(host_uuid);
CREATE INDEX hosting_rooms_heartbeat ON hosting_rooms(heartbeat_at);

CREATE TABLE hosting_members (
  room_id TEXT NOT NULL REFERENCES hosting_rooms(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('invited', 'requested', 'accepted', 'banned')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, uuid)
);
CREATE INDEX hosting_members_uuid ON hosting_members(uuid, state);

CREATE TABLE hosting_bans (
  host_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (host_uuid, uuid)
);
CREATE INDEX hosting_bans_uuid ON hosting_bans(uuid);
`,
  },
  {
    // Moderation v2: Rollen (Admin/Moderator), EINE Tabelle für alle Strafen (Verwarnung, Chat-Stumm,
    // Sozial-, Upload-, Hosting-Sperre, Konto-Bann) mit Änderungsverlauf und Einspruch, Notizen zu Spielern,
    // Namen-Verlauf, eingeschränkte Sitzungen (nur Einspruch) für gesperrte Konten.
    // Übernimmt chat_sanctions und bans verlustfrei (legacy_source/legacy_id) und entfernt die alten Tabellen.
    // Idempotent: jeder Schritt prüft den Bestand, ein zweiter Lauf ändert nichts.
    version: 9,
    run: migrateModerationV2,
  },
  {
    // Versteckte Kosmetik (z. B. die Quietscheente): taucht in keinem Katalog auf, bis sie jemand per Code
    // freigeschaltet hat. Wert kommt beim Start aus assets/cosmetics/catalog.json.
    version: 10,
    sql: `ALTER TABLE cosmetics ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    // Welt-Hosting mit Mods + Resource Pack: Liste der geteilten Mods (Name, Version, Quelle, IDs, Hashes,
    // Größe, Pflicht/optional) und Pack-Info als JSON. Nur Metadaten – Dateien gehen direkt vom Host an die Gäste.
    version: 11,
    sql: `ALTER TABLE hosting_rooms ADD COLUMN content TEXT;`,
  },
  {
    // Geteilte Screenshots (§23): öffentlich per Link, 30 Tage gültig. Dazu das Upload-Protokoll für die
    // Tagesgrenze (bleibt beim Löschen eines Links, sonst ließe sich die Grenze umgehen; nach 24 h weg).
    // Meldungen bekommen die Art `share` (+ Spalte share_id). SQLite kann den CHECK nicht ändern → die drei
    // Meldungs-Tabellen neu anlegen. Erst die Kinder kopieren und löschen, dann die Eltern: ein DROP der
    // Eltern-Tabelle würde sonst per ON DELETE CASCADE die Notizen und Beweis-Dateien mitnehmen.
    version: 12,
    sql: `
CREATE TABLE shared_images (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  owner_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  thumb_mime TEXT NOT NULL CHECK (thumb_mime IN ('image/png', 'image/jpeg')),
  thumb_width INTEGER NOT NULL,
  thumb_height INTEGER NOT NULL,
  thumb_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX shared_images_owner ON shared_images(owner_uuid, created_at);
CREATE INDEX shared_images_expires ON shared_images(expires_at);

CREATE TABLE shared_image_uploads (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  at INTEGER NOT NULL
);
CREATE INDEX shared_image_uploads_uuid ON shared_image_uploads(uuid, at);

CREATE TABLE chat_reports_v12 (
  id TEXT PRIMARY KEY,
  reporter_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  target_uuid TEXT CHECK (target_uuid IS NULL OR length(target_uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'image', 'player', 'group', 'share')),
  conversation_id TEXT,
  message_id TEXT,
  attachment_id TEXT,
  share_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other')),
  note BLOB,
  evidence BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('actioned', 'dismissed')),
  low_trust INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  evidence_purged_at INTEGER,
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);
INSERT INTO chat_reports_v12 (id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, reason, note,
  evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at)
SELECT id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, NULL, reason, note,
  evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at
FROM chat_reports;

CREATE TABLE chat_report_notes_v12 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES chat_reports_v12(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text BLOB NOT NULL
);
INSERT INTO chat_report_notes_v12 (id, report_id, at, actor, text) SELECT id, report_id, at, actor, text FROM chat_report_notes;

CREATE TABLE chat_evidence_files_v12 (
  report_id TEXT NOT NULL REFERENCES chat_reports_v12(id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  key_id TEXT NOT NULL,
  PRIMARY KEY (report_id, attachment_id)
);
INSERT INTO chat_evidence_files_v12 (report_id, attachment_id, mime, width, height, bytes, key_id)
SELECT report_id, attachment_id, mime, width, height, bytes, key_id FROM chat_evidence_files;

DROP TABLE chat_evidence_files;
DROP TABLE chat_report_notes;
DROP TABLE chat_reports;
ALTER TABLE chat_reports_v12 RENAME TO chat_reports;
ALTER TABLE chat_report_notes_v12 RENAME TO chat_report_notes;
ALTER TABLE chat_evidence_files_v12 RENAME TO chat_evidence_files;
CREATE INDEX chat_reports_status ON chat_reports(status, created_at);
CREATE INDEX chat_reports_target ON chat_reports(target_uuid, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports(reporter_uuid, status);
CREATE INDEX chat_reports_share ON chat_reports(share_id);
CREATE INDEX chat_report_notes_report ON chat_report_notes(report_id);
`,
  },
  {
    // Team v3 (§24): feste + eigene Rollen mit feingranularen Rechten (statt staff_roles admin/moderator),
    // Rang der Strafen-Ersteller, Stellenausschreibungen + Bewerbungen, Website-Login nur noch über Microsoft
    // (web_logins entfällt, alte Code-Sitzungen enden). Idempotent wie Migration 9.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 13,
    run: migrateTeamV3,
  },
  {
    // Schaltungs-Bibliothek (§25): Schaltungen (rev je Änderung, Status, Texte im JSON), Grabsteine gelöschter IDs,
    // Einreichungen von Spielern. Neues Recht `circuits.manage` für die Standardrollen Owner, Admin, Senior-Moderator
    // und Content (angepasste Rechte bleiben, es wird nur ergänzt). Meldungen bekommen die Art `circuit`
    // (+ Spalte circuit_id) – wie in Migration 12 die drei Meldungs-Tabellen neu anlegen (Kinder zuerst).
    // Idempotent. HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 14,
    run: migrateCircuits,
  },
  {
    // Team-Seite (§26): von Hand gepflegte Mitglieder (Gruppe = Rolle, Reihenfolge, Positions-Titel EN/DE/ES,
    // Discord, Links) + neues Recht `team.page` für Owner/Admin. Dazu die zuletzt gesehene Skin-Adresse je Konto,
    // damit Admin-Listen und die Team-Seite Köpfe/Skins ohne Mojang-Abfrage je Aufruf zeigen. Idempotent.
    version: 15,
    run: migrateTeamPage,
  },
  {
    // Geteilte Modpacks (§27): Packs mit Code (Laufzeit je Pack, `expires_at` NULL = unbegrenzt), an Freunde geschickte
    // Packs, Upload-Protokoll für die Tagesgrenze. Meldungen bekommen die Art `pack` (+ Spalte pack_id) – wie in
    // Migration 14 die drei Meldungs-Tabellen neu anlegen (Kinder zuerst). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 16,
    run: migrateSharedPacks,
  },
  {
    // Issues & Roadmap (§28): öffentlicher Issue-Tracker (Nummer = id), Stimmen hoch/runter, Folgen, Kommentare,
    // Bild-Uploads, Tags, interne Notizen, öffentlicher Verlauf, Tagesgrenzen. Neue Rechte `issues.manage` und
    // `issues.moderate` für die Standardrollen (angepasste Rechte bleiben, es wird nur ergänzt). Meldungen bekommen
    // die Arten `issue` und `issue_comment` (+ Spalten issue_id, issue_comment_id) – wie in Migration 16 die drei
    // Meldungs-Tabellen neu anlegen (Kinder zuerst). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen; Login/Blog = 18).
    version: 17,
    run: migrateIssues,
  },
  {
    // Anmeldung auf der Website per TRS Launcher (§29): kurzlebige Anfragen (Link-Token + Bestätigungscode, an den
    // Browser gebunden). Blog (§30): eigene News-Beiträge mit Texten je Sprache, Titelbild und hochgeladenen Bildern;
    // neue Rechte `blog.write` (Owner, Admin, Content) und `blog.publish` (Owner, Admin) – angepasste Rechte bleiben,
    // es wird nur ergänzt. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen; der Issue-Tracker nimmt 17).
    version: 18,
    run: migrateLauncherLoginBlog,
  },
  {
    // Erfolge (§31): Freischaltungen (mit Stand der Belohnung), Zähler/Flags je Konto (Launcher-Meldungen und
    // Server-Zähler für Dinge, die später verschwinden – geteilte Packs, Welten, Screenshots), Spielzeit-Summe + Serie,
    // Spalte users.achievements_visible (für Freunde sichtbar). Dazu Notizen je Welt/Server (§17.5): sync_notes +
    // Änderungszähler je Konto. Alles per ON DELETE CASCADE am Konto. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 19,
    run: (db) => {
      migrateAchievements(db)
      migrateSyncNotes(db)
    },
  },
  {
    // Kosmetik-Format v2 (§11.9): echte 3D-Modelle (model.json + Textur + Leucht-Streifen) statt Vorlage + Textur.
    // `format` = 1 (Vorlage) oder 2 (Modell). v2-Zeilen tragen in `template` den Platzhalter '@v2', weil der alte
    // CHECK (Emote ⇔ keine Vorlage ⇔ keine Textur) sich ohne Neuanlage der Tabelle nicht ändern lässt; Modell,
    // Leucht-Streifen und Karten kommen beim Start aus assets/cosmetics/v2/ (nicht aus der DB). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 20,
    run: (db) => {
      if (!hasColumn(db, 'cosmetics', 'format')) {
        db.exec('ALTER TABLE cosmetics ADD COLUMN format INTEGER NOT NULL DEFAULT 1 CHECK (format IN (1, 2))')
      }
    },
  },
  {
    // Events (§32, erstes: Halloween 2026): `events` (global an/aus) + `event_players` (Freigabe für einzelne Spieler,
    // auch bei globalem „aus“); Recht `events.manage` (Owner, Admin); Spalte `event` an cosmetics/capes (Event-Teile:
    // gratis abholbar, solange das Event für den Spieler aktiv ist, danach behalten). Die Blätter-Tabellen
    // user_cosmetics/user_capes/equipped_cosmetics werden neu angelegt, damit `source = 'event'` bzw. der Platz
    // `companion` erlaubt sind (SQLite kann CHECKs nicht ändern; sonst verweist niemand auf diese Tabellen). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 21,
    run: migrateEvents,
  },
  {
    // Modpack-Upload in Stücken (§27.7): Sitzung (24 h) + empfangene Stücke. Die Bytes liegen unter
    // `<DATA_DIR>/packs/tmp/<id>/`, nicht in der Datenbank. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 22,
    run: migratePackUploads,
  },
  {
    // Push für die Apps (§33): Geräte (UnifiedPush mit Endpunkt + Web-Push-Schlüsseln oder „poll“ für iOS), an die
    // Sitzung gebunden (Abmelden/Ablauf/Sperre → Gerät weg), Kategorien als JSON. Abruf-Liste `push_pending` für
    // poll-Geräte (Inhalt verschlüsselt wie Chat, AAD `push:<device>`). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 23,
    run: migratePush,
  },
  {
    // PC-Fernbedienung (§34): Geräte (PC/Handy, nur SHA-256 des Geheimnisses, letzter Status des PCs), Kopplungen,
    // Kopplungs-Codes (2 min) und Befehle (Idempotenz je Handy, 60 s gültig). Alles per ON DELETE CASCADE am Konto
    // bzw. Gerät. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 24,
    run: migrateRemote,
  },
  {
    // Creator-Programm (§35): Creator mit Stufe/Status, Creator-Codes (eigener Namensraum, nicht gehasht) + Einlösungen,
    // Unterstützung (ein Creator je Fan, 30-Tage-Regel), Blockaden, Fan-Symbole (Dateien unter
    // `<DATA_DIR>/creator-symbols/<sha256>.png`), Anfragen, Vorschau-Builds, Tageswerte; Fan-Umhänge = normale Zeilen in
    // `capes` mit `creator_uuid` + Besitz in `user_capes` (Quelle `creator`); Helfer-Konten (§35.9); `users.show_fan_symbols`,
    // `team_jobs.purpose`, `shared_packs.creator_listed`; Rechte `creators.review`/`creators.manage`. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 25,
    run: migrateCreators,
  },
  {
    // Halloween 2026 (§36): Profil-Abzeichen (`user_badges`), Kürbis-Funde, „Süßes oder Saures“ je Berliner Tag,
    // Spuk-Effekt-Freigaben, Chat-Sticker (`stickers` + Besitz `user_stickers`); Spalte `reward` an capes/cosmetics
    // (Belohnungs-Teile: in der DB `unlock = admin` + Belohnungs-Schlüssel, nicht abholbar, nicht per Code);
    // `user_capes`/`user_cosmetics` erlauben `source = 'reward'` (Blätter-Tabellen neu angelegt, Daten bleiben). Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 26,
    run: migrateHalloween2026,
  },
  {
    // Allgemeine Konto-Flags je Event (`user_event_flags`): ein boolescher Marker je (uuid, flag), Standard „nicht gesetzt“.
    // Erstes Flag: `miyako_intro_done` (Halloween-Schreck-Erweiterung, Part A – das einmalige Intro für MiyakoMC).
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 27,
    run: migrateEventFlags,
  },
  {
    // Empfohlene Modpacks (§37): Packs von Modrinth/CurseForge (Plattform-Daten als Kopie, eigene Texte EN/DE als JSON,
    // Abzeichen, Anheften, Reihenfolge, Zeitfenster) + Symbol/Banner als BLOB (`featured_pack_images`, ON DELETE CASCADE).
    // Recht `featured.manage` für Owner, Admin und Content-Team. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 28,
    run: migrateFeaturedPacks,
  },
  {
    // Creator-Profile (§35.11): Beschreibung + Links der öffentlichen Creator-Seite als Fassungen
    // (`creator_profiles`: wartend → freigegeben/abgelehnt). Öffentlich ist immer die jüngste freigegebene. Hängt per
    // ON DELETE CASCADE am Creator. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 29,
    run: migrateCreatorProfiles,
  },
  {
    // Pitch-Links (§38): geheime Links auf die Pitch-Präsentation. Gespeichert wird nur der SHA-256 des Tokens plus die
    // letzten 4 Zeichen zur Anzeige; Aufrufe zählen. Recht `pitch.manage` für Owner und Admin. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 30,
    run: migratePitchLinks,
  },
  {
    // Event-Look-Sperre (§32.6): Das Team schaltet für einzelne Spieler nur den LOOK eines Events ab (Theme, Szenen,
    // Effekte, Spuk) – Features (Kürbis-Suche, Süßes oder Saures, Abholen) bleiben. Hängt per ON DELETE CASCADE am
    // Event. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 31,
    run: migrateEventLookBlocks,
  },
  {
    // TRS Server Rules: Team-Recht `serverrules.bypass` (vom Server gesperrte TRS-Client-Module nach Nachfrage im Spiel
    // trotzdem nutzen; offen dokumentiert) für Owner und Admin. Nur Rechte, keine Tabellen. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 32,
    run: migrateServerRulesBypass,
  },
  {
    // Team-Recht `previews.access` (Vorschau-Builds §35.3 auch für Team-Mitglieder) für Owner und Admin. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 33,
    run: migratePreviewsAccess,
  },
  {
    // Winter 2026: Platz `pet` (Begleiter am Boden, Pinguin) und Optionen je Spieler (`equipped_cosmetics.options`, JSON
    // `{ <optionId>: bool }`, z. B. Bart der Weihnachtsmütze); `user_cosmetics.source = 'creator'` (Creator-Pinguine nach
    // Fans); `creators.pet_count` = zuletzt gemeldete Pinguin-Stufe (0 = keiner) für das Ereignis bei Änderung.
    // Blätter-Tabellen neu angelegt (SQLite kann CHECKs nicht ändern; niemand verweist auf sie), Daten bleiben. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 34,
    run: migrateWinterCosmetics,
  },
  {
    // Creator-Haustiere (§35.13): `creator_pets` (ein Haustier je Creator, ein Creator je Haustier), Wünsche
    // `creator_pet_requests` (+ Referenzbild unter <DATA_DIR>/creator-pet-images/), Monatsgrenzen je Stufe
    // `creator_pet_limits` (Vorgabe 10/50/200) und `codes.creator_uuid` (Herkunft eines Codes: Creator statt Team).
    // Bisherige automatische Pinguin-Zuteilungen (`user_cosmetics.source = 'creator'` aus Migration 34) werden dauerhaft
    // (`'admin'`): wer den Pinguin hat, behält ihn – `creator` meint ab jetzt nur noch „Besitzer-Creator“. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 35,
    run: migrateCreatorPets,
  },
  {
    // Creator-Statistik für das Team (§35.14): `achievement_playtime.last_played_day` (letzter UTC-Tag mit
    // In-Game-Herzschlag; `last_day` zählt jeden Herzschlag, also auch „nur Launcher offen“) + Index auf `last_day`,
    // `creator_daily.active_fans` / `playing_fans` (Tages-Schnappschuss: aktuelle Fans mit Präsenz bzw. Spiel an dem Tag;
    // NULL = nicht erfasst) und ein Index für die Team-Änderungen je Creator im Admin-Log. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 36,
    run: migrateCreatorStats,
  },
  {
    // Begleiter-Gefolge (§35.13): bis zu 4 zusätzliche Begleiter (Platz `pet`) je Creator, nur vom Team zugeordnet,
    // Reihenfolge `position` (0…3); `creators.show_pet_extras` = Schalter „Gefolge zeigen“ im Dashboard (Standard an).
    // Idempotent. HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 37,
    run: migratePetExtras,
  },
  {
    // Mail + Newsletter (§40): Abonnenten (Double-Opt-in, Tokens nur gehasht bzw. per HMAC abgeleitet), Kampagnen
    // (Bausteine mit Texten je Sprache als JSON), Ausgangs-Warteschlange (Status je Mail, kein Doppelversand),
    // API-Schlüssel `trsk_…` (nur Newsletter-Routen), Team-Benachrichtigungen (Adresse + Arten je Mitglied, Bündelung
    // je Art) und die Rechte `newsletter.manage` / `newsletter.send` für Owner und Admin. Idempotent.
    // HINWEIS beim Mergen: Nummer ggf. an parallele Branches anpassen (nur anhängen).
    version: 38,
    run: migrateMail,
  },
  {
    // Minispiel-Ranglisten (§42): laufende Partien (Startwert vom Server, einmal benutzbar) und Bestwerte je Spiel
    // und Konto; Recht `minigames.manage` für Owner und Admin. Idempotent.
    version: 40,
    run: migrateMinigames,
  },
  {
    // Live-Wegpunkte (§41): gerichtete Freigaben (owner → friend = „friend sieht owner“), geteilte Wegpunkt-Listen je
    // Besitzer und Welt (`world_key` = SHA-256 der normalisierten Welt, `world_json` nur für die eigene Übersicht, `rev`
    // für Optimistic Concurrency) und ihre Wegpunkte (`sort` = Reihenfolge der Liste). Sitzungen und Positionen liegen
    // nur im RAM, nie hier. Kontolöschung räumt per ON DELETE CASCADE auf. Idempotent.
    version: 41,
    sql: `
CREATE TABLE IF NOT EXISTS wpshare_grants (
  owner TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  friend TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner, friend)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS wpshare_grants_friend ON wpshare_grants(friend);

CREATE TABLE IF NOT EXISTS wpshare_worlds (
  owner TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  world_key TEXT NOT NULL,
  world_json TEXT NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner, world_key)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS wpshare_worlds_updated ON wpshare_worlds(updated_at);

CREATE TABLE IF NOT EXISTS wpshare_waypoints (
  owner TEXT NOT NULL,
  world_key TEXT NOT NULL,
  id TEXT NOT NULL,
  sort INTEGER NOT NULL,
  name TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  z INTEGER NOT NULL,
  dimension TEXT NOT NULL,
  color INTEGER,
  death INTEGER NOT NULL DEFAULT 0 CHECK (death IN (0, 1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner, world_key, id),
  FOREIGN KEY (owner, world_key) REFERENCES wpshare_worlds(owner, world_key) ON DELETE CASCADE
) WITHOUT ROWID;
`,
  },
  {
    // Versteckte Standard-Umhänge: Spalte `capes.hidden` (0/1), gesetzt beim Einspielen der Designs. Idempotent.
    version: 42,
    run: (db) => {
      if (!hasColumn(db, 'capes', 'hidden')) db.exec('ALTER TABLE capes ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0')
    },
  },
  {
    // Bewerbungs-Chat: bestätigte Bewerber-Adresse, separat gespeicherte öffentliche Nachrichten, Mail-Bestätigungen
    // und Dateianhänge. Interne Notizen bleiben in team_application_notes.
    version: 43,
    run: (db) => {
      if (!hasColumn(db, 'team_applications', 'contact_email')) db.exec('ALTER TABLE team_applications ADD COLUMN contact_email TEXT')
      db.exec(`
CREATE TABLE IF NOT EXISTS team_application_verifications (
  id TEXT PRIMARY KEY,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES team_jobs(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  payload BLOB NOT NULL,
  key_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE (uuid, job_id)
);
CREATE INDEX IF NOT EXISTS team_application_verifications_expires ON team_application_verifications(expires_at);

CREATE TABLE IF NOT EXISTS team_application_messages (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  sender_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  body BLOB NOT NULL,
  key_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS team_application_messages_application ON team_application_messages(application_id, created_at, id);

CREATE TABLE IF NOT EXISTS team_application_files (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES team_application_messages(id) ON DELETE SET NULL,
  uploader_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 31457280),
  sha256 TEXT NOT NULL,
  key_id TEXT NOT NULL,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('pending', 'scanning', 'clean', 'infected', 'failed', 'released')),
  scan_signature TEXT,
  scan_attempts INTEGER NOT NULL DEFAULT 0,
  next_scan_at INTEGER NOT NULL,
  scan_started_at INTEGER,
  created_at INTEGER NOT NULL,
  scanned_at INTEGER
);
CREATE INDEX IF NOT EXISTS team_application_files_queue ON team_application_files(scan_status, next_scan_at, created_at);
CREATE INDEX IF NOT EXISTS team_application_files_application ON team_application_files(application_id, created_at);
CREATE INDEX IF NOT EXISTS team_application_files_message ON team_application_files(message_id);
`)
    },
  },
  {
    // Bewerbungsdateien ohne Virenscanner: expliziter Status `unscanned`; alte wartende Scans bleiben als ungeprüft
    // verfügbar. Bereits als infiziert markierte oder fehlgeschlagene Dateien bleiben gesperrt.
    version: 44,
    sql: `
CREATE TABLE team_application_files_v44 (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES team_application_messages(id) ON DELETE SET NULL,
  uploader_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 31457280),
  sha256 TEXT NOT NULL,
  key_id TEXT NOT NULL,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('unscanned', 'pending', 'scanning', 'clean', 'infected', 'failed', 'released')),
  scan_signature TEXT,
  scan_attempts INTEGER NOT NULL DEFAULT 0,
  next_scan_at INTEGER NOT NULL,
  scan_started_at INTEGER,
  created_at INTEGER NOT NULL,
  scanned_at INTEGER
);
INSERT INTO team_application_files_v44
  (id, application_id, message_id, uploader_uuid, file_name, bytes, sha256, key_id, scan_status, scan_signature,
   scan_attempts, next_scan_at, scan_started_at, created_at, scanned_at)
SELECT id, application_id, message_id, uploader_uuid, file_name, bytes, sha256, key_id,
       CASE scan_status WHEN 'pending' THEN 'unscanned' WHEN 'scanning' THEN 'unscanned' ELSE scan_status END,
       scan_signature, scan_attempts, next_scan_at, NULL, created_at, scanned_at
FROM team_application_files;
DROP TABLE team_application_files;
ALTER TABLE team_application_files_v44 RENAME TO team_application_files;
CREATE INDEX team_application_files_queue ON team_application_files(scan_status, next_scan_at, created_at);
CREATE INDEX team_application_files_application ON team_application_files(application_id, created_at);
CREATE INDEX team_application_files_message ON team_application_files(message_id);
`,
  },
  {
    // CraftingHosting-Server (§43): einer je Konto. wl_key = zuletzt geschriebene Whitelist, setup = Ersteinrichtung erledigt, motd = Zeile 1, plugin = TRS Server Rules.
    version: 45,
    sql: `
CREATE TABLE IF NOT EXISTS craftinghosting_servers (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  server_id TEXT NOT NULL UNIQUE,
  access TEXT NOT NULL DEFAULT 'friends' CHECK (access IN ('friends', 'open')),
  wl_key TEXT,
  op_done INTEGER NOT NULL DEFAULT 0,
  setup INTEGER NOT NULL DEFAULT 0,
  motd TEXT,
  plugin TEXT,
  created_at INTEGER NOT NULL
);
`,
  },
  {
    // CraftingHosting: eigene Adresse <subdomain>.trs-launcher.de (SRV dns_record → dns_target, A dns_a_record auf TRS Wake),
    // transfers = accepts-transfers gesetzt.
    version: 46,
    run: (db) => {
      if (!hasColumn(db, 'craftinghosting_servers', 'subdomain')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN subdomain TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'dns_record')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN dns_record TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'dns_target')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN dns_target TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'dns_a_record')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN dns_a_record TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'transfers')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN transfers INTEGER NOT NULL DEFAULT 0')
      if (!hasColumn(db, 'craftinghosting_servers', 'mods')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN mods TEXT')
      db.exec('CREATE UNIQUE INDEX IF NOT EXISTS craftinghosting_subdomain ON craftinghosting_servers(subdomain)')
    },
  },
  {
    // CraftingHosting: mods nachtragen (stand nur in 46, das live schon gelaufen war), Sperre je Server, Team-Einstellungen
    // (Ankündigung, Wartung, Funktions-Schalter) als Schlüssel/Wert.
    version: 47,
    run: (db) => {
      if (!hasColumn(db, 'craftinghosting_servers', 'mods')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN mods TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'blocked_reason')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN blocked_reason TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'blocked_at')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN blocked_at INTEGER')
      if (!hasColumn(db, 'craftinghosting_servers', 'blocked_by')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN blocked_by TEXT')
      db.exec(`
CREATE TABLE IF NOT EXISTS craftinghosting_admin (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
`)
    },
  },
  {
    // CraftingHosting: EULA schon im Anlege-Assistenten bestätigt.
    version: 48,
    run: (db) => {
      if (!hasColumn(db, 'craftinghosting_servers', 'eula_at')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN eula_at INTEGER')
    },
  },
  {
    // CraftingHosting: Laufzeit-Kontingent (24 h + Pause, 3 Tage Reset, Woche Mo–So).
    version: 49,
    run: (db) => {
      if (!hasColumn(db, 'craftinghosting_servers', 'run_used_s')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN run_used_s INTEGER NOT NULL DEFAULT 0')
      if (!hasColumn(db, 'craftinghosting_servers', 'run_acct_at')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN run_acct_at INTEGER')
      if (!hasColumn(db, 'craftinghosting_servers', 'last_on_at')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN last_on_at INTEGER')
      if (!hasColumn(db, 'craftinghosting_servers', 'cooldown_until')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN cooldown_until INTEGER')
      if (!hasColumn(db, 'craftinghosting_servers', 'week_key')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN week_key TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'week_used_s')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN week_used_s INTEGER NOT NULL DEFAULT 0')
      if (!hasColumn(db, 'craftinghosting_servers', 'warned')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN warned INTEGER NOT NULL DEFAULT 0')
      if (!hasColumn(db, 'craftinghosting_servers', 'rule_stop')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN rule_stop TEXT')
    },
  },
  {
    // CraftingHosting: automatische Ersteinrichtung nach dem Anlegen.
    version: 50,
    run: (db) => {
      if (!hasColumn(db, 'craftinghosting_servers', 'auto_setup')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN auto_setup TEXT')
      if (!hasColumn(db, 'craftinghosting_servers', 'auto_at')) db.exec('ALTER TABLE craftinghosting_servers ADD COLUMN auto_at INTEGER')
    },
  },
  {
    // Partnerprogramm (§44): Partner, Mitglieder, Codes (fest + einmal), Pakete, Unterstützung, Gegenstände, Anträge,
    // Partner-Server (+ Status, Beitritte), Werbe-Links, Webhooks (+ Zustellungen), API-Schlüssel, Tageswerte.
    // `capes.partner_id`, Quelle `partner` in user_capes/user_cosmetics, Recht `partners.manage`. Idempotent.
    version: 51,
    run: migratePartners,
  },
  {
    // Partnerprogramm Runde 2: Schalter „Partner-Server erlaubt“ (Standard aus, auch für bestehende Partner) und
    // tägliche Unterstützer-Aktivität in partner_daily (Verlauf wie creator_daily). Idempotent.
    version: 52,
    run: migratePartners2,
  },
  {
    // Partnerprogramm Runde 3: mehrere feste Codes je Partner. `partner_codes.main` markiert den Haupt-Code (der
    // bisherige feste Code wird es), deaktivierte feste Codes nutzen `blocked`. Idempotent.
    version: 53,
    run: migratePartners3,
  },
  {
    // Weihnachten 2026 (§45): Event christmas (aus), Türchen, Geschenke-Suche, Wichteln, 8 Sticker. Idempotent.
    version: 54,
    run: migrateChristmas2026,
  },
]

/** Migration 54 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateChristmas2026(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS advent_doors (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  door INTEGER NOT NULL CHECK (door BETWEEN 1 AND 24),
  opened_at INTEGER NOT NULL,
  pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1)),
  PRIMARY KEY (uuid, door)
);
CREATE TABLE IF NOT EXISTS christmas_gifts (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  gift TEXT NOT NULL CHECK (length(gift) BETWEEN 1 AND 32),
  found_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, gift)
);
CREATE TABLE IF NOT EXISTS christmas_presents (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 40),
  from_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  to_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('sticker', 'emote', 'cape')),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 48),
  paper INTEGER NOT NULL DEFAULT 0 CHECK (paper BETWEEN 0 AND 2),
  created_at INTEGER NOT NULL,
  opened_at INTEGER
);
CREATE INDEX IF NOT EXISTS christmas_presents_to ON christmas_presents(to_uuid, opened_at);
CREATE INDEX IF NOT EXISTS christmas_presents_from ON christmas_presents(from_uuid);
INSERT OR IGNORE INTO stickers (id, reward, sort) VALUES
  ('xmas_snowball', 'christmas2026', 10),
  ('xmas_cinnamon_star', 'christmas2026', 11),
  ('xmas_icicle', 'christmas2026', 12),
  ('xmas_candlelight', 'christmas2026', 13),
  ('xmas_punch', 'christmas2026', 14),
  ('xmas_reindeer', 'christmas2026', 15),
  ('xmas_penguin_hat', 'christmas2026', 16),
  ('xmas_almost_there', 'christmas2026', 17);
INSERT OR IGNORE INTO events (id, enabled) VALUES ('christmas', 0);
`)
}

/** Migration 53 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migratePartners3(db: DatabaseSync): void {
  if (!hasTable(db, 'partner_codes')) return
  if (!hasColumn(db, 'partner_codes', 'main')) db.exec('ALTER TABLE partner_codes ADD COLUMN main INTEGER NOT NULL DEFAULT 0 CHECK (main IN (0, 1))')
  db.exec(`
DROP INDEX IF EXISTS partner_codes_fixed;
UPDATE partner_codes SET main = 1
  WHERE kind = 'fixed' AND partner_id NOT IN (SELECT partner_id FROM partner_codes WHERE main = 1)
    AND id = (SELECT MIN(k.id) FROM partner_codes k WHERE k.partner_id = partner_codes.partner_id AND k.kind = 'fixed');
CREATE UNIQUE INDEX IF NOT EXISTS partner_codes_main ON partner_codes(partner_id) WHERE main = 1;
CREATE INDEX IF NOT EXISTS partner_codes_partner_kind ON partner_codes(partner_id, kind);
`)
}

/** Migration 52 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migratePartners2(db: DatabaseSync): void {
  if (hasTable(db, 'partners') && !hasColumn(db, 'partners', 'server_allowed')) {
    db.exec('ALTER TABLE partners ADD COLUMN server_allowed INTEGER NOT NULL DEFAULT 0')
  }
  if (hasTable(db, 'partner_daily')) {
    if (!hasColumn(db, 'partner_daily', 'active_supporters')) db.exec('ALTER TABLE partner_daily ADD COLUMN active_supporters INTEGER')
    if (!hasColumn(db, 'partner_daily', 'playing_supporters')) db.exec('ALTER TABLE partner_daily ADD COLUMN playing_supporters INTEGER')
  }
}

/** Migration 51 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migratePartners(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('hosting', 'network', 'other')),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'paused')),
  prefix TEXT NOT NULL UNIQUE,
  owner_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  text_de TEXT NOT NULL DEFAULT '',
  text_en TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '[]',
  wiki_url TEXT,
  logo_sha TEXT,
  quota_total INTEGER NOT NULL DEFAULT 0 CHECK (quota_total >= 0),
  quota_used INTEGER NOT NULL DEFAULT 0 CHECK (quota_used >= 0),
  quota_low_sent INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_members (
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  rights TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('pending', 'active')),
  created_at INTEGER NOT NULL,
  accepted_at INTEGER,
  PRIMARY KEY (partner_id, uuid)
);
CREATE INDEX IF NOT EXISTS partner_members_uuid ON partner_members(uuid);

CREATE TABLE IF NOT EXISTS partner_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  via TEXT NOT NULL CHECK (via IN ('dashboard', 'api')),
  count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  created_by TEXT,
  blocked_at INTEGER
);
CREATE INDEX IF NOT EXISTS partner_batches_partner ON partner_batches(partner_id, created_at);

CREATE TABLE IF NOT EXISTS partner_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('fixed', 'onetime')),
  batch_id INTEGER REFERENCES partner_batches(id) ON DELETE SET NULL,
  ref TEXT,
  redeemed_by TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  redeemed_at INTEGER,
  blocked INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS partner_codes_fixed ON partner_codes(partner_id) WHERE kind = 'fixed';
CREATE UNIQUE INDEX IF NOT EXISTS partner_codes_ref ON partner_codes(partner_id, ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS partner_codes_batch ON partner_codes(batch_id);

CREATE TABLE IF NOT EXISTS partner_support (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  partner_id INTEGER REFERENCES partners(id) ON DELETE SET NULL,
  last_partner_id INTEGER REFERENCES partners(id) ON DELETE SET NULL,
  last_started_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS partner_support_partner ON partner_support(partner_id);

CREATE TABLE IF NOT EXISTS partner_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  code_id INTEGER NOT NULL REFERENCES partner_codes(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('fixed', 'onetime')),
  at INTEGER NOT NULL,
  UNIQUE (code_id, uuid)
);
CREATE INDEX IF NOT EXISTS partner_redemptions_partner ON partner_redemptions(partner_id, uuid, at);

CREATE TABLE IF NOT EXISTS partner_items (
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('cape', 'cosmetic')),
  item_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (partner_id, kind, item_id)
);

CREATE TABLE IF NOT EXISTS partner_grants (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('cape', 'cosmetic')),
  item_id TEXT NOT NULL,
  partner_id INTEGER REFERENCES partners(id) ON DELETE SET NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, kind, item_id)
);

CREATE TABLE IF NOT EXISTS partner_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('quota', 'code_change', 'profile', 'logo', 'server', 'cape', 'cosmetic_wish', 'promo')),
  channel TEXT CHECK (channel IS NULL OR channel IN ('blog', 'newsletter', 'wiki')),
  status TEXT NOT NULL CHECK (status IN ('open', 'accepted', 'rejected', 'withdrawn')),
  data TEXT NOT NULL DEFAULT '{}',
  reason TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS partner_requests_partner ON partner_requests(partner_id, status);
CREATE INDEX IF NOT EXISTS partner_requests_status ON partner_requests(status, created_at);

CREATE TABLE IF NOT EXISTS partner_servers (
  id TEXT PRIMARY KEY,
  partner_id INTEGER NOT NULL UNIQUE REFERENCES partners(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  min_version TEXT NOT NULL,
  max_version TEXT NOT NULL,
  motd TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
  online INTEGER NOT NULL DEFAULT 0 CHECK (online IN (0, 1)),
  latency_ms INTEGER,
  players_online INTEGER,
  players_max INTEGER,
  status_reason TEXT,
  last_checked_at INTEGER,
  last_online_at INTEGER,
  approved_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_server_joins (
  server_id TEXT NOT NULL REFERENCES partner_servers(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  player TEXT NOT NULL,
  PRIMARY KEY (server_id, day, player)
);

CREATE TABLE IF NOT EXISTS partner_links (
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  campaign TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (partner_id, campaign)
);

CREATE TABLE IF NOT EXISTS partner_link_stats (
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  campaign TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (partner_id, campaign, day)
);

CREATE TABLE IF NOT EXISTS partner_webhooks (
  partner_id INTEGER PRIMARY KEY REFERENCES partners(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  events TEXT NOT NULL DEFAULT '[]',
  secret TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER,
  last_status INTEGER,
  last_error TEXT,
  response TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS partner_deliveries_due ON partner_deliveries(status, next_at);
CREATE INDEX IF NOT EXISTS partner_deliveries_partner ON partner_deliveries(partner_id, id);

CREATE TABLE IF NOT EXISTS partner_api_keys (
  partner_id INTEGER PRIMARY KEY REFERENCES partners(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT,
  last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS partner_daily (
  partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  fixed INTEGER NOT NULL DEFAULT 0,
  onetime INTEGER NOT NULL DEFAULT 0,
  new_supporters INTEGER NOT NULL DEFAULT 0,
  left_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (partner_id, day)
);
`)
  if (hasTable(db, 'capes') && !hasColumn(db, 'capes', 'partner_id')) db.exec('ALTER TABLE capes ADD COLUMN partner_id INTEGER')
  // Blätter-Tabellen: Quelle `partner` erlauben (SQLite kann CHECKs nicht ändern; niemand verweist auf diese Tabellen).
  const sqlOf = (name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string } | undefined)?.sql ?? ''
  if (hasTable(db, 'user_capes') && !sqlOf('user_capes').includes("'partner'")) {
    db.exec(`
CREATE TABLE user_capes_v51 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'creator', 'reward', 'partner')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cape_id)
);
INSERT INTO user_capes_v51 (uuid, cape_id, source, granted_at) SELECT uuid, cape_id, source, granted_at FROM user_capes;
DROP TABLE user_capes;
ALTER TABLE user_capes_v51 RENAME TO user_capes;
CREATE INDEX IF NOT EXISTS user_capes_cape ON user_capes(cape_id);
`)
  }
  if (hasTable(db, 'user_cosmetics') && !sqlOf('user_cosmetics').includes("'partner'")) {
    db.exec(`
CREATE TABLE user_cosmetics_v51 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'reward', 'creator', 'partner')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cosmetic_id)
);
INSERT INTO user_cosmetics_v51 (uuid, cosmetic_id, source, granted_at) SELECT uuid, cosmetic_id, source, granted_at FROM user_cosmetics;
DROP TABLE user_cosmetics;
ALTER TABLE user_cosmetics_v51 RENAME TO user_cosmetics;
`)
  }
  grantBuiltin(db, { owner: ['partners.manage'], admin: ['partners.manage'] })
}

/** Migration 40 (siehe oben): Minispiel-Ranglisten. Exportiert für den Idempotenz-Test. */
export function migrateMinigames(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS minigame_runs (
  run_id TEXT PRIMARY KEY,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  game TEXT NOT NULL CHECK (game IN ('stapler', 'loren')),
  seed INTEGER NOT NULL CHECK (seed >= 0 AND seed <= 4294967295),
  created_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1))
);
CREATE INDEX IF NOT EXISTS minigame_runs_created ON minigame_runs(created_at);

CREATE TABLE IF NOT EXISTS minigame_scores (
  game TEXT NOT NULL CHECK (game IN ('stapler', 'loren')),
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score >= 0),
  ticks INTEGER NOT NULL CHECK (ticks >= 0),
  at INTEGER NOT NULL,
  PRIMARY KEY (game, uuid)
);
-- Rangfolge: höchste Punktzahl zuerst, bei Gleichstand der frühere Eintrag.
CREATE INDEX IF NOT EXISTS minigame_scores_rank ON minigame_scores(game, score DESC, at ASC);
`)
  grantBuiltin(db, { owner: ['minigames.manage'], admin: ['minigames.manage'] })
}

/** Migration 38 (siehe oben): Mail + Newsletter. Exportiert für den Idempotenz-Test. */
export function migrateMail(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- normalisiert (getrimmt, NFC, klein)
  email TEXT NOT NULL UNIQUE,
  lang TEXT NOT NULL CHECK (lang IN ('de', 'en', 'es')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  source TEXT NOT NULL CHECK (source IN ('website', 'launcher')),
  -- TRS-Konto (Launcher), sonst NULL; Kontolöschung trennt nur die Verbindung
  uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  -- Konto, das die Adresse im Launcher eingetragen hat; wird erst mit der Bestätigung zu uuid
  link_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  -- zuletzt eine Bestätigungs-Mail angefordert
  requested_at INTEGER,
  -- Einwilligung: Zeitpunkt der Bestätigung + Quelle + Version des Einwilligungstexts
  confirmed_at INTEGER,
  consent_source TEXT,
  consent_version TEXT,
  unsubscribed_at INTEGER,
  -- SHA-256 des Bestätigungs-Tokens (48 h)
  confirm_hash TEXT UNIQUE,
  confirm_expires_at INTEGER,
  -- Zufallswert: Abmelde-Token = <id>.<HMAC(SECRET_KEY, id:nonce)>, neu bei jeder Anmeldung
  unsub_nonce TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS newsletter_subscribers_status ON newsletter_subscribers(status, lang);
CREATE UNIQUE INDEX IF NOT EXISTS newsletter_subscribers_uuid ON newsletter_subscribers(uuid) WHERE uuid IS NOT NULL;
CREATE INDEX IF NOT EXISTS newsletter_subscribers_link ON newsletter_subscribers(link_uuid) WHERE link_uuid IS NOT NULL;

CREATE TABLE IF NOT EXISTS newsletter_campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  look TEXT NOT NULL DEFAULT 'auto' CHECK (look IN ('auto', 'redstone', 'halloween', 'winter', 'fox')),
  -- JSON: { subject: {de,en,es}, preheader: {de,en,es}, blocks: [...] }
  content TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'cancelled')),
  -- JSON-Liste der Empfänger-Sprachen oder NULL = alle
  langs TEXT,
  scheduled_at INTEGER,
  started_at INTEGER,
  sent_at INTEGER,
  -- beim Versand aufgelöster Look (bei look = auto)
  sent_look TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  -- UUID oder key:<id> (API-Schlüssel)
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS newsletter_campaigns_due ON newsletter_campaigns(status, scheduled_at);

CREATE TABLE IF NOT EXISTS mail_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('confirm', 'campaign', 'test', 'team', 'team_confirm')),
  campaign_id TEXT REFERENCES newsletter_campaigns(id) ON DELETE CASCADE,
  subscriber_id INTEGER REFERENCES newsletter_subscribers(id) ON DELETE CASCADE,
  to_addr TEXT NOT NULL,
  -- fertige Mail; bei Kampagnen NULL (wird beim Versand je Empfänger gerendert)
  subject TEXT,
  html TEXT,
  text TEXT,
  headers TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS mail_outbox_campaign ON mail_outbox(campaign_id, subscriber_id) WHERE kind = 'campaign';
CREATE INDEX IF NOT EXISTS mail_outbox_due ON mail_outbox(status, next_at);

CREATE TABLE IF NOT EXISTS mail_api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  -- JSON-Liste aus newsletter.manage / newsletter.send
  permissions TEXT NOT NULL,
  -- Ziel der Testmails dieses Schlüssels (sonst MAIL_TEAM_TO)
  test_email TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);

CREATE TABLE IF NOT EXISTS mail_team_prefs (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  -- bestätigte Adresse
  email TEXT,
  -- neue, noch nicht bestätigte Adresse + SHA-256 des Tokens
  pending_email TEXT,
  confirm_hash TEXT UNIQUE,
  confirm_expires_at INTEGER,
  -- JSON-Liste der Arten (application, report, appeal, pet_request)
  kinds TEXT NOT NULL DEFAULT '[]',
  lang TEXT NOT NULL DEFAULT 'de' CHECK (lang IN ('de', 'en', 'es')),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mail_team_pending (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mail_team_pending_kind ON mail_team_pending(kind, id);

CREATE TABLE IF NOT EXISTS mail_team_state (
  kind TEXT PRIMARY KEY,
  last_sent_at INTEGER NOT NULL
);
`)
  grantBuiltin(db, { owner: ['newsletter.manage', 'newsletter.send'], admin: ['newsletter.manage', 'newsletter.send'] })
}

/** Migration 36 (siehe oben): Creator-Statistik + Team-Modus. Exportiert für den Idempotenz-Test. */
export function migrateCreatorStats(db: DatabaseSync): void {
  if (hasTable(db, 'achievement_playtime')) {
    if (!hasColumn(db, 'achievement_playtime', 'last_played_day')) db.exec('ALTER TABLE achievement_playtime ADD COLUMN last_played_day INTEGER')
    db.exec('CREATE INDEX IF NOT EXISTS achievement_playtime_last_day ON achievement_playtime(last_day)')
  }
  if (hasTable(db, 'creator_daily')) {
    if (!hasColumn(db, 'creator_daily', 'active_fans')) db.exec('ALTER TABLE creator_daily ADD COLUMN active_fans INTEGER')
    if (!hasColumn(db, 'creator_daily', 'playing_fans')) db.exec('ALTER TABLE creator_daily ADD COLUMN playing_fans INTEGER')
  }
  if (hasTable(db, 'admin_log')) db.exec('CREATE INDEX IF NOT EXISTS admin_log_target ON admin_log(target, at)')
}

/** Migration 37 (siehe oben): Begleiter-Gefolge. Exportiert für den Idempotenz-Test. */
export function migratePetExtras(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS creator_pet_extras (
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  -- Kosmetik mit Platz pet; darf auch anderen gehören (Team-Pet oder dasselbe Pet wie bei anderen)
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 3),
  assigned_at INTEGER NOT NULL,
  assigned_by TEXT NOT NULL,
  PRIMARY KEY (creator_uuid, cosmetic_id),
  UNIQUE (creator_uuid, position)
);
CREATE INDEX IF NOT EXISTS creator_pet_extras_item ON creator_pet_extras(cosmetic_id);
`)
  if (hasTable(db, 'creators') && !hasColumn(db, 'creators', 'show_pet_extras')) {
    db.exec('ALTER TABLE creators ADD COLUMN show_pet_extras INTEGER NOT NULL DEFAULT 1 CHECK (show_pet_extras IN (0, 1))')
  }
}

/** Migration 35 (siehe oben): Creator-Haustiere. Exportiert für den Idempotenz-Test. */
export function migrateCreatorPets(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS creator_pets (
  creator_uuid TEXT PRIMARY KEY REFERENCES creators(uuid) ON DELETE CASCADE,
  -- Kosmetik mit Platz pet; gehört höchstens EINEM Creator
  cosmetic_id TEXT NOT NULL UNIQUE REFERENCES cosmetics(id) ON DELETE CASCADE,
  assigned_at INTEGER NOT NULL,
  assigned_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creator_pet_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('open', 'in_progress', 'done', 'declined')),
  species TEXT NOT NULL CHECK (length(species) BETWEEN 1 AND 60),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 1000),
  colors TEXT NOT NULL DEFAULT '' CHECK (length(colors) <= 200),
  -- Referenzbild (neu kodiert, Datei <sha256>.png|.jpg), optional
  image_sha256 TEXT CHECK (image_sha256 IS NULL OR length(image_sha256) = 64),
  image_mime TEXT CHECK (image_mime IS NULL OR image_mime IN ('image/png', 'image/jpeg')),
  image_width INTEGER,
  image_height INTEGER,
  reply TEXT CHECK (reply IS NULL OR length(reply) <= 500),
  -- zugeordnetes Haustier, wenn das Team den Wunsch mit „fertig“ abschließt
  cosmetic_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS creator_pet_requests_creator ON creator_pet_requests(creator_uuid, status);
CREATE INDEX IF NOT EXISTS creator_pet_requests_status ON creator_pet_requests(status, created_at);

-- Einlösungen je Kalendermonat (UTC), die ein Creator mit Codes für sein Haustier ausgeben darf
CREATE TABLE IF NOT EXISTS creator_pet_limits (
  tier TEXT PRIMARY KEY CHECK (tier IN ('starter', 'partner', 'top')),
  monthly INTEGER NOT NULL CHECK (monthly BETWEEN 0 AND 1000000)
);
INSERT OR IGNORE INTO creator_pet_limits (tier, monthly) VALUES ('starter', 10), ('partner', 50), ('top', 200);
`)
  if (hasTable(db, 'codes') && !hasColumn(db, 'codes', 'creator_uuid')) db.exec('ALTER TABLE codes ADD COLUMN creator_uuid TEXT')
  if (hasTable(db, 'codes')) db.exec('CREATE INDEX IF NOT EXISTS codes_creator ON codes(creator_uuid, created_at)')
  // Zuteilungen eines Besitzer-Creators (gibt es erst nach dieser Migration) bleiben unberührt – auch bei erneutem Lauf.
  if (hasTable(db, 'user_cosmetics')) {
    db.exec("UPDATE user_cosmetics SET source = 'admin' WHERE source = 'creator' AND NOT EXISTS (SELECT 1 FROM creator_pets p WHERE p.creator_uuid = user_cosmetics.uuid AND p.cosmetic_id = user_cosmetics.cosmetic_id)")
  }
}

/** Migration 34 (siehe oben): Platz `pet`, Optionen je Spieler, Quelle `creator`. Exportiert für den Idempotenz-Test. */
export function migrateWinterCosmetics(db: DatabaseSync): void {
  const sqlOf = (name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string } | undefined)?.sql ?? ''
  if (hasTable(db, 'equipped_cosmetics') && !sqlOf('equipped_cosmetics').includes("'pet'")) {
    // Ältere Fassung ohne Spalte `options`: zuerst anlegen, damit die Kopie unten eine feste Anweisung bleibt.
    if (!hasColumn(db, 'equipped_cosmetics', 'options')) db.exec('ALTER TABLE equipped_cosmetics ADD COLUMN options TEXT')
    db.exec(`
CREATE TABLE equipped_cosmetics_v34 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('hat', 'wings', 'back', 'aura', 'companion', 'pet')),
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  -- Wahl des Spielers für die Optionen des Modells (JSON-Objekt { optionId: bool }), NULL = alle Standardwerte
  options TEXT CHECK (options IS NULL OR (json_valid(options) AND json_type(options) = 'object')),
  PRIMARY KEY (uuid, slot)
);
INSERT INTO equipped_cosmetics_v34 (uuid, slot, cosmetic_id, options)
  SELECT uuid, slot, cosmetic_id, options FROM equipped_cosmetics;
DROP TABLE equipped_cosmetics;
ALTER TABLE equipped_cosmetics_v34 RENAME TO equipped_cosmetics;
CREATE INDEX IF NOT EXISTS equipped_cosmetics_item ON equipped_cosmetics(cosmetic_id);
`)
  }
  if (hasTable(db, 'user_cosmetics') && !sqlOf('user_cosmetics').includes("'creator'")) {
    db.exec(`
CREATE TABLE user_cosmetics_v34 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'reward', 'creator')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cosmetic_id)
);
INSERT INTO user_cosmetics_v34 (uuid, cosmetic_id, source, granted_at) SELECT uuid, cosmetic_id, source, granted_at FROM user_cosmetics;
DROP TABLE user_cosmetics;
ALTER TABLE user_cosmetics_v34 RENAME TO user_cosmetics;
`)
  }
  if (hasTable(db, 'creators') && !hasColumn(db, 'creators', 'pet_count')) {
    db.exec('ALTER TABLE creators ADD COLUMN pet_count INTEGER NOT NULL DEFAULT 0 CHECK (pet_count BETWEEN 0 AND 4)')
  }
}

/** Migration 32 (siehe oben): Recht `serverrules.bypass` für die Standardrollen Owner und Admin. Exportiert für den Test. */
export function migrateServerRulesBypass(db: DatabaseSync): void {
  grantBuiltin(db, { owner: ['serverrules.bypass'], admin: ['serverrules.bypass'] })
}

/** Migration 33 (siehe oben): Recht `previews.access` für die Standardrollen Owner und Admin. Exportiert für den Test. */
export function migratePreviewsAccess(db: DatabaseSync): void {
  grantBuiltin(db, { owner: ['previews.access'], admin: ['previews.access'] })
}

/** Migration 31 (siehe oben): Look-Sperrliste je Event. Exportiert für den Idempotenz-Test. */
export function migrateEventLookBlocks(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS event_look_blocks (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  player_uuid TEXT NOT NULL CHECK (length(player_uuid) = 32),
  player_name TEXT,
  added_at INTEGER NOT NULL,
  added_by TEXT,
  PRIMARY KEY (event_id, player_uuid)
);
CREATE INDEX IF NOT EXISTS event_look_blocks_player ON event_look_blocks(player_uuid);
`)
}

/** Migration 30 (siehe oben): Pitch-Links. Exportiert für den Idempotenz-Test. */
export function migratePitchLinks(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS pitch_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- SHA-256 (hex) des Tokens; der Token selbst wird nie gespeichert
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  -- letzte 4 Zeichen des Tokens (Anzeige „…abcd“)
  token_hint TEXT NOT NULL CHECK (length(token_hint) = 4),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  mode TEXT NOT NULL CHECK (mode IN ('loop', 'manual')),
  lang TEXT NOT NULL CHECK (lang IN ('de', 'en')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER,
  views INTEGER NOT NULL DEFAULT 0,
  last_view_at INTEGER
);
CREATE INDEX IF NOT EXISTS pitch_links_created ON pitch_links(created_at);
`)
  grantBuiltin(db, { owner: ['pitch.manage'], admin: ['pitch.manage'] })
}

/** Migration 29 (siehe oben): Creator-Profile. Exportiert für den Idempotenz-Test. */
export function migrateCreatorProfiles(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS creator_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  -- reiner Text (gesäubert, höchstens 1500 Zeichen)
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1500),
  -- JSON: [{type, url}] (höchstens 7)
  links TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT,
  submitted_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT
);
CREATE INDEX IF NOT EXISTS creator_profiles_creator ON creator_profiles(creator_uuid, status);
CREATE INDEX IF NOT EXISTS creator_profiles_pending ON creator_profiles(status, created_at);
`)
}

/** Migration 28 (siehe oben): empfohlene Modpacks. Exportiert für den Idempotenz-Test. */
export function migrateFeaturedPacks(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS featured_packs (
  id TEXT PRIMARY KEY CHECK (length(id) = 15),
  source TEXT NOT NULL CHECK (source IN ('modrinth', 'curseforge')),
  project_id TEXT NOT NULL CHECK (length(project_id) BETWEEN 1 AND 20),
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  author TEXT,
  downloads INTEGER NOT NULL DEFAULT 0,
  loaders TEXT NOT NULL DEFAULT '[]',
  game_versions TEXT NOT NULL DEFAULT '[]',
  badge TEXT CHECK (badge IS NULL OR badge IN ('recommended', 'new', 'event')),
  texts TEXT NOT NULL DEFAULT '{}',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  sort INTEGER NOT NULL DEFAULT 0,
  starts_at INTEGER,
  ends_at INTEGER,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  refreshed_at INTEGER NOT NULL,
  UNIQUE (source, project_id),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS featured_packs_order ON featured_packs(pinned DESC, sort, created_at);

-- Kopien der Bilder (≤ 2 MB, nur PNG/JPEG/GIF/WebP), damit Besucher nie Modrinth/CurseForge laden.
CREATE TABLE IF NOT EXISTS featured_pack_images (
  pack_id TEXT NOT NULL REFERENCES featured_packs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('icon', 'banner')),
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  data BLOB NOT NULL,
  sha256 TEXT NOT NULL,
  PRIMARY KEY (pack_id, kind)
);
`)
  grantBuiltin(db, { owner: ['featured.manage'], admin: ['featured.manage'], content: ['featured.manage'] })
}

/** Migration 27 (siehe oben): generische Konto-Flags je Event. Exportiert für den Idempotenz-Test. */
export function migrateEventFlags(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS user_event_flags (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  flag TEXT NOT NULL CHECK (length(flag) BETWEEN 1 AND 48),
  set_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, flag)
);
`)
}

/** Migration 26 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateHalloween2026(db: DatabaseSync): void {
  db.exec(`
-- Profil-Abzeichen (nicht das Live-Abzeichen aus §4.1): bleiben für immer.
CREATE TABLE IF NOT EXISTS user_badges (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  badge TEXT NOT NULL CHECK (length(badge) BETWEEN 1 AND 32),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, badge)
);
CREATE INDEX IF NOT EXISTS user_badges_badge ON user_badges(badge);

CREATE TABLE IF NOT EXISTS halloween_pumpkins (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  pumpkin TEXT NOT NULL CHECK (length(pumpkin) BETWEEN 1 AND 32),
  found_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, pumpkin)
);

-- Ein Wurf je Konto und Kalendertag in Europe/Berlin (day = YYYY-MM-DD).
CREATE TABLE IF NOT EXISTS halloween_tricks (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  day TEXT NOT NULL CHECK (length(day) = 10),
  result TEXT NOT NULL CHECK (result IN ('sweet', 'sour')),
  reward_kind TEXT CHECK (reward_kind IS NULL OR reward_kind IN ('cape', 'emote', 'sticker')),
  reward_id TEXT,
  rolled_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, day),
  CHECK ((result = 'sweet') = (reward_id IS NOT NULL) AND (reward_id IS NULL) = (reward_kind IS NULL))
);

-- Dürfen ANDERE TRS-Spieler meine Spuk-Effekte sehen? Keine Zeile = beides an.
CREATE TABLE IF NOT EXISTS halloween_effects (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  hits INTEGER NOT NULL DEFAULT 1 CHECK (hits IN (0, 1)),
  trail INTEGER NOT NULL DEFAULT 1 CHECK (trail IN (0, 1)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stickers (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 32),
  reward TEXT,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS user_stickers (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  sticker TEXT NOT NULL REFERENCES stickers(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('reward', 'admin')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, sticker)
);
INSERT OR IGNORE INTO stickers (id, reward, sort) VALUES
  ('pumpkin_hihi', 'halloween2026', 0),
  ('ghost_boo', 'halloween2026', 1),
  ('bat_flutter', 'halloween2026', 2),
  ('moon_goodnight', 'halloween2026', 3),
  ('cauldron_blubb', 'halloween2026', 4),
  ('grave_riplag', 'halloween2026', 5);
`)
  if (hasTable(db, 'capes') && !hasColumn(db, 'capes', 'reward')) db.exec('ALTER TABLE capes ADD COLUMN reward TEXT')
  if (hasTable(db, 'cosmetics') && !hasColumn(db, 'cosmetics', 'reward')) db.exec('ALTER TABLE cosmetics ADD COLUMN reward TEXT')
  // Blätter-Tabellen: Quelle `reward` erlauben (SQLite kann CHECKs nicht ändern; niemand verweist auf diese Tabellen).
  const sqlOf = (name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string } | undefined)?.sql ?? ''
  if (hasTable(db, 'user_capes') && !sqlOf('user_capes').includes("'reward'")) {
    db.exec(`
CREATE TABLE user_capes_v26 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'creator', 'reward')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cape_id)
);
INSERT INTO user_capes_v26 (uuid, cape_id, source, granted_at) SELECT uuid, cape_id, source, granted_at FROM user_capes;
DROP TABLE user_capes;
ALTER TABLE user_capes_v26 RENAME TO user_capes;
CREATE INDEX IF NOT EXISTS user_capes_cape ON user_capes(cape_id);
`)
  }
  if (hasTable(db, 'user_cosmetics') && !sqlOf('user_cosmetics').includes("'reward'")) {
    db.exec(`
CREATE TABLE user_cosmetics_v26 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'reward')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cosmetic_id)
);
INSERT INTO user_cosmetics_v26 (uuid, cosmetic_id, source, granted_at) SELECT uuid, cosmetic_id, source, granted_at FROM user_cosmetics;
DROP TABLE user_cosmetics;
ALTER TABLE user_cosmetics_v26 RENAME TO user_cosmetics;
`)
  }
}

/** Migration 23 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migratePush(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS push_devices (
  id TEXT PRIMARY KEY CHECK (length(id) = 21),
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  kind TEXT NOT NULL CHECK (kind IN ('unifiedpush', 'poll')),
  endpoint TEXT UNIQUE,
  p256dh TEXT,
  auth TEXT,
  device_name TEXT NOT NULL,
  app_version TEXT NOT NULL,
  locale TEXT NOT NULL,
  categories TEXT NOT NULL,
  preview INTEGER NOT NULL DEFAULT 0,
  push_while_playing INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  last_success_at INTEGER,
  last_failure_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0,
  CHECK ((kind = 'unifiedpush') = (endpoint IS NOT NULL)),
  CHECK ((endpoint IS NULL) = (p256dh IS NULL) AND (endpoint IS NULL) = (auth IS NULL))
);
CREATE INDEX IF NOT EXISTS push_devices_uuid ON push_devices(uuid);
CREATE INDEX IF NOT EXISTS push_devices_session ON push_devices(session_hash);

CREATE TABLE IF NOT EXISTS push_pending (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL REFERENCES push_devices(id) ON DELETE CASCADE,
  payload BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_pending_device ON push_pending(device_id, id);
CREATE INDEX IF NOT EXISTS push_pending_expires ON push_pending(expires_at);
`)
}

/** Migration 24 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateRemote(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS remote_devices (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('desktop', 'phone')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  secret_hash TEXT NOT NULL CHECK (length(secret_hash) = 64),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  -- letzter Stand eines PCs (JSON, gesäubert) + Zeitpunkt
  status TEXT,
  status_at INTEGER
);
CREATE INDEX IF NOT EXISTS remote_devices_user ON remote_devices(uuid, kind, last_seen_at);

CREATE TABLE IF NOT EXISTS remote_pairings (
  desktop_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
  phone_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (desktop_id, phone_id)
);
CREATE INDEX IF NOT EXISTS remote_pairings_phone ON remote_pairings(phone_id);

CREATE TABLE IF NOT EXISTS remote_pair_codes (
  code TEXT PRIMARY KEY CHECK (length(code) = 6),
  desktop_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS remote_pair_codes_desktop ON remote_pair_codes(desktop_id);
CREATE INDEX IF NOT EXISTS remote_pair_codes_expires ON remote_pair_codes(expires_at);

CREATE TABLE IF NOT EXISTS remote_commands (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  desktop_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
  phone_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
  idem_key TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('launch_instance', 'stop_instance', 'install_pack_code', 'ping')),
  args TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'running', 'done', 'failed')),
  error TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER,
  UNIQUE (phone_id, idem_key)
);
CREATE INDEX IF NOT EXISTS remote_commands_created ON remote_commands(created_at);
CREATE INDEX IF NOT EXISTS remote_commands_desktop ON remote_commands(desktop_id);
`)
}

/** Migration 22 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migratePackUploads(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS pack_upload_sessions (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  owner_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  size INTEGER NOT NULL CHECK (size >= 1),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  name TEXT,
  chunk_size INTEGER NOT NULL CHECK (chunk_size >= 1),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  completed_at INTEGER,
  token_hash TEXT UNIQUE,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS pack_upload_sessions_owner ON pack_upload_sessions(owner_uuid, expires_at);
CREATE INDEX IF NOT EXISTS pack_upload_sessions_expires ON pack_upload_sessions(expires_at);

CREATE TABLE IF NOT EXISTS pack_upload_chunks (
  upload_id TEXT NOT NULL REFERENCES pack_upload_sessions(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL CHECK (idx >= 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  bytes INTEGER NOT NULL CHECK (bytes >= 1),
  PRIMARY KEY (upload_id, idx)
);
`)
}

/** Migration 21 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateEvents(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 32),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  updated_at INTEGER,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS event_players (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  player_uuid TEXT NOT NULL CHECK (length(player_uuid) = 32),
  player_name TEXT,
  added_at INTEGER NOT NULL,
  added_by TEXT,
  PRIMARY KEY (event_id, player_uuid)
);
CREATE INDEX IF NOT EXISTS event_players_player ON event_players(player_uuid);
INSERT OR IGNORE INTO events (id, enabled) VALUES ('halloween', 0);
`)
  grantBuiltin(db, { owner: ['events.manage'], admin: ['events.manage'] })

  if (!hasColumn(db, 'cosmetics', 'event')) db.exec('ALTER TABLE cosmetics ADD COLUMN event TEXT')
  if (!hasColumn(db, 'capes', 'event')) db.exec('ALTER TABLE capes ADD COLUMN event TEXT')

  // Blätter-Tabellen neu anlegen (nur wenn der alte CHECK noch gilt).
  const sqlOf = (name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string } | undefined)?.sql ?? ''
  if (!sqlOf('user_cosmetics').includes("'event'")) {
    db.exec(`
CREATE TABLE user_cosmetics_v21 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cosmetic_id)
);
INSERT INTO user_cosmetics_v21 (uuid, cosmetic_id, source, granted_at) SELECT uuid, cosmetic_id, source, granted_at FROM user_cosmetics;
DROP TABLE user_cosmetics;
ALTER TABLE user_cosmetics_v21 RENAME TO user_cosmetics;
`)
  }
  if (!sqlOf('user_capes').includes("'event'")) {
    db.exec(`
CREATE TABLE user_capes_v21 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cape_id)
);
INSERT INTO user_capes_v21 (uuid, cape_id, source, granted_at) SELECT uuid, cape_id, source, granted_at FROM user_capes;
DROP TABLE user_capes;
ALTER TABLE user_capes_v21 RENAME TO user_capes;
`)
  }
  if (!sqlOf('equipped_cosmetics').includes("'companion'")) {
    db.exec(`
CREATE TABLE equipped_cosmetics_v21 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('hat', 'wings', 'back', 'aura', 'companion')),
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  PRIMARY KEY (uuid, slot)
);
INSERT INTO equipped_cosmetics_v21 (uuid, slot, cosmetic_id) SELECT uuid, slot, cosmetic_id FROM equipped_cosmetics;
DROP TABLE equipped_cosmetics;
ALTER TABLE equipped_cosmetics_v21 RENAME TO equipped_cosmetics;
CREATE INDEX IF NOT EXISTS equipped_cosmetics_item ON equipped_cosmetics(cosmetic_id);
`)
  }
}

/** Notizen-Sync (§17.5), Teil von Migration 19. Exportiert für den Idempotenz-Test. */
export function migrateSyncNotes(db: DatabaseSync): void {
  db.exec(`
-- Notizen des TRS Clients je Server/Welt. deleted = 1 → Grabstein (title/text leer), deleted_at = Serverzeit des Löschens.
CREATE TABLE IF NOT EXISTS sync_notes (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) = 16),
  world_type TEXT NOT NULL CHECK (world_type IN ('server', 'world')),
  -- Server-Adresse bzw. Welt-Kennung (16 hex)
  world_ref TEXT NOT NULL,
  world_name TEXT,
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  -- Stand des Änderungszählers des Kontos bei der letzten Änderung (Cursor).
  seq INTEGER NOT NULL,
  PRIMARY KEY (uuid, id)
);
CREATE INDEX IF NOT EXISTS sync_notes_seq ON sync_notes(uuid, seq);
CREATE INDEX IF NOT EXISTS sync_notes_world ON sync_notes(uuid, world_type, world_ref, deleted);
CREATE INDEX IF NOT EXISTS sync_notes_tombstones ON sync_notes(deleted, deleted_at);

-- Änderungszähler je Konto; horizon = höchster seq entfernter Grabsteine (ältere Cursor → komplette Liste).
CREATE TABLE IF NOT EXISTS sync_note_state (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  seq INTEGER NOT NULL DEFAULT 0,
  horizon INTEGER NOT NULL DEFAULT 0
);
`)
}

/** Migration 19 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateAchievements(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS achievement_unlocks (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL CHECK (length(achievement_id) BETWEEN 1 AND 40),
  unlocked_at INTEGER NOT NULL,
  -- Belohnung vergeben (NULL = keine oder noch nicht – das Teil gibt es noch nicht).
  reward_granted_at INTEGER,
  PRIMARY KEY (uuid, achievement_id)
);
CREATE INDEX IF NOT EXISTS achievement_unlocks_pending ON achievement_unlocks(achievement_id) WHERE reward_granted_at IS NULL;

-- Zähler und Flags je Konto (key aus der festen Liste in achievement-catalog.ts).
CREATE TABLE IF NOT EXISTS achievement_stats (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  key TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 40),
  value INTEGER NOT NULL CHECK (value >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, key)
);

-- Spielzeit aus den In-Game-Herzschlägen (§31.7): nur Summen, kein Verlauf. Tage = UTC-Tage seit 1970.
CREATE TABLE IF NOT EXISTS achievement_playtime (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  played_ms INTEGER NOT NULL DEFAULT 0,
  -- letzter In-Game-Herzschlag (NULL = gerade nicht im Spiel)
  last_beat_at INTEGER,
  session_ms INTEGER NOT NULL DEFAULT 0,
  best_session_ms INTEGER NOT NULL DEFAULT 0,
  last_day INTEGER,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0
);
`)
  // Erfolge für Freunde sichtbar (Standard: ja). Liegt am Konto, geht also mit ihm.
  if (hasTable(db, 'users') && !hasColumn(db, 'users', 'achievements_visible')) {
    db.exec('ALTER TABLE users ADD COLUMN achievements_visible INTEGER NOT NULL DEFAULT 1')
  }
}

function hasTable(db: DatabaseSync, name: string): boolean {
  return db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  // Tabellenname stammt nur aus dem Code unten, nie aus Eingaben.
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column)
}

/** Migration 9 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateModerationV2(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS staff_roles (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'moderator')),
  granted_at INTEGER NOT NULL,
  granted_by TEXT NOT NULL,
  note TEXT
);

-- Alle Strafen. Ohne FK auf users: aktive Strafen überleben die Kontolöschung (kein Umgehen per Neuanmeldung).
CREATE TABLE IF NOT EXISTS sanctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL CHECK (length(uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('warn', 'chat_mute', 'social_ban', 'upload_ban', 'hosting_ban', 'account_ban')),
  -- Grund-Vorlage (fester Code, s. sanctions.ts) – Spieler sehen ihn übersetzt.
  reason_code TEXT NOT NULL,
  -- Öffentlicher Freitext (sieht der Spieler), optional.
  reason TEXT,
  -- Interne Notiz (nie an Spieler).
  note TEXT,
  report_id TEXT,
  auto TEXT CHECK (auto IS NULL OR auto IN ('reports', 'spam')),
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  -- Rolle des Erstellers zum Zeitpunkt der Strafe (Rechte: Moderatoren ändern keine Admin-Strafen).
  created_role TEXT NOT NULL CHECK (created_role IN ('admin', 'moderator', 'system')),
  -- NULL = dauerhaft (bzw. bei automatischer Stummschaltung: bis zur Prüfung).
  expires_at INTEGER,
  lifted_at INTEGER,
  lifted_by TEXT,
  lift_reason TEXT,
  updated_at INTEGER NOT NULL,
  legacy_source TEXT CHECK (legacy_source IS NULL OR legacy_source IN ('chat_sanctions', 'bans')),
  legacy_id INTEGER,
  UNIQUE (legacy_source, legacy_id)
);
CREATE INDEX IF NOT EXISTS sanctions_uuid ON sanctions(uuid, kind);
CREATE INDEX IF NOT EXISTS sanctions_created ON sanctions(created_at);
CREATE INDEX IF NOT EXISTS sanctions_active ON sanctions(kind, lifted_at, expires_at);

-- Verlauf je Strafe: Verkürzen, Verlängern, Aufheben (wer, wann, warum).
CREATE TABLE IF NOT EXISTS sanction_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sanction_id INTEGER NOT NULL REFERENCES sanctions(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('shorten', 'extend', 'lift')),
  old_expires_at INTEGER,
  new_expires_at INTEGER,
  reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sanction_changes_sanction ON sanction_changes(sanction_id);

-- Einspruch: genau einer je Strafe.
CREATE TABLE IF NOT EXISTS sanction_appeals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sanction_id INTEGER NOT NULL UNIQUE REFERENCES sanctions(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL CHECK (length(uuid) = 32),
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'lifted', 'shortened', 'upheld')),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT,
  response TEXT,
  CHECK ((status = 'open') = (decided_at IS NULL))
);
CREATE INDEX IF NOT EXISTS sanction_appeals_status ON sanction_appeals(status, created_at);

-- Interne Moderations-Notizen zu einem Spieler (ohne FK: bleiben bei aktiver Strafe über die Löschung hinaus).
CREATE TABLE IF NOT EXISTS player_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL CHECK (length(uuid) = 32),
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS player_notes_uuid ON player_notes(uuid, at);

-- Namen, unter denen sich ein Konto bei TRS angemeldet hat.
CREATE TABLE IF NOT EXISTS name_history (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (uuid, name)
);
CREATE INDEX IF NOT EXISTS name_history_name ON name_history(name COLLATE NOCASE);
`)

  // Eingeschränkte Sitzungen: `appeal` = gesperrtes Konto, darf nur die eigenen Strafen sehen und Einspruch einlegen.
  if (!hasColumn(db, 'sessions', 'scope')) {
    db.exec("ALTER TABLE sessions ADD COLUMN scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'appeal'))")
  }

  if (hasTable(db, 'chat_sanctions')) {
    // Verwarnungen galten 90 Tage (GET /v1/me/moderation) → Ende = Zeitpunkt + 90 Tage.
    db.exec(`
INSERT OR IGNORE INTO sanctions (uuid, kind, reason_code, reason, note, report_id, auto, created_at, created_by, created_role,
  expires_at, lifted_at, lifted_by, lift_reason, updated_at, legacy_source, legacy_id)
SELECT uuid,
  CASE kind WHEN 'warn' THEN 'warn' ELSE 'chat_mute' END,
  CASE auto WHEN 'spam' THEN 'auto_spam' WHEN 'reports' THEN 'auto_reports' ELSE 'legacy' END,
  reason, NULL, report_id, auto, created_at, created_by, CASE created_by WHEN 'system' THEN 'system' ELSE 'admin' END,
  CASE kind WHEN 'warn' THEN created_at + 7776000000 ELSE expires_at END,
  lifted_at, lifted_by, NULL, COALESCE(lifted_at, created_at), 'chat_sanctions', id
FROM chat_sanctions;
DROP TABLE chat_sanctions;
`)
  }
  if (hasTable(db, 'bans')) {
    db.exec(`
INSERT OR IGNORE INTO sanctions (uuid, kind, reason_code, reason, note, report_id, auto, created_at, created_by, created_role,
  expires_at, lifted_at, lifted_by, lift_reason, updated_at, legacy_source, legacy_id)
SELECT uuid, 'account_ban', 'legacy', reason, NULL, NULL, NULL, banned_at, banned_by, 'admin', NULL, NULL, NULL, NULL, banned_at, 'bans', rowid
FROM bans;
DROP TABLE bans;
`)
  }
  db.exec('INSERT OR IGNORE INTO name_history (uuid, name, first_seen, last_seen) SELECT uuid, name, created_at, last_login_at FROM users')
}

/** Migration 12 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateTeamV3(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS team_roles (
  id TEXT PRIMARY KEY,
  -- NULL bei festen Rollen = übersetzter Standardname.
  name TEXT,
  color TEXT NOT NULL,
  rank INTEGER NOT NULL UNIQUE CHECK (rank BETWEEN 1 AND 1000),
  -- JSON-Liste der Rechte (shared/team.ts).
  permissions TEXT NOT NULL,
  -- Höchstdauer befristeter Strafen in Minuten, NULL = unbegrenzt.
  max_sanction_minutes INTEGER,
  builtin INTEGER NOT NULL DEFAULT 0,
  public INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Mehrere Rollen je Mitglied; die ranghöchste ist die Hauptrolle.
CREATE TABLE IF NOT EXISTS team_members (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES team_roles(id) ON DELETE CASCADE,
  granted_at INTEGER NOT NULL,
  granted_by TEXT NOT NULL,
  note TEXT,
  PRIMARY KEY (uuid, role_id)
);
CREATE INDEX IF NOT EXISTS team_members_role ON team_members(role_id);

-- Stellenausschreibungen: Texte + Formular als JSON (je Sprache), verknüpfte Rolle optional.
CREATE TABLE IF NOT EXISTS team_jobs (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 48),
  status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'closed')),
  role_id TEXT REFERENCES team_roles(id) ON DELETE SET NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  cooldown_days INTEGER NOT NULL DEFAULT 30 CHECK (cooldown_days BETWEEN 0 AND 365),
  texts TEXT NOT NULL,
  form TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Bewerbungen. Löschen des Kontos löscht sie (CASCADE). retain_until = Löschfrist (s. applications.ts).
CREATE TABLE IF NOT EXISTS team_applications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES team_jobs(id) ON DELETE RESTRICT,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  discord TEXT NOT NULL,
  age_group TEXT NOT NULL CHECK (age_group IN ('under14', '14-15', '16-17', '18+')),
  -- JSON: Antworten + Formular zum Zeitpunkt der Bewerbung (spätere Änderungen an der Stelle ändern nichts).
  answers TEXT NOT NULL,
  form TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'de', 'es')),
  status TEXT NOT NULL CHECK (status IN ('new', 'review', 'interview', 'accepted', 'rejected', 'withdrawn')),
  response TEXT,
  role_granted TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT,
  retain_until INTEGER
);
CREATE INDEX IF NOT EXISTS team_applications_uuid ON team_applications(uuid, job_id);
CREATE INDEX IF NOT EXISTS team_applications_status ON team_applications(status, created_at);
-- Höchstens EINE offene Bewerbung je Stelle und Konto.
CREATE UNIQUE INDEX IF NOT EXISTS team_applications_open ON team_applications(job_id, uuid) WHERE status IN ('new', 'review', 'interview');

-- Abstimmung im Team: je Mitglied eine Stimme (+1/-1) mit Kommentar.
CREATE TABLE IF NOT EXISTS team_application_votes (
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL,
  vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
  comment TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (application_id, uuid)
);

-- Interne Notizen + Verlauf (Statuswechsel, Stimmen, Rolle) je Bewerbung.
CREATE TABLE IF NOT EXISTS team_application_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS team_application_notes_app ON team_application_notes(application_id, at);

CREATE TABLE IF NOT EXISTS team_application_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id TEXT NOT NULL REFERENCES team_applications(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS team_application_history_app ON team_application_history(application_id, at);
`)

  // Feste Rollen (fehlende anlegen, Anpassungen bleiben).
  const now = Date.now()
  for (const r of BUILTIN_ROLES) {
    if (db.prepare('SELECT 1 AS x FROM team_roles WHERE id = ?').get(r.id)) continue
    let rank = r.rank
    while (rank > 1 && db.prepare('SELECT 1 AS x FROM team_roles WHERE rank = ?').get(rank)) rank--
    db.prepare(
      `INSERT INTO team_roles (id, name, color, rank, permissions, max_sanction_minutes, builtin, public, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, 1, 1, ?, ?)`,
    ).run(r.id, r.color, rank, JSON.stringify(r.permissions), r.maxSanctionMinutes, now, now)
  }

  // staff_roles (admin/moderator) → Rollen „admin“ bzw. „moderator“, verlustfrei (Zeitpunkt, Vergeber, Notiz).
  if (hasTable(db, 'staff_roles')) {
    db.exec(`
INSERT OR IGNORE INTO team_members (uuid, role_id, granted_at, granted_by, note)
SELECT uuid, CASE role WHEN 'admin' THEN 'admin' ELSE 'moderator' END, granted_at, granted_by, note FROM staff_roles;
DROP TABLE staff_roles;
`)
  }

  // Rang des Erstellers je Strafe (Rang-Regel beim Ändern). Altdaten: admin 900, moderator 500, system 0.
  if (!hasColumn(db, 'sanctions', 'created_rank')) db.exec('ALTER TABLE sanctions ADD COLUMN created_rank INTEGER')
  db.exec("UPDATE sanctions SET created_rank = CASE created_role WHEN 'admin' THEN 900 WHEN 'moderator' THEN 500 ELSE 0 END WHERE created_rank IS NULL")

  // Website-Login nur noch über Microsoft: Codes weg, alte (Team-)Sitzungen enden.
  db.exec('DROP TABLE IF EXISTS web_logins')
  db.exec('DELETE FROM web_sessions')
}

/** Migration 14 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateCircuits(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS circuits (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 48),
  rev INTEGER NOT NULL CHECK (rev >= 1),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'hidden')),
  category TEXT NOT NULL,
  difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 3),
  -- Wirksame Versionen (höchste aus since und Blöcken) bzw. until.
  min_version TEXT,
  max_version TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  -- Schaltung im Client-Format (JSON, geprüft, ohne rev/author).
  data TEXT NOT NULL,
  -- SHA-256 des kanonischen Inhalts (Duplikat-Erkennung).
  content_hash TEXT NOT NULL,
  -- Ersteller bei angenommenen Einreichungen; NULL = Team.
  author_uuid TEXT,
  author_name TEXT,
  source TEXT NOT NULL CHECK (source IN ('seed', 'team', 'submission')),
  -- Prüfsumme der Seed-Datei (nur source = seed); edited = 1 nach Änderung im Team-Bereich → Seed lässt sie in Ruhe.
  seed_hash TEXT,
  edited INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS circuits_status ON circuits(status, sort, id);
CREATE INDEX IF NOT EXISTS circuits_hash ON circuits(content_hash);
CREATE INDEX IF NOT EXISTS circuits_author ON circuits(author_uuid);

CREATE TABLE IF NOT EXISTS circuit_tombstones (
  id TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL,
  deleted_by TEXT NOT NULL
);

-- Einreichungen. Konto gelöscht → Einreichungen weg (CASCADE); Löschfrist nach der Entscheidung s. circuits.ts.
CREATE TABLE IF NOT EXISTS circuit_submissions (
  id TEXT PRIMARY KEY,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  -- Spielername bei der Einreichung.
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en', 'de', 'es')),
  data TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  source_format TEXT NOT NULL CHECK (source_format IN ('json', 'litematic', 'schem', 'nbt')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT,
  circuit_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS circuit_submissions_uuid ON circuit_submissions(uuid, created_at);
CREATE INDEX IF NOT EXISTS circuit_submissions_status ON circuit_submissions(status, created_at);
CREATE INDEX IF NOT EXISTS circuit_submissions_hash ON circuit_submissions(content_hash);
`)

  // Recht circuits.manage für die Standardrollen ergänzen (Anpassungen der Admins bleiben erhalten).
  if (hasTable(db, 'team_roles')) {
    for (const id of ['owner', 'admin', 'senior_moderator', 'content']) {
      const row = db.prepare('SELECT permissions FROM team_roles WHERE id = ? AND builtin = 1').get(id) as { permissions: string } | undefined
      if (!row) continue
      let perms: string[] = []
      try {
        const parsed = JSON.parse(row.permissions) as unknown
        if (Array.isArray(parsed)) perms = parsed.filter((p): p is string => typeof p === 'string')
      } catch {
        perms = []
      }
      if (perms.includes('circuits.manage')) continue
      perms.push('circuits.manage')
      db.prepare('UPDATE team_roles SET permissions = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(perms), Date.now(), id)
    }
  }

  // Meldungen: Art `circuit` + Spalte circuit_id.
  if (hasTable(db, 'chat_reports') && !hasColumn(db, 'chat_reports', 'circuit_id')) {
    db.exec(`
CREATE TABLE chat_reports_v14 (
  id TEXT PRIMARY KEY,
  reporter_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  target_uuid TEXT CHECK (target_uuid IS NULL OR length(target_uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'image', 'player', 'group', 'share', 'circuit')),
  conversation_id TEXT,
  message_id TEXT,
  attachment_id TEXT,
  share_id TEXT,
  circuit_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other')),
  note BLOB,
  evidence BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('actioned', 'dismissed')),
  low_trust INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  evidence_purged_at INTEGER,
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);
INSERT INTO chat_reports_v14 (id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, circuit_id, reason,
  note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at)
SELECT id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, NULL, reason,
  note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at
FROM chat_reports;

CREATE TABLE chat_report_notes_v14 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES chat_reports_v14(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text BLOB NOT NULL
);
INSERT INTO chat_report_notes_v14 (id, report_id, at, actor, text) SELECT id, report_id, at, actor, text FROM chat_report_notes;

CREATE TABLE chat_evidence_files_v14 (
  report_id TEXT NOT NULL REFERENCES chat_reports_v14(id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  key_id TEXT NOT NULL,
  PRIMARY KEY (report_id, attachment_id)
);
INSERT INTO chat_evidence_files_v14 (report_id, attachment_id, mime, width, height, bytes, key_id)
SELECT report_id, attachment_id, mime, width, height, bytes, key_id FROM chat_evidence_files;

DROP TABLE chat_evidence_files;
DROP TABLE chat_report_notes;
DROP TABLE chat_reports;
ALTER TABLE chat_reports_v14 RENAME TO chat_reports;
ALTER TABLE chat_report_notes_v14 RENAME TO chat_report_notes;
ALTER TABLE chat_evidence_files_v14 RENAME TO chat_evidence_files;
CREATE INDEX chat_reports_status ON chat_reports(status, created_at);
CREATE INDEX chat_reports_target ON chat_reports(target_uuid, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports(reporter_uuid, status);
CREATE INDEX chat_reports_share ON chat_reports(share_id);
CREATE INDEX chat_reports_circuit ON chat_reports(circuit_id);
CREATE INDEX chat_report_notes_report ON chat_report_notes(report_id);
`)
  }
}

/** Migration 15 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateTeamPage(db: DatabaseSync): void {
  if (!hasColumn(db, 'users', 'skin_url')) db.exec('ALTER TABLE users ADD COLUMN skin_url TEXT')
  if (!hasColumn(db, 'users', 'skin_model')) db.exec("ALTER TABLE users ADD COLUMN skin_model TEXT CHECK (skin_model IS NULL OR skin_model IN ('classic', 'slim'))")
  if (!hasColumn(db, 'users', 'skin_at')) db.exec('ALTER TABLE users ADD COLUMN skin_at INTEGER')
  db.exec(`
-- Öffentliche Team-Seite: nur wer hier steht, wird gezeigt. role_id = Gruppe (NULL, wenn die Rolle gelöscht wurde).
CREATE TABLE IF NOT EXISTS team_page_members (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  role_id TEXT REFERENCES team_roles(id) ON DELETE SET NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  -- {"en": "...", "de": "...", "es": "..."}
  titles TEXT NOT NULL DEFAULT '{}',
  discord TEXT,
  -- [{"label": "...", "url": "https://..."}]
  links TEXT NOT NULL DEFAULT '[]',
  added_at INTEGER NOT NULL,
  added_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS team_page_members_role ON team_page_members(role_id, sort);
`)
  // Recht team.page für Owner/Admin ergänzen (angepasste Rechte bleiben erhalten).
  if (hasTable(db, 'team_roles')) {
    for (const id of ['owner', 'admin']) {
      const row = db.prepare('SELECT permissions FROM team_roles WHERE id = ? AND builtin = 1').get(id) as { permissions: string } | undefined
      if (!row) continue
      let perms: string[] = []
      try {
        const parsed = JSON.parse(row.permissions) as unknown
        if (Array.isArray(parsed)) perms = parsed.filter((p): p is string => typeof p === 'string')
      } catch {
        perms = []
      }
      if (perms.includes('team.page')) continue
      perms.push('team.page')
      db.prepare('UPDATE team_roles SET permissions = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(perms), Date.now(), id)
    }
  }
}

/** Migration 16 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateSharedPacks(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS shared_packs (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  -- 8 Zeichen Crockford-Base32, angezeigt als TRS-XXXX-XXXX.
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 8),
  owner_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  name TEXT NOT NULL,
  summary TEXT,
  pack_version TEXT NOT NULL,
  mc_version TEXT NOT NULL,
  loader TEXT NOT NULL CHECK (loader IN ('vanilla', 'forge', 'neoforge', 'fabric', 'quilt')),
  loader_version TEXT,
  index_files INTEGER NOT NULL,
  own_jars INTEGER NOT NULL,
  other_files INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  duration TEXT NOT NULL CHECK (duration IN ('1d', '7d', '30d', 'forever')),
  installs INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS shared_packs_owner ON shared_packs(owner_uuid, updated_at);
CREATE INDEX IF NOT EXISTS shared_packs_expires ON shared_packs(expires_at);

CREATE TABLE IF NOT EXISTS shared_pack_recipients (
  pack_id TEXT NOT NULL REFERENCES shared_packs(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  from_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  dismissed_at INTEGER,
  PRIMARY KEY (pack_id, uuid)
);
CREATE INDEX IF NOT EXISTS shared_pack_recipients_uuid ON shared_pack_recipients(uuid, created_at);

CREATE TABLE IF NOT EXISTS shared_pack_uploads (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shared_pack_uploads_uuid ON shared_pack_uploads(uuid, at);
`)

  // Meldungen: Art `pack` + Spalte pack_id.
  if (hasTable(db, 'chat_reports') && !hasColumn(db, 'chat_reports', 'pack_id')) {
    db.exec(`
CREATE TABLE chat_reports_v16 (
  id TEXT PRIMARY KEY,
  reporter_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  target_uuid TEXT CHECK (target_uuid IS NULL OR length(target_uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'image', 'player', 'group', 'share', 'circuit', 'pack')),
  conversation_id TEXT,
  message_id TEXT,
  attachment_id TEXT,
  share_id TEXT,
  circuit_id TEXT,
  pack_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other')),
  note BLOB,
  evidence BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('actioned', 'dismissed')),
  low_trust INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  evidence_purged_at INTEGER,
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);
INSERT INTO chat_reports_v16 (id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, circuit_id, pack_id,
  reason, note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at)
SELECT id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, circuit_id, NULL,
  reason, note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by, evidence_purged_at
FROM chat_reports;

CREATE TABLE chat_report_notes_v16 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES chat_reports_v16(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text BLOB NOT NULL
);
INSERT INTO chat_report_notes_v16 (id, report_id, at, actor, text) SELECT id, report_id, at, actor, text FROM chat_report_notes;

CREATE TABLE chat_evidence_files_v16 (
  report_id TEXT NOT NULL REFERENCES chat_reports_v16(id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  key_id TEXT NOT NULL,
  PRIMARY KEY (report_id, attachment_id)
);
INSERT INTO chat_evidence_files_v16 (report_id, attachment_id, mime, width, height, bytes, key_id)
SELECT report_id, attachment_id, mime, width, height, bytes, key_id FROM chat_evidence_files;

DROP TABLE chat_evidence_files;
DROP TABLE chat_report_notes;
DROP TABLE chat_reports;
ALTER TABLE chat_reports_v16 RENAME TO chat_reports;
ALTER TABLE chat_report_notes_v16 RENAME TO chat_report_notes;
ALTER TABLE chat_evidence_files_v16 RENAME TO chat_evidence_files;
CREATE INDEX chat_reports_status ON chat_reports(status, created_at);
CREATE INDEX chat_reports_target ON chat_reports(target_uuid, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports(reporter_uuid, status);
CREATE INDEX chat_reports_share ON chat_reports(share_id);
CREATE INDEX chat_reports_circuit ON chat_reports(circuit_id);
CREATE INDEX chat_reports_pack ON chat_reports(pack_id);
CREATE INDEX chat_report_notes_report ON chat_report_notes(report_id);
`)
  }
}

/** Standardrollen um Rechte ergänzen (angepasste Rechte bleiben erhalten, fehlende Rollen werden übersprungen). */
function grantBuiltin(db: DatabaseSync, grants: Record<string, string[]>): void {
  if (!hasTable(db, 'team_roles')) return
  for (const [id, add] of Object.entries(grants)) {
    const row = db.prepare('SELECT permissions FROM team_roles WHERE id = ? AND builtin = 1').get(id) as { permissions: string } | undefined
    if (!row) continue
    let perms: string[] = []
    try {
      const parsed = JSON.parse(row.permissions) as unknown
      if (Array.isArray(parsed)) perms = parsed.filter((p): p is string => typeof p === 'string')
    } catch {
      perms = []
    }
    const missing = add.filter((p) => !perms.includes(p))
    if (missing.length === 0) continue
    db.prepare('UPDATE team_roles SET permissions = ?, updated_at = ? WHERE id = ?').run(JSON.stringify([...perms, ...missing]), Date.now(), id)
  }
}

/** Migration 17 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateIssues(db: DatabaseSync): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS issues (
  -- Öffentliche Nummer (#57).
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('bug', 'feature')),
  area TEXT NOT NULL CHECK (area IN ('launcher', 'client', 'website')),
  status TEXT NOT NULL CHECK (status IN ('open', 'planned', 'in_progress', 'in_review', 'done', 'rejected', 'duplicate')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  -- NULL = Konto gelöscht.
  author_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  -- Ersteller war beim Anlegen im Team (Abzeichen).
  author_team INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('web', 'client')),
  -- JSON {modVersion, mcVersion, loader, mods} (öffentlich); das Log extra (nur Team + Ersteller).
  meta TEXT,
  log TEXT,
  priority TEXT CHECK (priority IS NULL OR priority IN ('low', 'medium', 'high', 'critical')),
  assignee_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  fixed_in TEXT,
  duplicate_of INTEGER REFERENCES issues(id) ON DELETE SET NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  up INTEGER NOT NULL DEFAULT 0,
  down INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  edited_at INTEGER,
  activity_at INTEGER NOT NULL,
  closed_at INTEGER,
  deleted_at INTEGER,
  deleted_by TEXT,
  deleted_reason TEXT
);
CREATE INDEX IF NOT EXISTS issues_score ON issues(deleted_at, score DESC, id DESC);
CREATE INDEX IF NOT EXISTS issues_created ON issues(deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS issues_activity ON issues(deleted_at, activity_at DESC);
CREATE INDEX IF NOT EXISTS issues_status ON issues(status, closed_at);
CREATE INDEX IF NOT EXISTS issues_author ON issues(author_uuid, created_at);
CREATE INDEX IF NOT EXISTS issues_assignee ON issues(assignee_uuid);

-- Je Konto eine Stimme (+1/-1), änderbar.
CREATE TABLE IF NOT EXISTS issue_votes (
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
  at INTEGER NOT NULL,
  PRIMARY KEY (issue_id, uuid)
);
CREATE INDEX IF NOT EXISTS issue_votes_uuid ON issue_votes(uuid);

CREATE TABLE IF NOT EXISTS issue_follows (
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  PRIMARY KEY (issue_id, uuid)
);
CREATE INDEX IF NOT EXISTS issue_follows_uuid ON issue_follows(uuid, at);

CREATE TABLE IF NOT EXISTS issue_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  team INTEGER NOT NULL DEFAULT 0,
  -- NULL = gelöscht (Platzhalter bleibt).
  body TEXT,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER,
  deleted_by TEXT CHECK (deleted_by IS NULL OR deleted_by IN ('author', 'team'))
);
CREATE INDEX IF NOT EXISTS issue_comments_issue ON issue_comments(issue_id, id);
CREATE INDEX IF NOT EXISTS issue_comments_author ON issue_comments(author_uuid);

-- Hochgeladene Bilder: erst lose (issue_id NULL, 1 h gültig), dann an Issue bzw. Kommentar gebunden.
CREATE TABLE IF NOT EXISTS issue_uploads (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  owner_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  issue_id INTEGER REFERENCES issues(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES issue_comments(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  thumb_mime TEXT NOT NULL CHECK (thumb_mime IN ('image/png', 'image/jpeg')),
  thumb_width INTEGER NOT NULL,
  thumb_height INTEGER NOT NULL,
  thumb_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS issue_uploads_issue ON issue_uploads(issue_id, comment_id, sort);
CREATE INDEX IF NOT EXISTS issue_uploads_owner ON issue_uploads(owner_uuid, created_at);

CREATE TABLE IF NOT EXISTS issue_tags (
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (issue_id, tag)
);
CREATE INDEX IF NOT EXISTS issue_tags_tag ON issue_tags(tag);

-- Interne Notizen des Teams (nie öffentlich).
CREATE TABLE IF NOT EXISTS issue_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS issue_notes_issue ON issue_notes(issue_id, at);

-- Öffentlicher Verlauf (Status, Zuständig, Priorität, „Erledigt in“, Zusammenführen …).
CREATE TABLE IF NOT EXISTS issue_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  from_value TEXT,
  to_value TEXT
);
CREATE INDEX IF NOT EXISTS issue_history_issue ON issue_history(issue_id, at);

-- Tagesgrenzen (bleiben beim Löschen, nach 24 h weg).
CREATE TABLE IF NOT EXISTS issue_actions (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'comment', 'upload')),
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS issue_actions_uuid ON issue_actions(uuid, kind, at);
`)

  grantBuiltin(db, {
    owner: ['issues.manage', 'issues.moderate'],
    admin: ['issues.manage', 'issues.moderate'],
    senior_moderator: ['issues.manage', 'issues.moderate'],
    moderator: ['issues.moderate'],
    supporter: ['issues.manage'],
  })

  // Meldungen: Arten `issue` + `issue_comment`, Spalten issue_id + issue_comment_id.
  if (hasTable(db, 'chat_reports') && !hasColumn(db, 'chat_reports', 'issue_id')) {
    db.exec(`
CREATE TABLE chat_reports_v17 (
  id TEXT PRIMARY KEY,
  reporter_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  target_uuid TEXT CHECK (target_uuid IS NULL OR length(target_uuid) = 32),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'image', 'player', 'group', 'share', 'circuit', 'pack', 'issue', 'issue_comment')),
  conversation_id TEXT,
  message_id TEXT,
  attachment_id TEXT,
  share_id TEXT,
  circuit_id TEXT,
  pack_id TEXT,
  issue_id INTEGER,
  issue_comment_id INTEGER,
  reason TEXT NOT NULL CHECK (reason IN ('insult_hate', 'spam', 'inappropriate', 'scam_phishing', 'harassment', 'other')),
  note BLOB,
  evidence BLOB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('actioned', 'dismissed')),
  low_trust INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  evidence_purged_at INTEGER,
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);
INSERT INTO chat_reports_v17 (id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, circuit_id, pack_id,
  issue_id, issue_comment_id, reason, note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by,
  evidence_purged_at)
SELECT id, reporter_uuid, target_uuid, kind, conversation_id, message_id, attachment_id, share_id, circuit_id, pack_id,
  NULL, NULL, reason, note, evidence, status, outcome, low_trust, assigned_to, created_at, updated_at, resolved_at, resolved_by,
  evidence_purged_at
FROM chat_reports;

CREATE TABLE chat_report_notes_v17 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL REFERENCES chat_reports_v17(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  text BLOB NOT NULL
);
INSERT INTO chat_report_notes_v17 (id, report_id, at, actor, text) SELECT id, report_id, at, actor, text FROM chat_report_notes;

CREATE TABLE chat_evidence_files_v17 (
  report_id TEXT NOT NULL REFERENCES chat_reports_v17(id) ON DELETE CASCADE,
  attachment_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  key_id TEXT NOT NULL,
  PRIMARY KEY (report_id, attachment_id)
);
INSERT INTO chat_evidence_files_v17 (report_id, attachment_id, mime, width, height, bytes, key_id)
SELECT report_id, attachment_id, mime, width, height, bytes, key_id FROM chat_evidence_files;

DROP TABLE chat_evidence_files;
DROP TABLE chat_report_notes;
DROP TABLE chat_reports;
ALTER TABLE chat_reports_v17 RENAME TO chat_reports;
ALTER TABLE chat_report_notes_v17 RENAME TO chat_report_notes;
ALTER TABLE chat_evidence_files_v17 RENAME TO chat_evidence_files;
CREATE INDEX chat_reports_status ON chat_reports(status, created_at);
CREATE INDEX chat_reports_target ON chat_reports(target_uuid, created_at);
CREATE INDEX chat_reports_reporter ON chat_reports(reporter_uuid, status);
CREATE INDEX chat_reports_share ON chat_reports(share_id);
CREATE INDEX chat_reports_circuit ON chat_reports(circuit_id);
CREATE INDEX chat_reports_pack ON chat_reports(pack_id);
CREATE INDEX chat_reports_issue ON chat_reports(issue_id);
CREATE INDEX chat_reports_issue_comment ON chat_reports(issue_comment_id);
CREATE INDEX chat_report_notes_report ON chat_report_notes(report_id);
`)
  }
}

/** Migration 18 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateLauncherLoginBlog(db: DatabaseSync): void {
  db.exec(`
-- Anmelde-Anfragen der Website an den TRS Launcher (§29). Gespeichert werden nur Hashes von Link-Token und
-- Browser-Wert; die Zeile verschwindet nach dem Einlösen bzw. kurz nach dem Ablauf.
CREATE TABLE IF NOT EXISTS launcher_logins (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  token_hash TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 6),
  browser_hash TEXT NOT NULL,
  -- grobe Angabe wie „Firefox · Windows“ (nie der ganze User-Agent)
  browser TEXT,
  return_to TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  uuid TEXT REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  decided_at INTEGER,
  CHECK ((status = 'approved') = (uuid IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS launcher_logins_expires ON launcher_logins(expires_at);
CREATE INDEX IF NOT EXISTS launcher_logins_browser ON launcher_logins(browser_hash);

-- Blog-Beiträge (News). texts = {"en": {"title", "summary", "body"}, "de": {…}, "es": {…}} (Englisch Pflicht zum
-- Veröffentlichen). status 'published' mit publish_at in der Zukunft = geplant.
CREATE TABLE IF NOT EXISTS blog_posts (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 80),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  publish_at INTEGER,
  texts TEXT NOT NULL DEFAULT '{}',
  cover_id TEXT,
  author_uuid TEXT REFERENCES users(uuid) ON DELETE SET NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  CHECK (status = 'draft' OR publish_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS blog_posts_public ON blog_posts(status, publish_at);

-- Bilder der Beiträge (neu kodiert, öffentlich, sobald der Beitrag öffentlich ist).
CREATE TABLE IF NOT EXISTS blog_media (
  id TEXT PRIMARY KEY CHECK (length(id) = 22),
  post_id TEXT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  thumb_mime TEXT NOT NULL CHECK (thumb_mime IN ('image/png', 'image/jpeg')),
  thumb_width INTEGER NOT NULL,
  thumb_height INTEGER NOT NULL,
  thumb_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  uploaded_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS blog_media_post ON blog_media(post_id, created_at);
`)
  grantBuiltin(db, { owner: ['blog.write', 'blog.publish'], admin: ['blog.write', 'blog.publish'], content: ['blog.write'] })
}

/** Migration 25 (siehe oben). Exportiert für den Idempotenz-Test. */
export function migrateCreators(db: DatabaseSync): void {
  db.exec(`
-- Creator (§35.1). Die Zeile bleibt bei Entzug/Sperre (state + reason), damit Fans, Statistik und Sperre erhalten bleiben.
CREATE TABLE IF NOT EXISTS creators (
  uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('starter', 'partner', 'top')),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'revoked', 'banned')),
  reason TEXT,
  -- JSON: [{platform, url, followers}]
  channels TEXT NOT NULL DEFAULT '[]',
  -- aktuelles freigegebenes Fan-Symbol (creator_symbols.id) bzw. aktueller Fan-Umhang
  symbol_id INTEGER,
  fan_cape_id TEXT REFERENCES capes(id) ON DELETE SET NULL,
  -- höchster je erreichter Meilenstein (sinkt nie)
  milestone TEXT CHECK (milestone IS NULL OR milestone IN ('bronze', 'silver', 'gold', 'diamond')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS creators_state ON creators(state);

-- Creator-Codes: öffentlich, groß geschrieben, eindeutig. Genau ein Haupt-Code je Creator.
CREATE TABLE IF NOT EXISTS creator_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 5 AND 20),
  kind TEXT NOT NULL CHECK (kind IN ('main', 'extra')),
  uses INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses >= 1),
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS creator_codes_main ON creator_codes(creator_uuid) WHERE kind = 'main';
CREATE INDEX IF NOT EXISTS creator_codes_creator ON creator_codes(creator_uuid);

-- Einlösungen: je Fan und Code höchstens eine (zählt einmal).
CREATE TABLE IF NOT EXISTS creator_code_redemptions (
  code_id INTEGER NOT NULL REFERENCES creator_codes(id) ON DELETE CASCADE,
  fan_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  redeemed_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, fan_uuid)
);
CREATE INDEX IF NOT EXISTS creator_code_redemptions_fan ON creator_code_redemptions(fan_uuid);

-- Unterstützung: ein Creator je Fan (creator_uuid NULL = beendet). last_* = zuletzt BEGONNENE Unterstützung (30-Tage-Regel).
CREATE TABLE IF NOT EXISTS creator_supports (
  fan_uuid TEXT PRIMARY KEY REFERENCES users(uuid) ON DELETE CASCADE,
  creator_uuid TEXT REFERENCES creators(uuid) ON DELETE SET NULL,
  last_creator_uuid TEXT,
  last_started_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS creator_supports_creator ON creator_supports(creator_uuid);

CREATE TABLE IF NOT EXISTS creator_blocks (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  creator_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, creator_uuid)
);

-- Fan-Symbole (senkrechter Streifen, je Frame size×size). Freigegebene bleiben (auch frühere) – die URLs sind unveränderlich.
CREATE TABLE IF NOT EXISTS creator_symbols (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  size INTEGER NOT NULL CHECK (size BETWEEN 16 AND 64),
  frames INTEGER NOT NULL CHECK (frames BETWEEN 1 AND 8),
  frame_ms INTEGER NOT NULL CHECK (frame_ms BETWEEN 50 AND 1000),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT
);
CREATE INDEX IF NOT EXISTS creator_symbols_creator ON creator_symbols(creator_uuid, status);
CREATE INDEX IF NOT EXISTS creator_symbols_sha ON creator_symbols(sha256);
CREATE INDEX IF NOT EXISTS creator_symbols_status ON creator_symbols(status, created_at);

-- Anfragen an das Team (Stufen-Aufstieg, Team-Umhang). data = JSON mit den Feldern der Anfrage.
CREATE TABLE IF NOT EXISTS creator_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('upgrade', 'team_cape')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined')),
  data TEXT NOT NULL DEFAULT '{}',
  reason TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS creator_requests_open ON creator_requests(creator_uuid, kind) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS creator_requests_status ON creator_requests(status, created_at);

-- Vorschau-Builds für Partner+ (nur Einträge mit Link + Prüfsumme, keine Dateien).
CREATE TABLE IF NOT EXISTS creator_previews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product TEXT NOT NULL CHECK (product IN ('launcher', 'client')),
  version TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  published_at INTEGER NOT NULL,
  created_by TEXT NOT NULL
);

-- Tageswerte je Creator (UTC-Tag YYYY-MM-DD): neue Fans, Einlösungen. Nur Zahlen, nie Namen.
CREATE TABLE IF NOT EXISTS creator_daily (
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  day TEXT NOT NULL CHECK (length(day) = 10),
  new_fans INTEGER NOT NULL DEFAULT 0,
  redemptions INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (creator_uuid, day)
);

-- Helfer-Konten (§35.9): nur Freunde, Einladung (pending) → angenommen (active). rights = JSON-Liste aus
-- stats/codes/uploads/packs. Löschen des Creators oder Helfers löscht die Zeile.
CREATE TABLE IF NOT EXISTS creator_helpers (
  creator_uuid TEXT NOT NULL REFERENCES creators(uuid) ON DELETE CASCADE,
  helper_uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  rights TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('pending', 'active')),
  created_at INTEGER NOT NULL,
  accepted_at INTEGER,
  PRIMARY KEY (creator_uuid, helper_uuid),
  CHECK (creator_uuid <> helper_uuid)
);
CREATE INDEX IF NOT EXISTS creator_helpers_helper ON creator_helpers(helper_uuid, status);
`)
  if (!hasColumn(db, 'users', 'show_fan_symbols')) db.exec('ALTER TABLE users ADD COLUMN show_fan_symbols INTEGER NOT NULL DEFAULT 1')
  if (hasTable(db, 'capes') && !hasColumn(db, 'capes', 'creator_uuid')) db.exec('ALTER TABLE capes ADD COLUMN creator_uuid TEXT')
  if (hasTable(db, 'capes')) db.exec('CREATE INDEX IF NOT EXISTS capes_creator ON capes(creator_uuid)')
  if (hasTable(db, 'team_jobs') && !hasColumn(db, 'team_jobs', 'purpose')) {
    db.exec("ALTER TABLE team_jobs ADD COLUMN purpose TEXT NOT NULL DEFAULT 'team' CHECK (purpose IN ('team', 'creator'))")
  }
  if (hasTable(db, 'shared_packs') && !hasColumn(db, 'shared_packs', 'creator_listed')) {
    db.exec('ALTER TABLE shared_packs ADD COLUMN creator_listed INTEGER NOT NULL DEFAULT 0')
  }
  // user_capes: Quelle `creator` erlauben (SQLite kann CHECKs nicht ändern; niemand verweist auf diese Tabelle).
  const sqlOf = (name: string) => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) as { sql: string } | undefined)?.sql ?? ''
  if (hasTable(db, 'user_capes') && !sqlOf('user_capes').includes("'creator'")) {
    db.exec(`
CREATE TABLE user_capes_v25 (
  uuid TEXT NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
  cape_id TEXT NOT NULL REFERENCES capes(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('code', 'admin', 'event', 'creator')),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uuid, cape_id)
);
INSERT INTO user_capes_v25 (uuid, cape_id, source, granted_at) SELECT uuid, cape_id, source, granted_at FROM user_capes;
DROP TABLE user_capes;
ALTER TABLE user_capes_v25 RENAME TO user_capes;
`)
  }
  if (hasTable(db, 'user_capes')) db.exec('CREATE INDEX IF NOT EXISTS user_capes_cape ON user_capes(cape_id)')
  grantBuiltin(db, {
    owner: ['creators.review', 'creators.manage'],
    admin: ['creators.review', 'creators.manage'],
    content: ['creators.review', 'creators.manage'],
    senior_moderator: ['creators.review'],
  })
}
