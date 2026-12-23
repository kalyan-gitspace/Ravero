import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const TEST_PHONE = '+919876543210';
const TEST_LICENCE = 'TEST-DL-RAVERO-9876543210';
const TODAY_EARNINGS_AMOUNT = '973.18';
const TEST_PAYMENT_REFERENCE = 'DEV-TEST-EARNINGS-97318';

async function main() {
  const existingDriverProfile = await prisma.driverProfile.findUnique({
    where: { phone: TEST_PHONE },
  });
  const user = existingDriverProfile
    ? await prisma.user.findUnique({ where: { id: existingDriverProfile.userId } })
    : await prisma.user.findFirst({ where: { phone: TEST_PHONE } });
  if (!user) {
    throw new Error(`Existing Pilot account ${TEST_PHONE} was not found.`);
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({
      where: { id: user.id },
      data: {
        phone: TEST_PHONE,
        status: 'ACTIVE',
        isPhoneVerified: true,
      },
    });

    let profile = await transaction.driverProfile.findUnique({
      where: { userId: user.id },
    });

    if (!profile) {
      profile = await transaction.driverProfile.create({
        data: {
          userId: user.id,
          phone: TEST_PHONE,
          firstName: 'RAVERO',
          lastName: 'TEST-PILOT',
          driverLicenseNumber: TEST_LICENCE,
          status: 'APPROVED',
          isAvailable: false,
        },
      });
    } else {
      profile = await transaction.driverProfile.update({
        where: { id: profile.id },
        data: {
          phone: TEST_PHONE,
          firstName: profile.firstName ?? 'RAVERO',
          lastName: profile.lastName ?? 'TEST-PILOT',
          driverLicenseNumber: TEST_LICENCE,
          status: 'APPROVED',
        },
      });
    }

    const driverRole = await transaction.role.upsert({
      where: { name: 'DRIVER' },
      update: {},
      create: { name: 'DRIVER', description: 'Driver access' },
    });
    await transaction.userRoleAssignment.upsert({
      where: {
        userId_roleId: { userId: user.id, roleId: driverRole.id },
      },
      update: {},
      create: { userId: user.id, roleId: driverRole.id },
    });

    const licenceDocument = await transaction.driverDocument.findFirst({
      where: {
        driverProfileId: profile.id,
        documentType: 'DRIVING_LICENCE',
      },
    });
    if (licenceDocument) {
      await transaction.driverDocument.update({
        where: { id: licenceDocument.id },
        data: {
          documentNumber: 'SYNTHETIC-TEST-METADATA',
          status: 'APPROVED',
          fileUrl: null,
          notes: 'Development-only synthetic test document metadata.',
        },
      });
    } else {
      await transaction.driverDocument.create({
        data: {
          driverProfileId: profile.id,
          documentType: 'DRIVING_LICENCE',
          documentNumber: 'SYNTHETIC-TEST-METADATA',
          status: 'APPROVED',
          notes: 'Development-only synthetic test document metadata.',
        },
      });
    }

    const vehicleFixtures = [
      {
        categorySlug: 'bike',
        categoryName: 'Bike',
        categoryDescription: 'Development-only Bike test category',
        serviceCode: 'BIKE',
        make: 'TEST',
        model: 'Synthetic Bike',
        year: 2024,
        color: 'Test Red',
        plateNumber: 'TEST-BIKE-001',
        registrationNumber: 'TEST-BIKE-001',
      },
      {
        categorySlug: 'auto',
        categoryName: 'Auto',
        categoryDescription: 'Development-only Auto-Rickshaw test category',
        serviceCode: 'AUTO',
        make: 'TEST',
        model: 'Synthetic Auto Rickshaw',
        year: 2024,
        color: 'Test Yellow',
        plateNumber: 'TEST-AUTO-001',
        registrationNumber: 'TEST-AUTO-001',
      },
      {
        categorySlug: 'cab-eco-non-ac',
        categoryName: 'Rental Eco Non-AC',
        categoryDescription: 'Development-only Four-Wheeler test category',
        serviceCode: 'CAB_ECO_NON_AC',
        make: 'TEST',
        model: 'Synthetic Car',
        year: 2024,
        color: 'Test Blue',
        plateNumber: 'TEST-CAR-001',
        registrationNumber: 'TEST-CAR-001',
      },
    ];

    for (const fixture of vehicleFixtures) {
      const category = await transaction.vehicleCategory.upsert({
        where: { slug: fixture.categorySlug },
        update: { name: fixture.categoryName, active: true },
        create: {
          name: fixture.categoryName,
          slug: fixture.categorySlug,
          description: fixture.categoryDescription,
          baseFare: fixture.categorySlug === 'bike' ? 28 : fixture.categorySlug === 'auto' ? 30 : 0,
        },
      });

      await transaction.serviceType.upsert({
        where: { code: fixture.serviceCode },
        update: {
          name: fixture.categoryName,
          active: true,
          vehicleCategoryId: category.id,
        },
        create: {
          code: fixture.serviceCode,
          name: fixture.categoryName,
          description: 'Development-only synthetic test service type',
          active: true,
          vehicleCategoryId: category.id,
        },
      });

      const existingByRegistration = await transaction.vehicle.findUnique({
        where: { registrationNumber: fixture.registrationNumber },
      });
      if (
        existingByRegistration &&
        existingByRegistration.driverProfileId !== profile.id
      ) {
        throw new Error(`Test vehicle registration ${fixture.registrationNumber} belongs to another driver.`);
      }

      const vehicle = existingByRegistration
        ? await transaction.vehicle.update({
            where: { id: existingByRegistration.id },
            data: {
              driverProfileId: profile.id,
              vehicleCategoryId: category.id,
              make: fixture.make,
              model: fixture.model,
              year: fixture.year,
              color: fixture.color,
              plateNumber: fixture.plateNumber,
              registrationNumber: fixture.registrationNumber,
              status: 'ACTIVE',
            },
          })
        : await transaction.vehicle.create({
            data: {
              driverProfileId: profile.id,
              vehicleCategoryId: category.id,
              make: fixture.make,
              model: fixture.model,
              year: fixture.year,
              color: fixture.color,
              plateNumber: fixture.plateNumber,
              registrationNumber: fixture.registrationNumber,
              status: 'ACTIVE',
            },
          });

      const rcDocument = await transaction.vehicleDocument.findFirst({
        where: { vehicleId: vehicle.id, documentType: 'RC' },
      });
      if (rcDocument) {
        await transaction.vehicleDocument.update({
          where: { id: rcDocument.id },
          data: {
            documentNumber: 'SYNTHETIC-RC-METADATA',
            status: 'APPROVED',
            fileUrl: null,
            expiryDate: null,
          },
        });
      } else {
        await transaction.vehicleDocument.create({
          data: {
            vehicleId: vehicle.id,
            documentType: 'RC',
            documentNumber: 'SYNTHETIC-RC-METADATA',
            status: 'APPROVED',
          },
        });
      }
    }

    const bikeService = await transaction.serviceType.findUnique({
      where: { code: 'BIKE' },
    });
    if (!bikeService) {
      throw new Error('BIKE service type was not available for test earnings.');
    }

    const pickup = await transaction.savedAddress.upsert({
      where: { id: '00000000-0000-4000-8000-000000000001' },
      update: {},
      create: {
        id: '00000000-0000-4000-8000-000000000001',
        userId: user.id,
        label: 'Development test pickup',
        addressLine: 'Synthetic test pickup location',
        city: 'Hyderabad',
        state: 'Telangana',
        postalCode: '500000',
        country: 'India',
        latitude: 17.385,
        longitude: 78.4867,
      },
    });
    const dropoff = await transaction.savedAddress.upsert({
      where: { id: '00000000-0000-4000-8000-000000000002' },
      update: {},
      create: {
        id: '00000000-0000-4000-8000-000000000002',
        userId: user.id,
        label: 'Development test dropoff',
        addressLine: 'Synthetic test dropoff location',
        city: 'Hyderabad',
        state: 'Telangana',
        postalCode: '500001',
        country: 'India',
        latitude: 17.395,
        longitude: 78.4967,
      },
    });

    const now = new Date();
    let booking = await transaction.booking.findFirst({
      where: {
        customerId: user.id,
        idempotencyKey: 'DEV-TEST-EARNINGS-97318',
      },
    });
    if (booking) {
      booking = await transaction.booking.update({
        where: { id: booking.id },
        data: {
          customerId: user.id,
          driverId: user.id,
          serviceTypeId: bikeService.id,
          pickupAddressId: pickup.id,
          dropoffAddressId: dropoff.id,
          status: 'TRIP_COMPLETED',
          isRental: false,
          startedAt: booking.startedAt ?? now,
          completedAt: now,
        },
      });
    } else {
      booking = await transaction.booking.create({
        data: {
          customerId: user.id,
          driverId: user.id,
          serviceTypeId: bikeService.id,
          pickupAddressId: pickup.id,
          dropoffAddressId: dropoff.id,
          idempotencyKey: 'DEV-TEST-EARNINGS-97318',
          requestHash: 'dev-test-earnings-97318',
          status: 'TRIP_COMPLETED',
          isRental: false,
          startedAt: now,
          completedAt: now,
        },
      });
    }

    await transaction.fareEstimate.upsert({
      where: { bookingId: booking.id },
      update: {
        distanceMeters: 9731,
        estimatedDurationSeconds: 1200,
        baseFare: 28,
        distanceFare: 945.18,
        timeFare: 0,
        surge: 0,
        taxes: 0,
        totalAmount: TODAY_EARNINGS_AMOUNT,
      },
      create: {
        bookingId: booking.id,
        distanceMeters: 9731,
        estimatedDurationSeconds: 1200,
        baseFare: 28,
        distanceFare: 945.18,
        timeFare: 0,
        surge: 0,
        taxes: 0,
        totalAmount: TODAY_EARNINGS_AMOUNT,
      },
    });

    const payment = await transaction.paymentRecord.findFirst({
      where: {
        bookingId: booking.id,
        reference: TEST_PAYMENT_REFERENCE,
      },
    });
    if (payment) {
      await transaction.paymentRecord.update({
        where: { id: payment.id },
        data: {
          userId: user.id,
          driverId: user.id,
          paymentMode: 'CASH',
          amount: TODAY_EARNINGS_AMOUNT,
          status: 'COLLECTED',
          capturedAt: now,
        },
      });
    } else {
      await transaction.paymentRecord.create({
        data: {
          bookingId: booking.id,
          userId: user.id,
          driverId: user.id,
          paymentMode: 'CASH',
          amount: TODAY_EARNINGS_AMOUNT,
          status: 'COLLECTED',
          reference: TEST_PAYMENT_REFERENCE,
          capturedAt: now,
        },
      });
    }
  });

  console.log(`Configured existing Pilot test account ${user.id}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await prisma.$disconnect();
    process.exit(1);
  });
