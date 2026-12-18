const Admin = require('../models/Admin');
const { hashPassword } = require('./password');

/**
 * Create the seed admin on first boot when credentials are provided.
 * Safe to run on every start — no-ops if the admin already exists.
 */
const ensureAdmin = async () => {
  const email = String(process.env.ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  const name = String(process.env.ADMIN_NAME || 'Super Admin').trim();
  const password = String(process.env.ADMIN_PASSWORD || '');

  if (!email || !password) {
    return { created: false, reason: 'missing_credentials' };
  }

  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
    console.warn('Skipping admin seed: invalid ADMIN_EMAIL or ADMIN_PASSWORD');
    return { created: false, reason: 'invalid_credentials' };
  }

  const existing = await Admin.findOne({ email });
  if (existing) {
    return { created: false, reason: 'already_exists', adminId: existing._id };
  }

  const admin = await Admin.create({
    name,
    email,
    password: await hashPassword(password),
    isActive: true,
  });

  console.log(`Seed admin created: ${admin.email}`);
  return { created: true, adminId: admin._id };
};

module.exports = { ensureAdmin };
