// Sets a user's password and re-enables the account. Use when sign-in fails.
// Usage (from the server folder):  node scripts/reset-password.mjs admin@awenue.local "NewPassword123"
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/db.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: node scripts/reset-password.mjs <email> <new password>');
  process.exit(1);
}
if (password.length < 10) {
  console.error('Use at least 10 characters.');
  process.exit(1);
}
const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
if (!user) {
  console.error(`No user with the email ${email}. Check the spelling, or run db:seed to create the admin.`);
  process.exit(1);
}
await prisma.user.update({
  where: { id: user.id },
  data: { passwordHash: await bcrypt.hash(password, 12), passwordChangedAt: new Date(), isActive: true },
});
console.log(`Password reset for ${user.email}. Sign in with the new password.`);
await prisma.$disconnect();
