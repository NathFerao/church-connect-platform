import { User } from '@prisma/client';
import prisma from '../config/database';
import { UserRepository, MemberFilters } from '../repositories/user.repository';
import { NotFoundError, ForbiddenError, ConflictError } from '../utils/errors';
import { PaginationParams, PaginatedResponse } from '../types';
import { paginatedResponse } from '../utils/helpers';
import {
  daysBetween,
  formatDateOnly,
  nextBirthday,
  parseDateOnly,
  PROMPT_SNOOZE_DAYS,
  todayUtc,
  UPCOMING_WINDOW_DAYS,
} from '../utils/birthdays';

export interface BirthdayEntry {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** The next birthday as YYYY-MM-DD. */
  nextBirthday: string;
  daysUntil: number;
}

export class UserService {
  private userRepository: UserRepository;

  constructor() {
    this.userRepository = new UserRepository();
  }

  // Existing methods...
  async getUserProfile(userId: string): Promise<Partial<User>> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async updateProfile(userId: string, data: Partial<User>): Promise<Partial<User>> {
    const allowedFields = ['firstName', 'lastName', 'email', 'phone', 'bio', 'avatarUrl', 'birthDate'];
    const updateData = Object.keys(data)
      .filter(key => allowedFields.includes(key))
      .reduce((obj, key) => ({ ...obj, [key]: data[key as keyof User] }), {} as Partial<User>);

    if (updateData.email) {
      const existing = await this.userRepository.findByEmail(updateData.email);
      if (existing && existing.id !== userId) {
        throw new ConflictError('Email already in use');
      }
    }

    const user = await this.userRepository.update(userId, updateData);
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  /**
   * Today's birthdays and the following week's in the caller's church, plus the caller's
   * own birthday and prompt snooze. Only names, photos and dates leave the server; no
   * member's birth year or age is returned.
   */
  async getBirthdays(churchId: string, userId: string, dateOnly?: string) {
    const today = (dateOnly && parseDateOnly(dateOnly)) || todayUtc();
    const members = await this.userRepository.findBirthdayMembers(churchId);

    const todayList: BirthdayEntry[] = [];
    const upcoming: BirthdayEntry[] = [];
    for (const member of members) {
      if (!member.birthDate) continue;
      const next = nextBirthday(member.birthDate, today);
      const daysUntil = daysBetween(today, next);
      if (daysUntil > UPCOMING_WINDOW_DAYS) continue;
      const entry: BirthdayEntry = {
        id: member.id,
        firstName: member.firstName,
        lastName: member.lastName,
        avatarUrl: member.avatarUrl,
        nextBirthday: formatDateOnly(next),
        daysUntil,
      };
      (daysUntil === 0 ? todayList : upcoming).push(entry);
    }

    const byDaysThenName = (a: BirthdayEntry, b: BirthdayEntry) =>
      a.daysUntil - b.daysUntil ||
      a.firstName.localeCompare(b.firstName) ||
      a.lastName.localeCompare(b.lastName);
    todayList.sort(byDaysThenName);
    upcoming.sort(byDaysThenName);

    const me = await this.userRepository.findById(userId);
    return {
      date: formatDateOnly(today),
      today: todayList,
      upcoming,
      me: {
        birthDate: me?.birthDate ? formatDateOnly(me.birthDate) : null,
        birthdayPromptSnoozedUntil: me?.birthdayPromptSnoozedUntil ?? null,
      },
    };
  }

  /** Hides the complete-your-profile prompt for a week. */
  async snoozeBirthdayPrompt(userId: string): Promise<{ birthdayPromptSnoozedUntil: Date }> {
    const until = new Date(Date.now() + PROMPT_SNOOZE_DAYS * 24 * 60 * 60 * 1000);
    await this.userRepository.update(userId, { birthdayPromptSnoozedUntil: until });
    return { birthdayPromptSnoozedUntil: until };
  }

  async getChurchMembers(
    churchId: string,
    params: PaginationParams,
    filters: MemberFilters = {}
  ): Promise<PaginatedResponse<Partial<User>>> {
    const users = await this.userRepository.findByChurch(churchId, params, filters);
    const total = await this.userRepository.countByChurch(churchId, filters);
    return paginatedResponse(users, params, total);
  }

  async updateUserRole(
    adminId: string,
    userId: string,
    newRole: string,
    churchId: string
  ): Promise<Partial<User>> {
    const admin = await this.userRepository.findById(adminId);
    const user = await this.userRepository.findById(userId);

    if (!admin || !user) {
      throw new NotFoundError('User not found');
    }

    if (user.churchId !== churchId) {
      throw new ForbiddenError('Cannot modify users from other churches');
    }

    if (!['CHURCH_ADMIN', 'SUPER_ADMIN'].includes(admin.role)) {
      throw new ForbiddenError('Only admins can change user roles');
    }

    if (user.role === 'CHURCH_ADMIN' && newRole !== 'CHURCH_ADMIN') {
      await this.assertAnotherActiveAdmin(
        user,
        'Cannot remove the last church admin, please assign another user as admin before changing this user\'s role'
      );
    }

    const updated = await this.userRepository.update(userId, { role: newRole });
    const { password, ...userWithoutPassword } = updated;
    return userWithoutPassword;
  }

  /** Throws unless the user's church has an active CHURCH_ADMIN other than them. */
  private async assertAnotherActiveAdmin(user: User, message: string): Promise<void> {
    const otherActiveAdmins = await prisma.user.count({
      where: {
        churchId: user.churchId,
        role: 'CHURCH_ADMIN',
        isActive: true,
        id: { not: user.id },
      },
    });
    if (otherActiveAdmins === 0) {
      throw new ForbiddenError(message);
    }
  }

  // NEW METHODS BELOW

  async getUserById(userId: string): Promise<User> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return user;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    return this.userRepository.findByEmail(email);
  }

  async updatePassword(userId: string, hashedPassword: string): Promise<void> {
    await this.userRepository.update(userId, { password: hashedPassword });
  }

  async createMember(data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role: string;
    churchId: string;
    isActive: boolean;
    emailVerified: boolean;
  }): Promise<Partial<User>> {
    const user = await this.userRepository.create(data);
    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async updateMemberStatus(
    adminId: string,
    userId: string,
    isActive: boolean,
    churchId: string
  ): Promise<Partial<User>> {
    const admin = await this.userRepository.findById(adminId);
    const user = await this.userRepository.findById(userId);

    if (!admin || !user) {
      throw new NotFoundError('User not found');
    }

    if (user.churchId !== churchId) {
      throw new ForbiddenError('Cannot modify users from other churches');
    }

    if (!['CHURCH_ADMIN', 'SUPER_ADMIN'].includes(admin.role)) {
      throw new ForbiddenError('Only admins can change user status');
    }

    // A church must always keep at least one active admin
    if (!isActive && user.role === 'CHURCH_ADMIN' && user.isActive) {
      await this.assertAnotherActiveAdmin(
        user,
        'Cannot deactivate the last active church admin, please assign another admin first'
      );
    }

    const updated = await this.userRepository.update(userId, { isActive });
    const { password, ...userWithoutPassword } = updated;
    return userWithoutPassword;
  }

  async assignUserToChurch(
    adminId: string,
    userEmail: string,
    churchId: string,
    role: string = 'MEMBER'
  ): Promise<Partial<User>> {
    const admin = await this.userRepository.findById(adminId);

    if (!admin || !['CHURCH_ADMIN', 'SUPER_ADMIN'].includes(admin.role)) {
      throw new ForbiddenError('Only church admins can assign users');
    }

    const user = await this.userRepository.findByEmail(userEmail);

    if (!user) {
      throw new NotFoundError('User not found with that email');
    }

    if (user.churchId) {
      throw new ConflictError('User is already assigned to a church');
    }

    const updated = await this.userRepository.update(user.id, {
      churchId,
      role,
    });

    const { password, ...userWithoutPassword } = updated;
    return userWithoutPassword;
  }

  async getUnassignedUsers(): Promise<Partial<User>[]> {
    const users = await prisma.user.findMany({
      where: {
        churchId: { equals: null },
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    
    return users;
  }
}