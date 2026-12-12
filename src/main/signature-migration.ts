import type Database from 'better-sqlite3';

export function migrateSignatures(raw: Database.Database) {
  raw.exec(`
 CREATE TABLE doc_signatures(
  id INTEGER PRIMARY KEY, signer INTEGER NOT NULL REFERENCES doc_signers(id),
  version INTEGER NOT NULL CHECK(version>0), content BLOB NOT NULL,
  hash TEXT NOT NULL, format TEXT NOT NULL CHECK(format='PNG'),
  width INTEGER NOT NULL,height INTEGER NOT NULL,method TEXT NOT NULL,
  confirmed INTEGER NOT NULL CHECK(confirmed=1),evidence TEXT NOT NULL,
  actor INTEGER NOT NULL REFERENCES users(id),created TEXT NOT NULL,
  active INTEGER NOT NULL CHECK(active IN(0,1)), UNIQUE(signer,version));
 CREATE UNIQUE INDEX doc_current_signature ON doc_signatures(signer) WHERE active=1;
 CREATE TRIGGER doc_signature_retired BEFORE UPDATE OF active ON doc_signatures WHEN OLD.active=0 AND NEW.active=1 BEGIN SELECT RAISE(ABORT,'Enroll a new signature version'); END;
 CREATE TRIGGER doc_signature_immutable BEFORE UPDATE OF signer,version,content,hash,format,width,height,method,confirmed,evidence,actor,created ON doc_signatures BEGIN SELECT RAISE(ABORT,'Enroll a new signature version'); END;
 ALTER TABLE doc_templates ADD COLUMN signatureRule TEXT NOT NULL DEFAULT 'Forbidden' CHECK(signatureRule IN ('Required','Optional','Forbidden'));
 ALTER TABLE doc_templates ADD COLUMN stampRule TEXT NOT NULL DEFAULT 'Optional' CHECK(stampRule IN ('Required','Optional','Forbidden'));
 CREATE TRIGGER doc_template_marks BEFORE UPDATE OF signatureRule,stampRule ON doc_templates BEGIN SELECT RAISE(ABORT,'Create a new template version'); END;
 ALTER TABLE doc_issued ADD COLUMN signature INTEGER REFERENCES doc_signatures(id);
 `);
}
