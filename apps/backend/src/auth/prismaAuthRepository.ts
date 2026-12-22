import { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../errors/AppError.js';
import type {
  AuthRepository,
  CustomerAuthUser,
  CustomerProfileUpdate,
  DriverAuthRepository,
  DriverAuthUser,
  DriverSessionRecord,
  DriverSessionResult,
  OtpChallengeCreationResult,
  CustomerSessionResult,
  OtpChallengeRecord,
  SessionRecord,
} from './types.js';

type UserWithProfile = Prisma.UserGetPayload<{ include: { customerProfile: true } }>;
type UserWithDriverProfile = Prisma.UserGetPayload<{
  include: { driverProfile: true; userRoles: { include: { role: true } } };
}>;

function mapCustomerUser(user: UserWithProfile): CustomerAuthUser {
  return {
    id: user.id,
    phone: user.customerProfile?.phone ?? user.phone ?? '',
    email: user.email,
    status: user.status,
    isPhoneVerified: user.isPhoneVerified,
    firstName: user.customerProfile?.firstName ?? null,
    lastName: user.customerProfile?.lastName ?? null,
    profileImageUrl: user.customerProfile?.profileImageUrl ?? null,
    gender: user.customerProfile?.gender ?? null,
    preferredLanguage: user.customerProfile?.preferredLanguage ?? 'en',
    preciseLocationEnabled: user.customerProfile?.preciseLocationEnabled ?? false,
    referralCode: user.customerProfile?.referralCode ?? null,
  };
}

function mapDriverUser(user: UserWithDriverProfile): DriverAuthUser {
  if (!user.driverProfile) {
    throw new Error('Driver account is missing its driver profile.');
  }
  return {
    id: user.id,
    phone: user.driverProfile.phone,
    status: user.status,
    isPhoneVerified: user.isPhoneVerified,
    firstName: user.driverProfile.firstName,
    lastName: user.driverProfile.lastName,
    driverProfileId: user.driverProfile.id,
    driverVerificationStatus: user.driverProfile.status,
    driverLicenseNumber: user.driverProfile.driverLicenseNumber,
  };
}

function mapSession(
  session: Prisma.UserSessionGetPayload<{ include: { user: { include: { customerProfile: true } } } }>,
): SessionRecord {
  return {
    id: session.id,
    userId: session.userId,
    refreshTokenHash: session.refreshTokenHash,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    user: mapCustomerUser(session.user),
  };
}

function mapDriverSession(
  session: Prisma.UserSessionGetPayload<{
    include: { user: { include: { driverProfile: true; userRoles: { include: { role: true } } } } };
  }>,
): DriverSessionRecord {
  return {
    id: session.id,
    userId: session.userId,
    refreshTokenHash: session.refreshTokenHash,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    user: mapDriverUser(session.user),
  };
}

function splitName(fullName: string): { firstName: string; lastName: string | null } {
  const [firstName, ...remainingName] = fullName.trim().split(/\s+/);
  return {
    firstName,
    lastName: remainingName.length > 0 ? remainingName.join(' ') : null,
  };
}

export class PrismaAuthRepository implements AuthRepository, DriverAuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  getActiveOtpChallenge(phone: string, authContext: 'CUSTOMER' | 'DRIVER'): Promise<OtpChallengeRecord | null> {
    return this.prisma.otpChallenge.findFirst({
      where: { phone, authContext, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  createOtpChallenge(data: {
    phone: string;
    authContext: 'CUSTOMER' | 'DRIVER';
    codeHash: string;
    expiresAt: Date;
    now: Date;
    cooldownMilliseconds: number;
    sendWindowStart: Date;
    maxSends: number;
  }): Promise<OtpChallengeCreationResult> {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${data.authContext}:${data.phone}`}, 0))::text`;
      const latest = await transaction.otpChallenge.findFirst({
        where: { phone: data.phone, authContext: data.authContext },
        orderBy: { createdAt: 'desc' },
      });
      if (
        latest &&
        data.now.getTime() - latest.createdAt.getTime() < data.cooldownMilliseconds
      ) {
        return { kind: 'cooldown' };
      }

      const recentSends = await transaction.otpChallenge.count({
        where: { phone: data.phone, authContext: data.authContext, createdAt: { gte: data.sendWindowStart } },
      });
      if (recentSends >= data.maxSends) {
        return { kind: 'limit' };
      }

      await transaction.otpChallenge.updateMany({
        where: { phone: data.phone, authContext: data.authContext, consumedAt: null },
        data: { consumedAt: data.now },
      });

      const challenge = await transaction.otpChallenge.create({
        data: {
          phone: data.phone,
          authContext: data.authContext,
          codeHash: data.codeHash,
          expiresAt: data.expiresAt,
          createdAt: data.now,
          updatedAt: data.now,
        },
      });
      return { kind: 'created', challenge };
    });
  }

  async cancelOtpChallenge(id: string, now: Date): Promise<void> {
    await this.prisma.otpChallenge.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: now },
    });
  }

  async incrementOtpAttempts(id: string, now: Date): Promise<boolean> {
    const result = await this.prisma.otpChallenge.updateMany({
      where: {
        id,
        consumedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: 5 },
      },
      data: { attempts: { increment: 1 } },
    });
    return result.count === 1;
  }

  async consumeOtpChallenge(id: string, codeHash: string, now: Date): Promise<boolean> {
    const result = await this.prisma.otpChallenge.updateMany({
      where: {
        id,
        codeHash,
        consumedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: 5 },
      },
      data: { consumedAt: now },
    });
    return result.count === 1;
  }

  async getCustomerByPhone(phone: string): Promise<CustomerAuthUser | null> {
    const profile = await this.prisma.customerProfile.findUnique({
      where: { phone },
      include: { user: { include: { customerProfile: true } } },
    });
    return profile ? mapCustomerUser(profile.user) : null;
  }

  async getDriverByPhone(phone: string): Promise<DriverAuthUser | null> {
    const profile = await this.prisma.driverProfile.findUnique({
      where: { phone },
      include: { user: { include: { driverProfile: true, userRoles: { include: { role: true } } } } },
    });
    return profile ? mapDriverUser(profile.user) : null;
  }

  async createDriverSession(data: {
    phone: string;
    fullName?: string;
    sessionId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    now: Date;
  }): Promise<DriverSessionResult> {
    return this.prisma.$transaction(async (transaction) => {
      const existingProfile = await transaction.driverProfile.findUnique({
        where: { phone: data.phone },
        include: { user: { include: { driverProfile: true, customerProfile: true, adminProfile: true, userRoles: { include: { role: true } } } } },
      });
      let user = existingProfile?.user ?? null;

      if (user) {
        const hasDriverRole = user.userRoles.some(({ role }) => role.name === 'DRIVER');
        if (!['ACTIVE', 'PENDING_VERIFICATION'].includes(user.status)) {
          return { kind: 'inactive' };
        }
        if (!user.driverProfile && !data.fullName) {
          return { kind: 'missing-name' };
        }

        if (!hasDriverRole) {
          const role = await transaction.role.upsert({
            where: { name: 'DRIVER' },
            update: {},
            create: { name: 'DRIVER', description: 'Driver access' },
          });
          await transaction.userRoleAssignment.create({
            data: { userId: user.id, roleId: role.id },
          });
        }
        if (!user.driverProfile && data.fullName) {
          await transaction.driverProfile.create({
            data: { userId: user.id, phone: data.phone, ...splitName(data.fullName) },
          });
        } else if (user.driverProfile && data.fullName && !user.driverProfile.firstName) {
          await transaction.driverProfile.update({
            where: { userId: user.id },
            data: splitName(data.fullName),
          });
        }
        user = await transaction.user.update({
          where: { id: user.id },
          data: { isPhoneVerified: true },
          include: {
            driverProfile: true,
            customerProfile: true,
            adminProfile: true,
            userRoles: { include: { role: true } },
          },
        });
      } else {
        if (!data.fullName) return { kind: 'missing-name' };
        const role = await transaction.role.upsert({
          where: { name: 'DRIVER' },
          update: {},
          create: { name: 'DRIVER', description: 'Driver access' },
        });
        user = await transaction.user.create({
          data: {
            status: 'PENDING_VERIFICATION',
            isPhoneVerified: true,
            userRoles: { create: { roleId: role.id } },
            driverProfile: { create: { phone: data.phone, ...splitName(data.fullName) } },
          },
          include: {
            driverProfile: true,
            customerProfile: true,
            adminProfile: true,
            userRoles: { include: { role: true } },
          },
        });
      }

      const session = await transaction.userSession.create({
        data: {
          id: data.sessionId,
          userId: user.id,
          authContext: 'DRIVER',
          refreshTokenHash: data.refreshTokenHash,
          expiresAt: data.expiresAt,
          createdAt: data.now,
          lastUsedAt: data.now,
        },
        include: {
          user: {
            include: {
              driverProfile: true,
              userRoles: { include: { role: true } },
            },
          },
        },
      });
      return { kind: 'created', session: mapDriverSession(session) };
    });
  }

  async createCustomerSession(data: {
    phone: string;
    fullName?: string;
    email?: string;
    sessionId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    now: Date;
  }): Promise<CustomerSessionResult> {
    return this.prisma.$transaction(async (transaction) => {
      const existingProfile = await transaction.customerProfile.findUnique({
        where: { phone: data.phone },
        include: { user: { include: { customerProfile: true, userRoles: { include: { role: true } }, driverProfile: true, adminProfile: true } } },
      });
      let user = existingProfile?.user ?? null;

      if (user) {
        const hasCustomerRole = user.userRoles.some(({ role }) => role.name === 'CUSTOMER');
        if (user.status !== 'ACTIVE') {
          return { kind: 'inactive' };
        }
        if (!user.customerProfile && !data.fullName) {
          return { kind: 'missing-name' };
        }

        if (!user.customerProfile && data.fullName) {
          const name = splitName(data.fullName);
          await transaction.customerProfile.create({
            data: {
              userId: user.id,
              phone: data.phone,
              ...name,
            },
          });
        }
        if (!hasCustomerRole) {
          const role = await transaction.role.upsert({
            where: { name: 'CUSTOMER' },
            update: {},
            create: { name: 'CUSTOMER', description: 'Customer access' },
          });
          await transaction.userRoleAssignment.create({
            data: { userId: user.id, roleId: role.id },
          });
        }
        user = await transaction.user.update({
          where: { id: user.id },
          data: { isPhoneVerified: true },
          include: {
            customerProfile: true,
            userRoles: { include: { role: true } },
            driverProfile: true,
            adminProfile: true,
          },
        });
      } else {
        if (!data.fullName) {
          return { kind: 'missing-name' };
        }

        const role = await transaction.role.upsert({
          where: { name: 'CUSTOMER' },
          update: {},
          create: { name: 'CUSTOMER', description: 'Customer access' },
        });
        const name = splitName(data.fullName);
        user = await transaction.user.create({
          data: {
            email: data.email,
            isPhoneVerified: true,
            userRoles: { create: { roleId: role.id } },
            customerProfile: { create: { phone: data.phone, ...name } },
          },
          include: {
            customerProfile: true,
            userRoles: { include: { role: true } },
            driverProfile: true,
            adminProfile: true,
          },
        });
      }

      const session = await transaction.userSession.create({
        data: {
          id: data.sessionId,
          userId: user.id,
          authContext: 'CUSTOMER',
          refreshTokenHash: data.refreshTokenHash,
          expiresAt: data.expiresAt,
          createdAt: data.now,
          lastUsedAt: data.now,
        },
        include: { user: { include: { customerProfile: true } } },
      });

      return { kind: 'created', session: mapSession(session) };
    });
  }

  async getSessionById(id: string): Promise<SessionRecord | null> {
    const session = await this.prisma.userSession.findUnique({
      where: { id },
      include: { user: { include: { customerProfile: true } } },
    });
    return session?.authContext === 'CUSTOMER' ? mapSession(session) : null;
  }

  async getDriverSessionById(id: string): Promise<DriverSessionRecord | null> {
    const session = await this.prisma.userSession.findUnique({
      where: { id },
      include: {
        user: {
          include: {
            driverProfile: true,
            userRoles: { include: { role: true } },
          },
        },
      },
    });
    if (
      !session ||
      session.authContext !== 'DRIVER' ||
      !session.user.driverProfile ||
      !session.user.userRoles.some(({ role }) => role.name === 'DRIVER')
    ) {
      return null;
    }
    return mapDriverSession(session);
  }

  async rotateSession(data: {
    id: string;
    oldTokenHash: string;
    newTokenHash: string;
    expiresAt: Date;
    now: Date;
  }): Promise<SessionRecord | null> {
    const result = await this.prisma.userSession.updateMany({
      where: {
        id: data.id,
        authContext: 'CUSTOMER',
        refreshTokenHash: data.oldTokenHash,
        revokedAt: null,
        expiresAt: { gt: data.now },
        user: {
          status: 'ACTIVE',
          isPhoneVerified: true,
          userRoles: { some: { role: { name: 'CUSTOMER' } } },
        },
      },
      data: {
        refreshTokenHash: data.newTokenHash,
        expiresAt: data.expiresAt,
        lastUsedAt: data.now,
      },
    });
    if (result.count !== 1) {
      return null;
    }

    return this.getSessionById(data.id);
  }

  async rotateDriverSession(data: {
    id: string;
    oldTokenHash: string;
    newTokenHash: string;
    expiresAt: Date;
    now: Date;
  }): Promise<DriverSessionRecord | null> {
    const result = await this.prisma.userSession.updateMany({
      where: {
        id: data.id,
        authContext: 'DRIVER',
        refreshTokenHash: data.oldTokenHash,
        revokedAt: null,
        expiresAt: { gt: data.now },
        user: {
          status: { in: ['ACTIVE', 'PENDING_VERIFICATION'] },
          isPhoneVerified: true,
          driverProfile: { isNot: null },
          userRoles: { some: { role: { name: 'DRIVER' } } },
        },
      },
      data: {
        refreshTokenHash: data.newTokenHash,
        expiresAt: data.expiresAt,
        lastUsedAt: data.now,
      },
    });
    return result.count === 1 ? this.getDriverSessionById(data.id) : null;
  }

  async revokeSession(id: string, userId: string, now: Date): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async getActiveSession(id: string, userId: string, now: Date): Promise<SessionRecord | null> {
    const session = await this.prisma.userSession.findFirst({
      where: {
        id,
        userId,
        authContext: 'CUSTOMER',
        revokedAt: null,
        expiresAt: { gt: now },
        user: {
          status: 'ACTIVE',
          isPhoneVerified: true,
          userRoles: { some: { role: { name: 'CUSTOMER' } } },
        },
      },
      include: { user: { include: { customerProfile: true } } },
    });
    return session ? mapSession(session) : null;
  }

  async getActiveDriverSession(
    id: string,
    userId: string,
    now: Date,
  ): Promise<DriverSessionRecord | null> {
    const session = await this.prisma.userSession.findFirst({
      where: {
        id,
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        user: {
          status: { in: ['ACTIVE', 'PENDING_VERIFICATION'] },
          isPhoneVerified: true,
          driverProfile: { isNot: null },
          userRoles: { some: { role: { name: 'DRIVER' } } },
        },
      },
      include: {
        user: {
          include: {
            driverProfile: true,
            userRoles: { include: { role: true } },
          },
        },
      },
    });
    return session ? mapDriverSession(session) : null;
  }

  async getCustomerProfile(userId: string): Promise<CustomerAuthUser | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        status: 'ACTIVE',
        isPhoneVerified: true,
        userRoles: { some: { role: { name: 'CUSTOMER' } } },
      },
      include: { customerProfile: true },
    });
    return user ? mapCustomerUser(user) : null;
  }

  async updateCustomerProfile(
    userId: string,
    data: CustomerProfileUpdate,
  ): Promise<CustomerAuthUser | null> {
    return this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.findFirst({
        where: {
          id: userId,
          status: 'ACTIVE',
          isPhoneVerified: true,
          userRoles: { some: { role: { name: 'CUSTOMER' } } },
        },
      });
      if (!user) {
        return null;
      }

      const profileUpdate: Prisma.CustomerProfileUpdateInput = {};
      if (data.firstName !== undefined) profileUpdate.firstName = data.firstName;
      if (data.lastName !== undefined) profileUpdate.lastName = data.lastName;
      if (data.profileImageUrl !== undefined) profileUpdate.profileImageUrl = data.profileImageUrl;
      if (data.gender !== undefined) profileUpdate.gender = data.gender;
      if (data.preferredLanguage !== undefined) profileUpdate.preferredLanguage = data.preferredLanguage;
      if (data.preciseLocationEnabled !== undefined) profileUpdate.preciseLocationEnabled = data.preciseLocationEnabled;
      const profileCreate = {
        firstName: data.firstName ?? null,
        lastName: data.lastName ?? null,
        profileImageUrl: data.profileImageUrl ?? null,
        gender: data.gender ?? null,
      };

      await transaction.customerProfile.upsert({
        where: { userId },
        create: { userId, phone: user.phone ?? '', ...profileCreate },
        update: profileUpdate,
      });

      if (data.email !== undefined) {
        await transaction.user.update({
          where: { id: userId },
          data: { email: data.email },
        });
      }

      const updatedUser = await transaction.user.findUnique({
        where: { id: userId },
        include: { customerProfile: true },
      });
      return updatedUser ? mapCustomerUser(updatedUser) : null;
    });
  }

  async updateCustomerPhone(userId: string, newPhone: string): Promise<CustomerAuthUser | null> {
    return this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.customerProfile.findUnique({ where: { phone: newPhone } });
      if (existing) {
        throw new AppError(409, 'PHONE_ALREADY_IN_USE', 'That phone number is already registered.');
      }
      await transaction.customerProfile.update({
        where: { userId },
        data: { phone: newPhone },
      });
      const updatedUser = await transaction.user.update({
        where: { id: userId },
        data: { phone: newPhone, isPhoneVerified: true },
        include: { customerProfile: true },
      });
      return mapCustomerUser(updatedUser);
    });
  }
}
