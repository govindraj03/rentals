// Runs a command with a local PostgreSQL available, then stops the database.
//   node scripts/with-db.mjs "<command>"          uses the development database
//   node scripts/with-db.mjs --test "<command>"   uses a fresh test database (TEST_DB names another one, so two runs can go side by side)
// If DATABASE_URL already points at another server, that server is used instead.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const testing = args[0] === '--test';
if (testing) args.shift();

const envFile = join(root, 'apps/api/.env');
if (!existsSync(envFile)) {
  copyFileSync(join(root, 'apps/api/.env.example'), envFile);
  writeFileSync(envFile, readFileSync(envFile, 'utf8').replace(/^LINK_SECRET=.*$/m, `LINK_SECRET=${randomBytes(32).toString('hex')}`));
  console.log('Created apps/api/.env with a new private key.');
}
if (!testing) process.loadEnvFile(envFile);

const PORT = 5433;
const LOCAL = `postgresql://renttent:renttent@localhost:${PORT}/renttent`;
const env = { ...process.env };
const TEST_DB = env.TEST_DB || 'renttent_test';
// This name is dropped and made again, so it must never be the real database.
if (testing && !/^renttent_test\w*$/.test(TEST_DB)) throw new Error('TEST_DB must start with renttent_test.');
env.DATABASE_URL ||= LOCAL;
if (testing) {
  env.STORAGE_DIR = join(root, '.local/test-files');
  const url = new URL(env.DATABASE_URL);
  url.pathname = `/${TEST_DB}`;
  env.DATABASE_URL = url.href;
  env.NODE_ENV = 'test';
}

const listening = () => new Promise((resolve) => {
  const s = createConnection({ port: PORT, host: '127.0.0.1' }, () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
});

let pg;
if (new URL(env.DATABASE_URL).port === String(PORT)) {
  const dir = join(root, '.local/postgres');
  pg = new EmbeddedPostgres({
    databaseDir: dir, user: 'renttent', password: 'renttent', port: PORT, persistent: true,
    createPostgresUser: process.getuid?.() === 0,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {}, onError: (e) => { if (e && /FATAL|PANIC/.test(String(e))) console.error(String(e)); },
  });
  const started = !(await listening());
  if (started) {
    if (!existsSync(join(dir, 'PG_VERSION'))) {
      console.log('Setting up the local database. This happens once.');
      await pg.initialise();
    }
    await pg.start();
  }
  const client = pg.getPgClient();
  await client.connect();
  const name = testing ? TEST_DB : 'renttent';
  if (testing) await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!rowCount) await client.query(`CREATE DATABASE ${name}`);
  await client.end();
  if (!started) pg = undefined; // Another command started it, so leave it running.
}

const child = spawn(args.join(' '), { shell: true, stdio: 'inherit', cwd: root, env });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', async (code) => {
  await pg?.stop().catch(() => {});
  process.exitCode = code ?? 1;
});
