import type Database from 'better-sqlite3';

export function migrateCorrections(db: Database.Database) {
  db.exec(`
 CREATE TABLE employment_revisions(id INTEGER PRIMARY KEY,employee INTEGER NOT NULL REFERENCES employees(id),kind TEXT NOT NULL,record INTEGER NOT NULL,previous TEXT NOT NULL,proposed TEXT NOT NULL,changes TEXT NOT NULL,reason TEXT NOT NULL,dependencies TEXT NOT NULL,reconciliation TEXT NOT NULL,actor INTEGER NOT NULL REFERENCES users(id),created TEXT NOT NULL);
 CREATE INDEX revision_employee ON employment_revisions(employee,id);
 ALTER TABLE doc_drafts ADD COLUMN sourceChanged INTEGER NOT NULL DEFAULT 0;
 CREATE TRIGGER draft_person_change AFTER UPDATE OF firstName,middleNames,surname,identityType,identityNumber,commencement ON personnel BEGIN UPDATE doc_drafts SET sourceChanged=1,revision=revision+1 WHERE employee=NEW.employee; END;
 CREATE TRIGGER draft_number_change AFTER UPDATE OF employee_no ON employees BEGIN UPDATE doc_drafts SET sourceChanged=1,revision=revision+1 WHERE employee=NEW.id; END;
 CREATE TRIGGER draft_assignment_change AFTER UPDATE ON assignments BEGIN UPDATE doc_drafts SET sourceChanged=1,revision=revision+1 WHERE employee=NEW.employee; END;
 CREATE TRIGGER draft_contract_change AFTER UPDATE ON contracts BEGIN UPDATE doc_drafts SET sourceChanged=1,revision=revision+1 WHERE employee=NEW.employee; END;
 CREATE TRIGGER draft_contract_add AFTER INSERT ON contracts BEGIN UPDATE doc_drafts SET sourceChanged=1,revision=revision+1 WHERE employee=NEW.employee; END;
 `);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO doc_templates(code,number,name,description,subject,body,effective,created,modified)
 SELECT 'EC',max(number)+1,'Employment confirmation with identification','Proposed wording requiring HR approval','Employment confirmation',?,'1900-01-01',?,? FROM doc_templates WHERE code='EC'`,
  ).run(
    'The personnel record for {{fullName}}, employee {{employeeNumber}}, records {{identityType}} number {{identityNumber}}. Employment commenced on {{commencement}}. As of {{referenceDate}}, the recorded position is {{position}} in {{department}} under a {{contractType}} contract.{{contractExpirySentence}}',
    now,
    now,
  );
}
