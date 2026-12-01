import crypto from 'crypto';
import { z } from 'zod';

export const createClubSchema = z.object({
  name: z.string().min(3, 'Club name must be at least 3 characters').max(100),
  slug: z.string().min(3, 'Identifier must be at least 3 characters').regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  institution_name: z.string().optional().default('Global Academy of Technology, Bengaluru'),
  official_email: z.string().email('Valid official email required'),
  operator_email: z.string().email('Valid operator login email required'),
  operator_name: z.string().min(2, 'Operator name required'),
  status: z.enum(['active', 'suspended']).default('active'),
});

export function generateSecureTemporaryPassword(): string {
  // Generate random 16 character cryptographically secure temporary password
  return `Tmp_${crypto.randomBytes(6).toString('hex')}!${Math.floor(10 + Math.random() * 90)}`;
}
