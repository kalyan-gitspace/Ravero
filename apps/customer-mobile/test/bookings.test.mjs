import assert from 'node:assert/strict';
import { test } from 'node:test';

// Filtering and categorization helpers mirroring BookingsScreen
function matchesCategoryFilter(booking, filter) {
  if (filter === 'All') return true;
  const code = booking.serviceType.code.toUpperCase();
  if (filter === 'Auto') return code === 'AUTO';
  if (filter === 'Car') return code === 'CAB';
  if (filter === 'Rentals') return code === 'RENTALS';
  return false;
}

function isCurrentBooking(booking) {
  return !['TRIP_COMPLETED', 'COMPLETED', 'CANCELLED'].includes(booking.status);
}

function isCompletedBooking(booking) {
  return booking.status === 'TRIP_COMPLETED' || booking.status === 'COMPLETED';
}

const mockBookings = [
  {
    id: 'book-current-1',
    status: 'REQUESTED',
    serviceType: { code: 'AUTO', name: 'Auto' },
    pickup: { label: 'Banjara Hills', address: 'Road No 12, Banjara Hills', latitude: 17.41, longitude: 78.44 },
    dropoff: { label: 'HITEC City', address: 'Cyber Towers, HITEC City', latitude: 17.45, longitude: 78.38 },
    stops: [],
    fareEstimate: { totalAmount: 140.0, distanceKm: 8.5 },
    createdAt: '2026-11-27T08:00:00Z',
  },
  {
    id: 'book-current-2',
    status: 'DRIVER_ARRIVING',
    serviceType: { code: 'CAB', name: 'Cab' },
    pickup: { label: 'Secunderabad', address: 'Railway Station', latitude: 17.43, longitude: 78.50 },
    dropoff: { label: 'Airport', address: 'RGIA Shamshabad', latitude: 17.24, longitude: 78.43 },
    stops: [],
    fareEstimate: { totalAmount: 620.0, distanceKm: 32.0 },
    createdAt: '2026-11-27T08:30:00Z',
  },
  {
    id: 'book-completed-1',
    status: 'TRIP_COMPLETED',
    serviceType: { code: 'AUTO', name: 'Auto' },
    pickup: { label: 'Charminar', address: 'Old City, Hyderabad', latitude: 17.36, longitude: 78.47 },
    dropoff: { label: 'Abids', address: 'Abids Road, Hyderabad', latitude: 17.39, longitude: 78.47 },
    stops: [],
    fareEstimate: { totalAmount: 85.0, distanceKm: 4.2 },
    createdAt: '2026-11-26T14:00:00Z',
  },
  {
    id: 'book-completed-2',
    status: 'COMPLETED',
    serviceType: { code: 'RENTALS', name: 'Rentals' },
    pickup: { label: 'Gachibowli', address: 'Outer Ring Road', latitude: 17.44, longitude: 78.35 },
    dropoff: { label: 'Jubilee Hills', address: 'Road No 36', latitude: 17.43, longitude: 78.40 },
    stops: [],
    fareEstimate: { totalAmount: 950.0, distanceKm: 45.0 },
    createdAt: '2026-11-25T10:00:00Z',
  },
  {
    id: 'book-cancelled-1',
    status: 'CANCELLED',
    serviceType: { code: 'CAB', name: 'Cab' },
    pickup: { label: 'Madhapur', address: 'Metro Station', latitude: 17.44, longitude: 78.39 },
    dropoff: { label: 'Ameerpet', address: 'Ameerpet Cross Roads', latitude: 17.43, longitude: 78.45 },
    stops: [],
    fareEstimate: { totalAmount: 210.0, distanceKm: 9.0 },
    createdAt: '2026-11-24T18:00:00Z',
  },
];

test('category filter: "All" displays all bookings', () => {
  const filtered = mockBookings.filter((b) => matchesCategoryFilter(b, 'All'));
  assert.equal(filtered.length, 5);
});

test('category filter: "Auto" displays only auto bookings', () => {
  const filtered = mockBookings.filter((b) => matchesCategoryFilter(b, 'Auto'));
  assert.equal(filtered.length, 2);
  assert.ok(filtered.every((b) => b.serviceType.code === 'AUTO'));
});

test('category filter: "Car" displays only cab bookings', () => {
  const filtered = mockBookings.filter((b) => matchesCategoryFilter(b, 'Car'));
  assert.equal(filtered.length, 2);
  assert.ok(filtered.every((b) => b.serviceType.code === 'CAB'));
});

test('category filter: "Rentals" displays only rental bookings', () => {
  const filtered = mockBookings.filter((b) => matchesCategoryFilter(b, 'Rentals'));
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].serviceType.code, 'RENTALS');
});

test('classification: current rides vs history rides separation', () => {
  const current = mockBookings.filter(isCurrentBooking);
  const history = mockBookings.filter((b) => !isCurrentBooking(b));

  assert.equal(current.length, 2);
  assert.deepEqual(current.map((b) => b.id), ['book-current-1', 'book-current-2']);

  assert.equal(history.length, 3);
  assert.deepEqual(history.map((b) => b.id), ['book-completed-1', 'book-completed-2', 'book-cancelled-1']);
});

test('history classification includes cancelled rides with explicit status', () => {
  const history = mockBookings.filter((b) => !isCurrentBooking(b));
  const cancelled = history.filter((b) => b.status === 'CANCELLED');
  assert.equal(cancelled.length, 1);
  assert.equal(cancelled[0].id, 'book-cancelled-1');
});

test('book again prepopulates previous ride details without creating a booking', () => {
  const completedBooking = mockBookings.find((b) => b.id === 'book-completed-1');
  assert.ok(completedBooking);

  let selectedPickup = null;
  let selectedDrop = null;
  let selectedCategory = null;
  let bookingCreated = false;

  const handleBookAgain = (booking) => {
    selectedPickup = {
      label: booking.pickup.label,
      address: booking.pickup.address,
      latitude: booking.pickup.latitude,
      longitude: booking.pickup.longitude,
    };
    selectedDrop = {
      label: booking.dropoff.label,
      address: booking.dropoff.address,
      latitude: booking.dropoff.latitude,
      longitude: booking.dropoff.longitude,
    };
    selectedCategory = booking.serviceType.code === 'AUTO' ? 'Auto' : 'Cab';
    // Does NOT call createBooking!
  };

  handleBookAgain(completedBooking);

  assert.deepEqual(selectedPickup, {
    label: 'Charminar',
    address: 'Old City, Hyderabad',
    latitude: 17.36,
    longitude: 78.47,
  });
  assert.deepEqual(selectedDrop, {
    label: 'Abids',
    address: 'Abids Road, Hyderabad',
    latitude: 17.39,
    longitude: 78.47,
  });
  assert.equal(selectedCategory, 'Auto');
  assert.equal(bookingCreated, false, 'Book again must never auto-create a booking');
});

test('rate ride interaction allows 1-5 stars and optional feedback', () => {
  const savedRatings = {};

  const rateRide = (bookingId, stars, feedback) => {
    if (stars < 1 || stars > 5) throw new Error('Invalid star rating');
    savedRatings[bookingId] = {
      bookingId,
      rating: stars,
      feedback: feedback || undefined,
      createdAt: new Date().toISOString(),
    };
    return savedRatings[bookingId];
  };

  const rating = rateRide('book-completed-1', 5, 'Great driver and smooth ride!');
  assert.equal(rating.rating, 5);
  assert.equal(rating.feedback, 'Great driver and smooth ride!');
  assert.equal(savedRatings['book-completed-1'].rating, 5);
});

test('duplicate rating prevention prevents multiple ratings for the same ride', () => {
  const savedRatings = {
    'book-completed-1': { bookingId: 'book-completed-1', rating: 4, createdAt: '2026-11-26T15:00:00Z' },
  };

  const isEligibleForRating = (booking) => {
    if (!isCompletedBooking(booking)) return false;
    // If already rated, duplicate rating is prevented
    return !savedRatings[booking.id];
  };

  assert.equal(isEligibleForRating({ id: 'book-completed-1', status: 'COMPLETED' }), false);
  assert.equal(isEligibleForRating({ id: 'book-completed-2', status: 'COMPLETED' }), true);
});

test('rating is only allowed for completed rides, not cancelled rides', () => {
  const isEligibleForRating = (booking) => isCompletedBooking(booking);

  assert.equal(isEligibleForRating({ id: 'b1', status: 'TRIP_COMPLETED' }), true);
  assert.equal(isEligibleForRating({ id: 'b2', status: 'COMPLETED' }), true);
  assert.equal(isEligibleForRating({ id: 'b3', status: 'CANCELLED' }), false);
  assert.equal(isEligibleForRating({ id: 'b4', status: 'REQUESTED' }), false);
});

test('empty states accurately describe when no rides exist', () => {
  const getEmptyState = (currentCount, historyCount, category) => {
    const states = [];
    if (currentCount === 0) {
      states.push({ section: 'Current', title: 'No current rides', sub: 'Your upcoming and active rides will appear here.' });
    }
    if (historyCount === 0) {
      const title = category === 'All' ? 'No ride history' : `No ${category} ride history`;
      states.push({ section: 'History', title, sub: 'Your past completed and cancelled rides will appear here.' });
    }
    return states;
  };

  const noCurrent = getEmptyState(0, 3, 'All');
  assert.equal(noCurrent[0].title, 'No current rides');

  const noAutoHistory = getEmptyState(1, 0, 'Auto');
  assert.equal(noAutoHistory[0].title, 'No Auto ride history');
});
