import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '@prisma/client';
import { UserRepository } from '../repositories/user.repository';
import { config } from '../config/constants';
import { hashToken, isTokenRevoked } from '../utils/tokens';
import { UnauthorizedError, ConflictError, BadRequestError } from '../utils/errors';
import { JwtPayload } from '../types';
import crypto from 'crypto';
import { sendEmail, emailTemplates } from '../config/email';
import prisma from '../config/database';

export class AuthService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  async register(data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
  }): Promise<{ user: Partial<User>; token: string }> {
    const existingUser = await this.userRepository.findByEmail(data.email);
    if (existingUser) {
      throw new ConflictError('Email already registered');
    }

    const hashedPassword = await bcrypt.hash(data.password, 12);

    const user = await this.userRepository.create({
      email: data.email,
      password: hashedPassword,
      firstName: data.firstName,
      lastName: data.lastName,
      // New users always start without a church; an admin assigns them.
      churchId: null,
      role: 'MEMBER',
      isActive: true,
      emailVerified: false,
    });

    const token = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        churchId: user.churchId || '',
        role: user.role,
      },
      config.jwt.secret as jwt.Secret,
      { expiresIn: config.jwt.expiresIn as jwt.SignOptions['expiresIn'] }
    );

    const { password: _, ...userWithoutPassword } = user;
    return { user: userWithoutPassword, token };
  }

  async login(email: string, password: string): Promise<{ user: Partial<User>; token: string }> {
    const user = await this.userRepository.findByEmail(email);

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid credentials');
    }

    await this.userRepository.updateLastLogin(user.id);

    const token = this.generateToken(user);
    const { password: _, ...userWithoutPassword } = user;

    return { user: userWithoutPassword, token };
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new BadRequestError('User not found');
    }

    const isPasswordValid = await bcrypt.compare(oldPassword, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await this.userRepository.update(userId, { password: hashedPassword });
  }

  async logout(token: string): Promise<void> {
    // Record the token as revoked until it would have expired anyway.
    // Stored in the database so logout works without Redis.
    const decoded = jwt.decode(token) as { exp?: number } | null;
    const expiresAt = decoded?.exp
      ? new Date(decoded.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const tokenHash = hashToken(token);

    await prisma.revokedToken.upsert({
      where: { tokenHash },
      create: { tokenHash, expiresAt },
      update: {},
    });

    // Housekeeping: drop entries for tokens that have expired by now.
    await prisma.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }

  async verifyToken(token: string): Promise<JwtPayload> {
    if (await isTokenRevoked(token)) {
      throw new UnauthorizedError('Token has been invalidated');
    }

    try {
      return jwt.verify(token, config.jwt.secret as jwt.Secret) as JwtPayload;
    } catch (_error) {
      throw new UnauthorizedError('Invalid token');
    }
  }

  private generateToken(user: User | null): string {
    if (!user) {
      throw new UnauthorizedError('User is required to generate token');
    }

    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      churchId: user.churchId || '',
      role: user.role,
    };

    const secret = config.jwt.secret as jwt.Secret;
    const options: jwt.SignOptions = {
      expiresIn: config.jwt.expiresIn as jwt.SignOptions['expiresIn'],
    };

    return jwt.sign(payload, secret, options);
  }

  async requestPasswordReset(email: string): Promise<boolean> {
    const user = await this.userRepository.findByEmail(email);

    if (!user) {
      return true; // Don't reveal if email exists or not
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetPasswordToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');

    const resetPasswordExpires = new Date(Date.now() + config.email.resetTokenExpiry);

    await this.userRepository.update(user.id, {
      resetPasswordToken,
      resetPasswordExpires,
    });

    const resetUrl = `${config.frontendUrl}/reset-password?token=${resetToken}`;

    const { subject, html, text } = emailTemplates.passwordReset(resetUrl, user.firstName);
    await sendEmail(user.email, subject, html, text);

    return true;
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const resetPasswordToken = crypto
      .createHash('sha256')
      .update(token)
      .digest('hex');

    const user = await prisma.user.findFirst({
      where: {
        resetPasswordToken,
        resetPasswordExpires: {
          gt: new Date(),
        },
      },
    });

    if (!user) {
      throw new BadRequestError('Invalid or expired reset token');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);

    await this.userRepository.update(user.id, {
      password: hashedPassword,
      resetPasswordToken: null,
      resetPasswordExpires: null,
    });
  }
}