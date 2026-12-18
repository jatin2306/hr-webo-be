/**
 * Secure admin seed script.
 * Creates the initial admin account from environment variables.
 * Does NOT expose a public registration API.
 *
 * Usage:
 *   node scripts/seedAdmin.js
 *
 * Required env vars (in .env):
 *   MONGODB_URI, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD
 */

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../src/config/db');
const Admin = require('../src/models/Admin');
const { hashPassword } = require('../src/utils/password');

const required = ['MONGODB_URI', 'ADMIN_NAME', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];

const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error(
    `Missing required environment variable(s): ${missing.join(', ')}`
  );
  process.exit(1);
}

const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
const name = process.env.ADMIN_NAME.trim();
const password = process.env.ADMIN_PASSWORD;

if (!/^\S+@\S+\.\S+$/.test(email)) {
  console.error('ADMIN_EMAIL must be a valid email address');
  process.exit(1);
}

if (password.length < 8) {
  console.error('ADMIN_PASSWORD must be at least 8 characters');
  process.exit(1);
}

const seedAdmin = async () => {
  try {
    await connectDB();

    const existing = await Admin.findOne({ email });

    if (existing) {
      console.log(`Admin already exists for email: ${email}`);
      console.log('No changes were made.');
      process.exit(0);
    }

    const hashedPassword = await hashPassword(password);

    const admin = await Admin.create({
      name,
      email,
      password: hashedPassword,
      isActive: true,
    });

    console.log('Admin created successfully:');
    console.log(`  id:    ${admin._id}`);
    console.log(`  name:  ${admin.name}`);
    console.log(`  email: ${admin.email}`);
    process.exit(0);
  } catch (error) {
    console.error('Failed to seed admin:', error.message);
    process.exit(1);
  }
};

seedAdmin();
