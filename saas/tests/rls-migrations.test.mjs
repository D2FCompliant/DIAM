import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';

const directory = new URL('../supabase/migrations/', import.meta.url);
const normativeMigration = '202611100001_normative_rubric_model.sql';
const fixMigration = '202612140001_normative_rls.sql';

function sqlStatements(file) {
  return readFileSync(new URL(file, directory), 'utf8').replace(/--[^\r\n]*/g, '');
}

function protectedTables(sql) {
  return [...sql.matchAll(/\balter\s+table\s+(?:only\s+)?"?public"?\s*\.\s*"?(diam_\w+)"?\s+enable\s+row\s+level\s+security\b/gi)]
    .map(match => match[1].toLowerCase());
}

function createdTables(sql) {
  return [...sql.matchAll(/\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?"?public"?\s*\.\s*"?(diam_\w+)"?/gi)]
    .map(match => match[1].toLowerCase());
}

test('the normative security migration protects every normative table and retains server access', () => {
  const tables = createdTables(sqlStatements(normativeMigration));
  assert.equal(tables.length, 5);
  const sql = sqlStatements(fixMigration);
  assert.deepEqual(protectedTables(sql).sort(), tables.sort());
  assert.match(sql, /alter function public\.diam_save_rubric_attestation\([^)]*\)\s+set search_path to pg_catalog, pg_temp;/i);

  for (const [pattern, purpose] of [
    [/revoke\s+all\s+privileges\s+on\s+table\s+([^;]+?)\s+from\s+public,\s*anon,\s*authenticated;/i, 'direct client grants revoked'],
    [/grant\s+select,\s*insert,\s*update\s+on\s+table\s+([^;]+?)\s+to\s+service_role;/i, 'Worker grants present']
  ]) {
    const match = sql.match(pattern);
    assert.ok(match, purpose);
    assert.deepEqual(match[1].split(',').map(name => name.trim()).sort(), tables.map(name => `public.${name}`).sort(), purpose);
  }
});

test('every DIAM table is protected before the commit of its creation migration', () => {
  for (const file of readdirSync(directory).filter(name => name.endsWith('.sql'))) {
    const sql = sqlStatements(file);
    const tables = createdTables(sql);
    assert.doesNotMatch(sql, /\balter\s+table\s+(?:only\s+)?"?public"?\s*\.\s*"?diam_\w+"?\s+disable\s+row\s+level\s+security\b/i, file);
    if (!tables.length) continue;
    assert.match(sql, /^\s*begin;[\s\S]+commit;\s*$/i, file);
    const enabled = new Set(protectedTables(sql));
    const revoked = sql.match(/revoke\s+all\s+privileges\s+on\s+table\s+([^;]+?)\s+from\s+public,\s*anon,\s*authenticated;/i);
    const server = sql.match(/grant\s+select,\s*insert,\s*update\s+on\s+table\s+([^;]+?)\s+to\s+service_role;/i);
    for (const table of tables) {
      assert.ok(enabled.has(table), `${file}: missing RLS for public.${table}`);
      assert.ok(revoked?.[1].split(',').some(name => name.trim() === `public.${table}`),
        `${file}: client permissions must be removed for public.${table}`);
      assert.ok(server?.[1].split(',').some(name => name.trim() === `public.${table}`),
        `${file}: server permissions must be assigned for public.${table}`);
    }
  }
});
