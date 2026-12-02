import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const roles = await Promise.all([
    prisma.role.upsert({
      where: { name: 'CUSTOMER' },
      update: {},
      create: { name: 'CUSTOMER', description: 'Customer access' },
    }),
    prisma.role.upsert({
      where: { name: 'DRIVER' },
      update: {},
      create: { name: 'DRIVER', description: 'Driver access' },
    }),
    prisma.role.upsert({
      where: { name: 'ADMIN' },
      update: {},
      create: { name: 'ADMIN', description: 'Platform admin access' },
    }),
  ]);

  const permissions = await Promise.all([
    prisma.permission.upsert({
      where: { name: 'booking.read' },
      update: {},
      create: { name: 'booking.read', description: 'Read bookings' },
    }),
    prisma.permission.upsert({
      where: { name: 'booking.write' },
      update: {},
      create: { name: 'booking.write', description: 'Create or update bookings' },
    }),
    prisma.permission.upsert({
      where: { name: 'driver.manage' },
      update: {},
      create: { name: 'driver.manage', description: 'Manage drivers' },
    }),
    prisma.permission.upsert({
      where: { name: 'system.admin' },
      update: {},
      create: { name: 'system.admin', description: 'Administrative system access' },
    }),
  ]);

  for (const role of roles) {
    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  const autoCategory = await prisma.vehicleCategory.upsert({
    where: { slug: 'auto' },
    update: { name: 'Auto', baseFare: 30, active: true },
    create: {
      name: 'Auto',
      slug: 'auto',
      description: 'Auto-rickshaw passenger rides',
      baseFare: 30,
    },
  });

  await prisma.vehicleCategory.upsert({
    where: { slug: 'mini' },
    update: {},
    create: {
      name: 'Mini',
      slug: 'mini',
      description: 'Compact city rides for short trips',
      baseFare: 120,
    },
  });

  for (const serviceType of [
    { code: 'AUTO', name: 'Auto', description: 'Auto ride request' },
    { code: 'CAB_ECO_NON_AC', name: 'Ravero-Eco Non AC', description: 'Cab Tariff V3.0' },
    { code: 'CAB_ECO_AC', name: 'Ravero-Eco AC', description: 'Cab Tariff V3.0' },
    { code: 'CAB_PREMIUM_NON_AC', name: 'Premium Non AC', description: 'Cab Tariff V3.0' },
    { code: 'CAB_PREMIUM_AC', name: 'Premium AC', description: 'Cab Tariff V3.0' },
    { code: 'CAB_XL_NON_AC', name: 'Ravero-XL Non AC', description: 'Cab Tariff V3.0' },
    { code: 'CAB_XL_AC', name: 'Ravero-XL AC', description: 'Cab Tariff V3.0' },
    { code: 'RENTALS', name: 'Rentals', description: 'Rental service request' },
    { code: 'SCHEDULE', name: 'Schedule', description: 'Scheduled ride request' },
    { code: 'TRANSPORT', name: 'Transport', description: 'Transport service request' },
    { code: 'MACHINERY', name: 'Machinery', description: 'Machinery service request' },
    { code: 'OUTSTATION', name: 'Outstation', description: 'Outstation ride request' },
  ]) {
    await prisma.serviceType.upsert({
      where: { code: serviceType.code },
      update: {
        name: serviceType.name,
        description: serviceType.description,
        active: true,
        ...(serviceType.code === 'AUTO' ? { vehicleCategoryId: autoCategory.id } : {}),
      },
      create: {
        ...serviceType,
        ...(serviceType.code === 'AUTO' ? { vehicleCategoryId: autoCategory.id } : {}),
      },
    });
  }

  await prisma.serviceType.updateMany({
    where: {
      code: {
        in: [
          'CAB',
          'CAB_GO_NON_AC',
          'CAB_GO_AC',
          'TWO_WHEELER',
        ],
      },
    },
    data: { active: false },
  });

  const existingServiceArea = await prisma.serviceArea.findFirst({
    where: { name: 'Hyderabad Central' },
  });

  if (!existingServiceArea) {
    await prisma.serviceArea.create({
      data: {
        name: 'Hyderabad Central',
        state: 'Telangana',
        city: 'Hyderabad',
        description: 'Core urban service area for Hyderabad and nearby corridors',
        isActive: true,
      },
    });
  }

  await prisma.appSetting.upsert({
    where: { key: 'platform.name' },
    update: { value: 'RAVERO' },
    create: {
      key: 'platform.name',
      value: 'RAVERO',
      description: 'Platform display name',
    },
  });

  const titaniumTestUser = await prisma.user.findUnique({
    where: { phone: '+919876543210' },
  });
  if (titaniumTestUser) {
    await prisma.$transaction(async (transaction) => {
      let account = await transaction.titaniumAccount.findFirst({
        where: { userId: titaniumTestUser.id },
      });
      if (!account) {
        account = await transaction.titaniumAccount.create({
          data: {
            userId: titaniumTestUser.id,
            balance: 0,
            lifetimePoints: 0,
            tier: 'STANDARD',
          },
        });
      }

      const ledgerDescription = 'Development test credit: 100 Titanium Points';
      const existingCredit = await transaction.titaniumTransaction.findFirst({
        where: { userId: titaniumTestUser.id, description: ledgerDescription },
        select: { id: true },
      });
      if (!existingCredit) {
        const updated = await transaction.titaniumAccount.update({
          where: { id: account.id },
          data: {
            balance: { increment: 100 },
            lifetimePoints: { increment: 100 },
          },
        });
        await transaction.titaniumTransaction.create({
          data: {
            titaniumAccountId: account.id,
            userId: titaniumTestUser.id,
            type: 'CREDIT',
            amount: 100,
            description: ledgerDescription,
            balanceAfter: updated.balance,
          },
        });
      }
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('Seed failed', error);
    await prisma.$disconnect();
    process.exit(1);
  });
