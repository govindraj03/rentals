import * as argon2 from 'argon2';

export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });

let decoy: Promise<string> | undefined;
/** Does the same work when the account doesn't exist, so timing doesn't reveal who has one. */
export async function checkPassword(hash: string | undefined, password: string) {
  const ok = await argon2.verify(hash ?? await (decoy ??= hashPassword('no such account')), password);
  return ok && hash !== undefined;
}
