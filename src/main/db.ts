import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
export const employees=sqliteTable('employees',{id:integer('id').primaryKey({autoIncrement:true}),employeeNo:text('employee_no').notNull().unique(),fullName:text('full_name').notNull(),position:text('position').notNull(),site:text('site').notNull()});
export function openDb(path:string){const raw=new Database(path); raw.pragma('foreign_keys = ON'); raw.pragma('journal_mode = WAL'); raw.exec(`CREATE TABLE IF NOT EXISTS employees(id INTEGER PRIMARY KEY AUTOINCREMENT, employee_no TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL, position TEXT NOT NULL, site TEXT NOT NULL);`); return {raw,db:drizzle(raw)};}
