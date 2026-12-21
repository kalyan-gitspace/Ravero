import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  areSameRideCoordinates,
  createRideBookingRequest,
  estimateSelectedRoute,
  isSupportedRideCategory,
  loadRidePreview,
  shouldUseRentalTariff,
  SAME_LOCATION_ERROR,
  selectShortestValidRoute,
} from '../src/booking/ridePreview.ts';
import {
  defaultServiceTypeByCategory,
  getRideCategoryForServiceType,
  RIDE_CATEGORIES,
} from '../src/booking/rideSelection.ts';
import { createMapRouteRequest } from '../src/maps/routeRequest.ts';
import {
  hasValidMapCoordinates,
  resolveMapSelection,
} from '../src/location/mapSelectionConfirmation.ts';
import { shouldShowPickupDropLocationBox } from '../src/location/types.ts';
import { getInitialMapCoordinates } from '../src/location/mapCamera.ts';

const request = {
  serviceTypeCode: 'AUTO',
  pickup: {
    label: 'Charminar',
    address: 'Charminar, Hyderabad',
    latitude: 17.3616,
    longitude: 78.4747,
    placeId: 'pickup-place',
  },
  dropoff: {
    label: 'Gachibowli',
    address: 'Gachibowli, Hyderabad',
    latitude: 17.4401,
    longitude: 78.3489,
    placeId: 'drop-place',
  },
  stops: [],
};

const routes = [{
  distanceMeters: 13500,
  distanceKm: 13.5,
  estimatedDurationSeconds: 2400,
  estimatedDurationMinutes: 40,
  durationSeconds: 2400,
  durationMinutes: 40,
  geometry: {
    type: 'LineString',
    coordinates: [[78.4747, 17.3616], [78.3489, 17.4401]],
  },
  profile: 'driving-car',
  fareRouteToken: 'route-token-1',
}, {
  distanceMeters: 14100,
  distanceKm: 14.1,
  durationSeconds: 2250,
  durationMinutes: 37.5,
  geometry: {
    type: 'LineString',
    coordinates: [[78.4747, 17.3616], [78.3489, 17.4401]],
  },
  profile: 'driving-car',
  fareRouteToken: 'route-token-2',
}];

const estimate = {
  currency: 'INR',
  distanceMeters: 13500,
  distanceKm: 13.5,
  baseAmount: 30,
  distanceAmount: 83.3,
  timeAmount: 0,
  platformFeeAmount: 0,
  driverCommissionAmount: 0,
  totalAmount: 113.3,
  roundingPolicy: 'NEAREST_PAISE_HALF_UP_FINAL_TOTAL',
  distanceBreakdown: [],
  isDevelopmentEstimate: false,
  expiresAt: '2026-11-24T10:00:00.000Z',
};

test('active service categories retain their order and map to independent service codes', () => {
  assert.equal(defaultServiceTypeByCategory.Rentals, 'CAB_ECO_AC');
  assert.deepEqual(RIDE_CATEGORIES, [
    'Bike',
    'Scooty',
    'Auto',
    'Cab',
    'Schedule',
    'Engage',
    'Rentals',
    'Transport',
  ]);

  for (const [serviceType, category, supported] of [
    ['BIKE', 'Bike', true],
    ['SCOOTY', 'Scooty', true],
    ['ENGAGE', 'Engage', false],
  ]) {
    assert.equal(getRideCategoryForServiceType(serviceType), category);
    assert.equal(isSupportedRideCategory(serviceType), supported);
  }
});

test('pickup and drop summary is limited to existing-location edits', () => {
  assert.equal(shouldShowPickupDropLocationBox('edit_existing_locations'), true);
  assert.equal(shouldShowPickupDropLocationBox('new_booking'), false);
  assert.equal(shouldShowPickupDropLocationBox(undefined), false);
});

test('map pickup confirmation keeps the exact map center and returns for drop selection', () => {
  const geocodedLocation = {
    ...request.pickup,
    latitude: 17.3617,
    longitude: 78.4748,
  };
  const center = { latitude: 17.3616123, longitude: 78.4747123 };
  const confirmation = resolveMapSelection(
    'pickup',
    geocodedLocation,
    center,
    null,
    null,
  );

  assert.deepEqual(confirmation.location, {
    ...geocodedLocation,
    ...center,
  });

  test('map camera uses coordinates for the active location and prefers passed coordinates', () => {
    const pickup = {
      label: 'Laxmi Starch Colony',
      address: 'Laxmi Starch Colony, Hyderabad',
      latitude: 17.412,
      longitude: 78.421,
    };
    const drop = {
      label: 'Ibrahimpatnam Bus Stop',
      address: 'Ibrahimpatnam, Telangana',
      latitude: 17.193,
      longitude: 78.654,
    };

    assert.deepEqual(
      getInitialMapCoordinates('pickup', pickup, drop),
      { latitude: pickup.latitude, longitude: pickup.longitude },
    );
    assert.deepEqual(
      getInitialMapCoordinates('drop', pickup, drop),
      { latitude: drop.latitude, longitude: drop.longitude },
    );
    assert.deepEqual(
      getInitialMapCoordinates('drop', pickup, drop, '17.2', '78.7'),
      { latitude: 17.2, longitude: 78.7 },
    );
    assert.equal(getInitialMapCoordinates('pickup', null, drop), null);
  });
  assert.equal(confirmation.pickup, confirmation.location);
  assert.equal(confirmation.drop, null);
  assert.equal(confirmation.destination, 'return-to-existing-flow');
});

test('map drop confirmation preserves pickup and opens route preview when both are valid', () => {
  const pickup = { ...request.pickup };
  const geocodedDrop = {
    ...request.dropoff,
    latitude: 17.4402,
    longitude: 78.349,
  };
  const center = { latitude: 17.441234, longitude: 78.349876 };
  const confirmation = resolveMapSelection(
    'drop',
    geocodedDrop,
    center,
    pickup,
    null,
  );

  assert.equal(confirmation.pickup, pickup);
  assert.deepEqual(confirmation.drop, { ...geocodedDrop, ...center });
  assert.equal(confirmation.destination, 'open-route-preview');
});

test('map pickup replacement preserves drop and returns to an existing route preview', () => {
  const pickup = { ...request.pickup };
  const drop = { ...request.dropoff };
  const confirmation = resolveMapSelection(
    'pickup',
    pickup,
    { latitude: 17.38, longitude: 78.48 },
    null,
    drop,
    'ride-selection',
  );

  assert.deepEqual(confirmation.pickup, {
    ...pickup,
    latitude: 17.38,
    longitude: 78.48,
  });
  assert.equal(confirmation.drop, drop);
  assert.equal(confirmation.destination, 'return-to-existing-flow');
});

test('invalid map coordinates cannot trigger route-preview navigation', () => {
  const confirmation = resolveMapSelection(
    'drop',
    request.dropoff,
    { latitude: 91, longitude: 78.4 },
    request.pickup,
    null,
  );

  assert.equal(hasValidMapCoordinates(confirmation.drop), false);
  assert.equal(confirmation.destination, 'return-to-existing-flow');
});

test('confirming pickup then drop opens route preview and triggers route and fare calculation', async () => {
  const pickupConfirmation = resolveMapSelection(
    'pickup',
    request.pickup,
    { latitude: 17.362, longitude: 78.475 },
    null,
    null,
  );
  const dropConfirmation = resolveMapSelection(
    'drop',
    request.dropoff,
    { latitude: 17.441, longitude: 78.349 },
    pickupConfirmation.pickup,
    pickupConfirmation.drop,
  );
  const calls = [];

  assert.equal(pickupConfirmation.destination, 'return-to-existing-flow');
  assert.equal(dropConfirmation.destination, 'open-route-preview');

  const preview = await loadRidePreview({
    async computeRoute(origin, destination) {
      calls.push({ operation: 'route', origin, destination });
      return routes;
    },
    async estimateBooking(input, fareRouteToken) {
      calls.push({ operation: 'fare', input, fareRouteToken });
      return estimate;
    },
  }, {
    ...request,
    pickup: dropConfirmation.pickup,
    dropoff: dropConfirmation.drop,
  });

  assert.equal(preview.ok, true);
  assert.deepEqual(calls.map(({ operation }) => operation), ['route', 'fare']);
  assert.deepEqual(calls[0].origin, { latitude: 17.362, longitude: 78.475 });
  assert.deepEqual(calls[0].destination, { latitude: 17.441, longitude: 78.349 });
  assert.equal(calls[1].fareRouteToken, routes[0].fareRouteToken);
});

test('rental fare requests never use rental tariffs for Auto', () => {
  assert.equal(shouldUseRentalTariff('AUTO', true), false);
  assert.equal(shouldUseRentalTariff('CAB_ECO_AC', true), true);
  assert.equal(shouldUseRentalTariff('CAB_ECO_AC', false), false);
});

test('all six Cab tariffs are rental-only and normal requests omit journey type', () => {
  const cabCodes = [
    'CAB_ECO_NON_AC',
    'CAB_ECO_AC',
    'CAB_PREMIUM_NON_AC',
    'CAB_PREMIUM_AC',
    'CAB_XL_NON_AC',
    'CAB_XL_AC',
  ];
  for (const code of cabCodes) {
    assert.equal(shouldUseRentalTariff(code, true), true);
    assert.equal(shouldUseRentalTariff(code, false), false);
  }

  const normalRoundTripState = createRideBookingRequest(
    'CAB_ECO_AC',
    request.pickup,
    request.dropoff,
    [],
    undefined,
    false,
    'ROUND_TRIP',
  );
  assert.equal(normalRoundTripState?.rental, undefined);
  assert.equal(normalRoundTripState?.rentalTripType, undefined);
});

test('booking requests preserve full location details for the supported ride category', () => {
  const pickup = {
    label: 'Charminar',
    address: 'Charminar, Hyderabad, Telangana',
    latitude: 17.3616,
    longitude: 78.4747,
    placeId: 'pickup-place',
  };
  const dropoff = {
    label: 'Gachibowli',
    address: 'Gachibowli, Hyderabad, Telangana',
    latitude: 17.4401,
    longitude: 78.3489,
    placeId: 'drop-place',
  };
  const stops = [{ label: 'Madhapur', address: 'Madhapur, Hyderabad' }];
  const request = createRideBookingRequest(
    'AUTO',
    pickup,
    dropoff,
    stops,
    '2026-11-25T10:00:00.000Z',
  );

  assert.deepEqual(request, {
    serviceTypeCode: 'AUTO',
    pickup,
    dropoff,
    stops,
    scheduledAt: '2026-11-25T10:00:00.000Z',
  });
});

test('Rental requests accept only Eco, Premium, and XL AC categories', () => {
  assert.equal(createRideBookingRequest('CAB_ECO_AC', request.pickup, request.dropoff, [], undefined, true, 2)?.rental, true);
  assert.equal(createRideBookingRequest('CAB_PREMIUM_AC', request.pickup, request.dropoff, [], undefined, true, 2)?.rental, true);
  assert.equal(createRideBookingRequest('CAB_XL_AC', request.pickup, request.dropoff, [], undefined, true, 2)?.rental, true);
  assert.equal(createRideBookingRequest('CAB_ECO_NON_AC', request.pickup, request.dropoff, [], undefined, true, 2), null);
});

test('rental booking requests preserve the selected hourly package', () => {
  const twoHour = createRideBookingRequest(
    'CAB_ECO_AC',
    request.pickup,
    request.dropoff,
    [],
    undefined,
    true,
    2,
  );
  const sixHour = createRideBookingRequest(
    'CAB_ECO_AC',
    request.pickup,
    request.dropoff,
    [],
    undefined,
    true,
    6,
  );

  assert.equal(twoHour?.rentalPackageHours, 2);
  assert.equal(sixHour?.rentalPackageHours, 6);
});

test('same locations are detected by normalized coordinates rather than address text', () => {
  assert.equal(
    areSameRideCoordinates(
      { latitude: 17.36160000001, longitude: 78.47470000001 },
      { latitude: 17.36160000002, longitude: 78.47470000002 },
    ),
    true,
  );
  assert.equal(
    areSameRideCoordinates(
      { latitude: 17.3616, longitude: 78.4747 },
      { latitude: 17.361603, longitude: 78.4747 },
    ),
    false,
  );
  assert.equal(
    areSameRideCoordinates(
      { latitude: 91, longitude: 78.4747 },
      { latitude: 91, longitude: 78.4747 },
    ),
    false,
  );
});

test('same-coordinate pickup and destination block request creation, routing, and fare estimation', async () => {
  const sameLocationRequest = {
    ...request,
    pickup: { ...request.pickup, label: 'Pickup name' },
    dropoff: {
      ...request.dropoff,
      label: 'Different destination name',
      latitude: request.pickup.latitude,
      longitude: request.pickup.longitude,
    },
  };
  let apiCalls = 0;
  const api = {
    async computeRoute() {
      apiCalls += 1;
      return routes;
    },
    async estimateBooking() {
      apiCalls += 1;
      return estimate;
    },
  };

  assert.equal(
    createRideBookingRequest(
      'AUTO',
      sameLocationRequest.pickup,
      sameLocationRequest.dropoff,
      [],
    ),
    null,
  );
  await assert.rejects(
    estimateSelectedRoute(api, sameLocationRequest, routes[0]),
    { message: SAME_LOCATION_ERROR },
  );
  const result = await loadRidePreview(api, sameLocationRequest);

  assert.equal(result.ok, false);
  assert.equal(result.step, 'route');
  assert.equal(result.error.message, SAME_LOCATION_ERROR);
  assert.equal(apiCalls, 0);
});

test('map route requests strip location metadata rejected by the strict backend schema', () => {
  const origin = {
    label: 'Charminar',
    address: 'Charminar, Hyderabad',
    latitude: 17.3616,
    longitude: 78.4747,
    placeId: 'pickup-place',
  };
  const destination = {
    label: 'Gachibowli',
    address: 'Gachibowli, Hyderabad',
    latitude: 17.4401,
    longitude: 78.3489,
    placeId: 'drop-place',
  };

  assert.deepEqual(createMapRouteRequest(origin, destination), {
    origin: { latitude: 17.3616, longitude: 78.4747 },
    destination: { latitude: 17.4401, longitude: 78.3489 },
  });
});

test('Bike, Scooty and configured Cab tariffs can be booked while unpriced categories stay blocked', () => {
  assert.equal(isSupportedRideCategory('BIKE'), true);
  assert.equal(isSupportedRideCategory('SCOOTY'), true);
  assert.equal(isSupportedRideCategory('CAB_ECO_AC'), true);
  assert.equal(isSupportedRideCategory('CAB_PREMIUM_NON_AC'), true);
  assert.equal(isSupportedRideCategory('RENTALS'), false);
  assert.equal(createRideBookingRequest('RENTALS', request.pickup, request.dropoff, []), null);
  assert.equal(
    createRideBookingRequest('BIKE', request.pickup, request.dropoff, [])?.serviceTypeCode,
    'BIKE',
  );
  assert.equal(
    createRideBookingRequest('SCOOTY', request.pickup, request.dropoff, [])?.serviceTypeCode,
    'SCOOTY',
  );
  assert.equal(
    createRideBookingRequest('CAB_ECO_AC', request.pickup, request.dropoff, [])?.serviceTypeCode,
    'CAB_ECO_AC',
  );
});

test('shortest valid route is selected even when the route API returns alternatives in another order', () => {
  assert.equal(selectShortestValidRoute([routes[1], routes[0]]), routes[0]);
  assert.equal(selectShortestValidRoute([{ ...routes[0], fareRouteToken: '' }]), null);
});

test('ride preview routes the selected booking coordinates before estimating the shortest route', async () => {
  const calls = [];
  let routeCallback;
  const api = {
    async computeRoute(origin, destination) {
      calls.push({ operation: 'route', origin, destination });
      return routes;
    },
    async estimateBooking(input, fareRouteToken) {
      calls.push({ operation: 'estimate', input, fareRouteToken });
      return estimate;
    },
  };

  const result = await loadRidePreview(api, request, (loadedRoutes) => {
    routeCallback = loadedRoutes;
  });

  assert.equal(result.ok, true);
  assert.deepEqual(calls, [
    {
      operation: 'route',
      origin: { latitude: 17.3616, longitude: 78.4747 },
      destination: { latitude: 17.4401, longitude: 78.3489 },
    },
    { operation: 'estimate', input: request, fareRouteToken: 'route-token-1' },
  ]);
  assert.deepEqual(routeCallback, [routes[0]]);
  assert.equal(result.estimate, estimate);
  assert.equal(result.fareRouteToken, 'route-token-1');
  assert.equal(result.routes.length, 1);
  assert.equal(result.routes[0].distanceMeters, 13500);
});

test('switching alternatives estimates the fare using that ORS route quote', async () => {
  const estimates = [];
  const selectedEstimate = { ...estimate, distanceMeters: 14100, distanceKm: 14.1 };
  const api = {
    async estimateBooking(input, fareRouteToken) {
      estimates.push({ input, fareRouteToken });
      return fareRouteToken === 'route-token-2' ? selectedEstimate : estimate;
    },
  };

  const result = await estimateSelectedRoute(api, request, routes[1]);

  assert.deepEqual(estimates, [{ input: request, fareRouteToken: 'route-token-2' }]);
  assert.equal(result, selectedEstimate);
});

test('ride preview rejects missing or invalid coordinates before calling the API', async () => {
  let apiCalls = 0;
  const api = {
    async computeRoute() {
      apiCalls += 1;
      return routes;
    },
    async estimateBooking() {
      apiCalls += 1;
      return estimate;
    },
  };

  const missingPickup = await loadRidePreview(api, {
    ...request,
    pickup: { label: 'Charminar', address: 'Charminar, Hyderabad' },
  });
  const invalidDestination = await loadRidePreview(api, {
    ...request,
    dropoff: { ...request.dropoff, longitude: 181 },
  });

  assert.equal(missingPickup.ok, false);
  assert.equal(invalidDestination.ok, false);
  assert.equal(apiCalls, 0);
});

test('changing a selected location sends the updated coordinates for a new route', async () => {
  const routedEndpoints = [];
  const fareRequests = [];
  const api = {
    async computeRoute(origin, destination) {
      routedEndpoints.push({ origin, destination });
      return [{
        ...routes[0],
        fareRouteToken: `${origin.latitude}:${destination.latitude}:${destination.longitude}`,
      }];
    },
    async estimateBooking(input, fareRouteToken) {
      fareRequests.push({ input, fareRouteToken });
      return estimate;
    },
  };
  const changedRequest = {
    ...request,
    dropoff: { ...request.dropoff, latitude: 17.4435, longitude: 78.3772 },
  };
  const changedPickupRequest = {
    ...request,
    pickup: { ...request.pickup, latitude: 17.385, longitude: 78.4867 },
  };

  await loadRidePreview(api, request);
  await loadRidePreview(api, changedRequest);
  await loadRidePreview(api, changedPickupRequest);

  assert.deepEqual(routedEndpoints, [
    {
      origin: { latitude: 17.3616, longitude: 78.4747 },
      destination: { latitude: 17.4401, longitude: 78.3489 },
    },
    {
      origin: { latitude: 17.3616, longitude: 78.4747 },
      destination: { latitude: 17.4435, longitude: 78.3772 },
    },
    {
      origin: { latitude: 17.385, longitude: 78.4867 },
      destination: { latitude: 17.4401, longitude: 78.3489 },
    },
  ]);
  assert.deepEqual(
    fareRequests.map(({ input, fareRouteToken }) => ({
      pickup: {
        latitude: input.pickup.latitude,
        longitude: input.pickup.longitude,
      },
      dropoff: {
        latitude: input.dropoff.latitude,
        longitude: input.dropoff.longitude,
      },
      fareRouteToken,
    })),
    [
      {
        pickup: { latitude: 17.3616, longitude: 78.4747 },
        dropoff: { latitude: 17.4401, longitude: 78.3489 },
        fareRouteToken: '17.3616:17.4401:78.3489',
      },
      {
        pickup: { latitude: 17.3616, longitude: 78.4747 },
        dropoff: { latitude: 17.4435, longitude: 78.3772 },
        fareRouteToken: '17.3616:17.4435:78.3772',
      },
      {
        pickup: { latitude: 17.385, longitude: 78.4867 },
        dropoff: { latitude: 17.4401, longitude: 78.3489 },
        fareRouteToken: '17.385:17.4401:78.3489',
      },
    ],
  );
});

test('route failures and empty routes prevent fare estimation', async () => {
  let estimateCalls = 0;
  const failingApi = {
    async computeRoute() {
      throw new Error('Route provider timed out.');
    },
    async estimateBooking() {
      estimateCalls += 1;
      return estimate;
    },
  };
  const emptyApi = {
    async computeRoute() {
      return [];
    },
    async estimateBooking() {
      estimateCalls += 1;
      return estimate;
    },
  };

  const timeout = await loadRidePreview(failingApi, request);
  const noRoute = await loadRidePreview(emptyApi, request);

  assert.equal(timeout.ok, false);
  assert.equal(timeout.step, 'route');
  assert.equal(noRoute.ok, false);
  assert.equal(noRoute.step, 'route');
  assert.equal(estimateCalls, 0);
});

test('fare-estimate failure is reported after route resolution', async () => {
  const calls = [];
  const result = await loadRidePreview({
    async computeRoute() {
      calls.push('route');
      return routes;
    },
    async estimateBooking() {
      calls.push('estimate');
      throw new Error('Estimate unavailable.');
    },
  }, request);

  assert.deepEqual(calls, ['route', 'estimate']);
  assert.equal(result.ok, false);
  assert.equal(result.step, 'fare');
});
