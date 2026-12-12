import {migrateSignatures} from './signature-migration';
import {migrateCorrections} from './correction-migration';
import {migrateDocuments} from './document-migration';
import {personnelMigration} from './personnel-migration';
import {leaveMigration} from './leave-migration';
import type Database from 'better-sqlite3';

export const migration = `
CREATE TABLE IF NOT EXISTS employees(id INTEGER PRIMARY KEY AUTOINCREMENT, employee_no TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL, position TEXT NOT NULL, site TEXT NOT NULL);
CREATE TABLE migrations(version INTEGER PRIMARY KEY, applied TEXT NOT NULL);
CREATE TABLE users(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, acknowledged INTEGER NOT NULL DEFAULT 0 CHECK(acknowledged IN (0,1)));
CREATE TABLE recovery(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
CREATE TABLE throttle(id INTEGER PRIMARY KEY CHECK(id=1), failures INTEGER NOT NULL, until_ms INTEGER NOT NULL);
CREATE TABLE audit(id INTEGER PRIMARY KEY, stamp TEXT NOT NULL, actor INTEGER, action TEXT NOT NULL, entity TEXT NOT NULL, target INTEGER, outcome TEXT NOT NULL, metadata TEXT NOT NULL DEFAULT '{}');
CREATE INDEX audit_filter ON audit(action,outcome,stamp);
CREATE INDEX audit_stamp ON audit(stamp);
CREATE TABLE backups(id TEXT PRIMARY KEY, created TEXT NOT NULL);
`;

export function migrate(raw: Database.Database) {
  raw.transaction(() => {
    const version = raw.pragma('user_version', { simple: true });
    if (![0,1,2,3,4,5,6].includes(Number(version))) throw new Error('Unsupported database version');
    if (version === 0) {
      raw.exec(migration);
      raw.prepare('INSERT INTO migrations VALUES(1,?)').run(new Date().toISOString());
    } else if (!raw.prepare('SELECT 1 FROM migrations WHERE version=1').get()) throw new Error('Incomplete migration history');
    if (Number(version) < 2) {
      raw.exec(personnelMigration);
      raw.prepare('INSERT INTO migrations VALUES(2,?)').run(new Date().toISOString());
      raw.pragma('user_version=2');
    } else if (!raw.prepare('SELECT 1 FROM migrations WHERE version=2').get()) throw new Error('Incomplete migration history');
    if(Number(version)<3){
      raw.exec(leaveMigration);
      raw.prepare('INSERT INTO migrations VALUES(3,?)').run(new Date().toISOString());
      raw.pragma('user_version=3');
    }else if(!raw.prepare('SELECT 1 FROM migrations WHERE version=3').get())throw new Error('Incomplete migration history');
    if(Number(version)<4){migrateDocuments(raw);raw.prepare('INSERT INTO migrations VALUES(4,?)').run(new Date().toISOString());raw.pragma('user_version=4');}
    else if(!raw.prepare('SELECT 1 FROM migrations WHERE version=4').get())throw new Error('Incomplete migration history');
    if(Number(version)<5){migrateCorrections(raw);raw.prepare('INSERT INTO migrations VALUES(5,?)').run(new Date().toISOString());raw.pragma('user_version=5');}
    else if(!raw.prepare('SELECT 1 FROM migrations WHERE version=5').get())throw new Error('Incomplete migration history');
    if(Number(version)<6){migrateSignatures(raw);raw.prepare('INSERT INTO migrations VALUES(6,?)').run(new Date().toISOString());raw.pragma('user_version=6');}
    else if(!raw.prepare('SELECT 1 FROM migrations WHERE version=6').get())throw new Error('Incomplete migration history');
  }).immediate();
}
