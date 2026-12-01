import crypto from 'crypto';
import prisma from '../config/database';

/** SHA-256 of a JWT, so revoked tokens are never stored in usable form. */
export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');

/** True when the token was logged out (see AuthService.logout). */
export const isTokenRevoked = async (token: string): Promise<boolean> => {
  const revoked = await prisma.revokedToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { tokenHash: true },
  });
  return revoked !== null;
};
