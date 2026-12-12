import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { migrate } from './migrations';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
export const employees=sqliteTable('employees',{id:integer('id').primaryKey({autoIncrement:true}),employeeNo:text('employee_no').notNull().unique(),fullName:text('full_name').notNull(),position:text('position').notNull(),site:text('site').notNull()});
export async function openDb(path:string) {
  const existing = existsSync(path);
  const raw = new Database(path);
  try {
    raw.pragma('foreign_keys=ON');
    const version=raw.pragma('user_version', {simple:true});
    if (existing && (version===0 || version===1 || version===2 || version===3 || version===4 || version===5)) {
      await raw.backup(path + '.before-v'+(version+1)+'-' + Date.now());
    }
    migrate(raw);
    raw.pragma('journal_mode=WAL');
    return {raw,db:drizzle(raw)};
  } catch (error) {
    raw.close();
    throw error;
  }
}
