import type Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'

let db: Database.Database

const SCHEMA_VERSION = 1

export function initDatabase(): void {
  // Require the native module lazily: the window can start loading the renderer
  // while the (slow) better-sqlite3 binding is still being initialized.
  const DatabaseCtor = require('better-sqlite3') as typeof import('better-sqlite3')
  const userDataPath = app.getPath('userData')
  const dbPath = join(userDataPath, 'todolist.db')

  db = new DatabaseCtor(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  createTables()
}

function createTables(): void {
  // Once the schema has been migrated, skip all the PRAGMA/migration checks
  // on subsequent launches.
  const currentVersion = db.pragma('user_version', { simple: true }) as number
  if (currentVersion >= SCHEMA_VERSION) return

  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sheets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      sheet_id INTEGER NOT NULL REFERENCES sheets(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS problems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      part_id INTEGER REFERENCES parts(id) ON DELETE CASCADE,
      sheet_id INTEGER REFERENCES sheets(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ui_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS operation_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `)

  const cols = db.prepare("PRAGMA table_info('sheets')").all() as any[]
  const fk = cols.find(c => c.name === 'folder_id')
  if (fk && fk.notnull) {
    db.pragma('foreign_keys = OFF')
    db.exec(`
      CREATE TABLE sheets_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        folder_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      INSERT INTO sheets_new SELECT * FROM sheets;
      DROP TABLE sheets;
      ALTER TABLE sheets_new RENAME TO sheets;
    `)
    db.pragma('foreign_keys = ON')
  }

  const descCols = db.prepare("PRAGMA table_info('sheets')").all() as any[]
  if (!descCols.find(c => c.name === 'description')) {
    db.exec("ALTER TABLE sheets ADD COLUMN description TEXT DEFAULT ''")
  }

  const fdescCols = db.prepare("PRAGMA table_info('folders')").all() as any[]
  if (!fdescCols.find(c => c.name === 'description')) {
    db.exec("ALTER TABLE folders ADD COLUMN description TEXT DEFAULT ''")
  }

  const pcols = db.prepare("PRAGMA table_info('problems')").all() as any[]
  if (!pcols.find(c => c.name === 'drag_order')) {
    db.exec("ALTER TABLE problems ADD COLUMN drag_order INTEGER DEFAULT 0")
    db.exec('UPDATE problems SET drag_order = sort_order')
  }

  const fcols = db.prepare("PRAGMA table_info('folders')").all() as any[]
  if (!fcols.find(c => c.name === 'drag_order')) {
    db.exec("ALTER TABLE folders ADD COLUMN drag_order INTEGER DEFAULT 0")
    db.exec('UPDATE folders SET drag_order = sort_order')
  }

  const scols = db.prepare("PRAGMA table_info('sheets')").all() as any[]
  if (!scols.find(c => c.name === 'drag_order')) {
    db.exec("ALTER TABLE sheets ADD COLUMN drag_order INTEGER DEFAULT 0")
    db.exec('UPDATE sheets SET drag_order = sort_order')
  }

  db.pragma(`user_version = ${SCHEMA_VERSION}`)
}

export function getDb(): Database.Database {
  return db
}
