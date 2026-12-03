import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

// Signing secret: JWT_SECRET if set, otherwise derived from the private database URL
// (which only the server knows). Never a hard-coded value, so nobody can forge a login token.
function resolveSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) return process.env.JWT_SECRET;
  if (process.env.MONGO_URL) return crypto.createHmac('sha256', 'zts-jwt-v2').update(process.env.MONGO_URL).digest('hex');
  // Last resort (should never happen in production): random per process
  if (!global._ztsRandomSecret) global._ztsRandomSecret = crypto.randomBytes(48).toString('hex');
  return global._ztsRandomSecret;
}
const JWT_SECRET = resolveSecret();

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d', algorithm: 'HS256' });
}

export function verifyToken(token) {
  try { return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }); } catch { return null; }
}

export async function hashPassword(pw) {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw, hash) {
  if (!pw || !hash) return false;
  return bcrypt.compare(String(pw), hash);
}

export function getUserFromRequest(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace('Bearer ', '').trim();
  if (!token) return null;
  return verifyToken(token);
}
