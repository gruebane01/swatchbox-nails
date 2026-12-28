import { establishInitialAdmin, hashPassword } from '../src/lib/server/auth';
import { getDb } from '../src/lib/server/db';

const [command, username] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD;

if (!password || password.length < 12) {
  console.error('Set ADMIN_PASSWORD to a value of at least 12 characters; do not pass it as a command-line argument.');
  process.exitCode = 1;
} else if (command === 'bootstrap' && username) {
  try {
    establishInitialAdmin(username, password);
    console.log(`Created initial administrator "${username}".`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Account bootstrap failed.');
    process.exitCode = 1;
  }
} else if (command === 'reset' && username) {
  const result = getDb().prepare('UPDATE users SET password_hash = ? WHERE username = ? COLLATE NOCASE')
    .run(hashPassword(password), username);
  if (result.changes !== 1) {
    console.error(`No account found for "${username}".`);
    process.exitCode = 1;
  } else {
    getDb().prepare('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ? COLLATE NOCASE)').run(username);
    console.log(`Reset the password for "${username}" and invalidated its sessions.`);
  }
} else {
  console.error('Usage: ADMIN_PASSWORD=<12+ characters> npm run admin -- bootstrap <username> | reset <username>');
  process.exitCode = 1;
}
