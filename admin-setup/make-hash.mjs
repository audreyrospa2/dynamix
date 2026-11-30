// Creates a password hash for the admin config. No dependencies: node admin-setup/make-hash.mjs
// The password is typed hidden and never stored; only the hash is printed.
import crypto from 'node:crypto';
import readline from 'node:readline';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const muted = { on: false };
const write = rl._writeToOutput?.bind(rl);
rl._writeToOutput = (s) => { if (!muted.on) write ? write(s) : process.stdout.write(s); };
const lines = rl[Symbol.asyncIterator]();
const ask = async (q) => {
  process.stdout.write(q);
  muted.on = true;
  const { value } = await lines.next();
  muted.on = false;
  process.stdout.write('\n');
  return value ?? '';
};

const a = await ask('New password (at least 12 characters): ');
if (a.length < 12) { console.error('Too short. Use at least 12 characters (a few random words is fine).'); process.exit(1); }
const b = await ask('Type it again: ');
rl.close();
if (a !== b) { console.error('The two passwords do not match.'); process.exit(1); }

const iterations = 600000;
const salt = crypto.randomBytes(16);
const hash = crypto.pbkdf2Sync(a, salt, iterations, 32, 'sha256');
console.log(`\nPaste this as the "hash" value in dynamix-admin-config.php:\n\npbkdf2$sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}\n`);
