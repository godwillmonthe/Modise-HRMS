import {eq} from 'drizzle-orm';
import {drizzle} from 'drizzle-orm/better-sqlite3';
import {integer,sqliteTable,text} from 'drizzle-orm/sqlite-core';
import type Database from 'better-sqlite3';

const users=sqliteTable('users',{id:integer().primaryKey(),name:text().notNull(),username:text().notNull(),
  password:text().notNull(),acknowledged:integer().notNull()});
const settings=sqliteTable('settings',{id:integer().primaryKey(),value:text().notNull()});
const audit=sqliteTable('audit',{id:integer().primaryKey(),stamp:text().notNull(),actor:integer(),
  action:text().notNull(),entity:text().notNull(),target:integer(),outcome:text().notNull()});

export function repositories(raw:Database.Database){
  const db=drizzle(raw);
  return {
    administrator:()=>db.select().from(users).where(eq(users.id,1)).get(),
    preferences:()=>db.select().from(settings).where(eq(settings.id,1)).get(),
    savePreferences:(value:string)=>db.insert(settings).values({id:1,value})
      .onConflictDoUpdate({target:settings.id,set:{value}}).run(),
    append:(event:typeof audit.$inferInsert)=>db.insert(audit).values(event).run()
  };
}
