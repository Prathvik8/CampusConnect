import crypto from 'crypto';

/**
 * Generates a high-entropy, cryptographically secure ticket token.
 * Example return: "cc_tk_8f91a27e3d19b4c0529d81e3a1f94d0c"
 */
export function generateTicketToken(): string {
  const randomBytes = crypto.randomBytes(24).toString('hex');
  return `cc_tk_${randomBytes}`;
}

/**
 * Computes the SHA-256 hash of a ticket token to safely store in the database.
 * The plaintext token is never stored in PostgreSQL.
 */
export function hashTicketToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}
