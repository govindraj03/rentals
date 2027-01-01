// Run with: npm run create-admin
import { PrismaClient } from '@prisma/client';
import { createInterface } from 'node:readline';
import { SignUp } from '../auth/auth.controller';
import { hashPassword } from '../auth/passwords';

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question: string, hidden = false) {
  process.stdout.write(question);
  const out = rl as unknown as { _writeToOutput: (s: string) => void };
  const write = out._writeToOutput;
  if (hidden) out._writeToOutput = () => {}; // Don't show the password while it's typed.
  const { value } = await lines.next();
  out._writeToOutput = write;
  if (hidden) process.stdout.write('\n');
  return String(value ?? '');
}

async function main() {
  const db = new PrismaClient();
  try {
    const result = SignUp.safeParse({
      name: await ask('Name: '), email: await ask('Email: '), phone: await ask('Mobile number: '),
      password: await ask('Password (at least 10 characters, hidden while you type): ', true),
    });
    if (!result.success) throw new Error(result.error.issues.map((i) => i.message).join('\n'));
    const { password, ...user } = result.data;
    if (await db.user.findUnique({ where: { email: user.email } })) throw new Error('That email already has an account. Use another one.');
    await db.user.create({ data: { ...user, role: 'ADMIN', passwordHash: await hashPassword(password) } });
    console.log(`Admin account created for ${user.email}.`);
  } finally {
    rl.close();
    await db.$disconnect();
  }
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
