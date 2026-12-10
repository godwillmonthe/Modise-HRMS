import { codes, examples, labels } from '../shared/documents';
import type Database from 'better-sqlite3';
export const docTables = [
  'doc_config',
  'doc_sequences',
  'doc_templates',
  'doc_signers',
  'doc_stamps',
  'doc_issued',
  'doc_drafts',
  'doc_history',
] as const;
export function migrateDocuments(raw: Database.Database) {
  raw.exec(`
 CREATE TABLE doc_config(id INTEGER PRIMARY KEY CHECK(id=1),prefix TEXT NOT NULL,recovery INTEGER NOT NULL);
 INSERT INTO doc_config VALUES(1,'BRJ/HR',0);
 CREATE TABLE doc_sequences(code TEXT NOT NULL,year INTEGER NOT NULL,next INTEGER NOT NULL CHECK(next>0),verified INTEGER NOT NULL,PRIMARY KEY(code,year));
 CREATE TABLE doc_templates(id INTEGER PRIMARY KEY,code TEXT NOT NULL,number INTEGER NOT NULL,name TEXT NOT NULL,description TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,effective TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0,created TEXT NOT NULL,creator INTEGER,modified TEXT NOT NULL,modifier INTEGER,UNIQUE(code,number));
 CREATE TABLE doc_signers(id INTEGER PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE doc_stamps(id INTEGER PRIMARY KEY,name TEXT NOT NULL,hash TEXT NOT NULL,content BLOB NOT NULL,active INTEGER NOT NULL,created TEXT NOT NULL);
 CREATE TABLE doc_issued(id INTEGER PRIMARY KEY,employee INTEGER NOT NULL REFERENCES employees(id),version INTEGER NOT NULL REFERENCES doc_templates(id),code TEXT NOT NULL,reference TEXT NOT NULL UNIQUE,year INTEGER NOT NULL,sequence INTEGER NOT NULL,date TEXT NOT NULL,stamp INTEGER REFERENCES doc_stamps(id),signer INTEGER NOT NULL REFERENCES doc_signers(id),snapshot TEXT NOT NULL,letterhead TEXT NOT NULL,hash TEXT NOT NULL,pdf BLOB NOT NULL,actor INTEGER NOT NULL REFERENCES users(id),created TEXT NOT NULL,replaces INTEGER UNIQUE REFERENCES doc_issued(id),UNIQUE(code,year,sequence));
 CREATE TRIGGER doc_issued_immutable BEFORE UPDATE ON doc_issued BEGIN SELECT RAISE(ABORT,'Issued snapshot is immutable'); END;
 CREATE TRIGGER doc_template_content BEFORE UPDATE OF code,number,name,subject,body,effective,description ON doc_templates BEGIN SELECT RAISE(ABORT,'Create a new template version'); END;
 CREATE TRIGGER doc_stamp_content BEFORE UPDATE OF content,hash ON doc_stamps BEGIN SELECT RAISE(ABORT,'Import a new stamp version'); END;
 CREATE INDEX doc_employee_date ON doc_issued(employee,date);
 CREATE TABLE doc_drafts(id INTEGER PRIMARY KEY AUTOINCREMENT,employee INTEGER NOT NULL REFERENCES employees(id),version INTEGER NOT NULL REFERENCES doc_templates(id),asOf TEXT NOT NULL,recipient TEXT NOT NULL,detail TEXT NOT NULL,leave INTEGER REFERENCES leave_requests(id),replaces INTEGER REFERENCES doc_issued(id),revision INTEGER NOT NULL,modified TEXT NOT NULL);
 CREATE TABLE doc_history(id INTEGER PRIMARY KEY,document INTEGER NOT NULL REFERENCES doc_issued(id),action TEXT NOT NULL,created TEXT NOT NULL,actor INTEGER NOT NULL REFERENCES users(id),reason TEXT NOT NULL);
 CREATE INDEX doc_history_lookup ON doc_history(document,id);
 `);
  const add = raw.prepare(
    "INSERT INTO doc_templates(code,number,name,description,subject,body,effective,created,modified) VALUES(?,1,?,'Example wording requiring HR approval',?,?,'1900-01-01',?,?)",
  );
  const now = new Date().toISOString();
  for (const code of codes)
    add.run(code, labels[code], labels[code], examples[code], now, now);
}
