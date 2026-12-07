import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFutureScheduleDate,
  validateScheduleDateTime,
} from '../src/booking/schedule.ts';

const date = new Date(2026, 11, 8);

test('default 00 minutes produce a valid future AM schedule', () => {
  const scheduled = createFutureScheduleDate(date, '07', '00', 'AM', new Date(2026, 11, 8, 6, 59).getTime());
  assert.equal(scheduled?.getHours(), 7);
  assert.equal(scheduled?.getMinutes(), 0);
});

test('PM and custom minutes are converted and retained', () => {
  const scheduled = createFutureScheduleDate(date, '11', '45', 'PM', new Date(2026, 11, 8, 11, 44).getTime());
  assert.equal(scheduled?.getHours(), 23);
  assert.equal(scheduled?.getMinutes(), 45);
});

test('invalid input and past schedule times are rejected', () => {
  const now = new Date(2026, 11, 8, 7).getTime();
  assert.equal(createFutureScheduleDate(date, '07', '00', 'AM', now), null);
  assert.equal(createFutureScheduleDate(date, '13', '00', 'PM', now), null);
  assert.equal(createFutureScheduleDate(date, '07', '60', 'AM', now), null);
  assert.equal(createFutureScheduleDate(null, '08', '30', 'AM', now), null);
});

test('schedule validation distinguishes a past date and a past time today', () => {
  const now = new Date(2026, 11, 8, 11, 30).getTime();
  const yesterday = new Date(2026, 11, 7);
  const today = new Date(2026, 11, 8);

  assert.equal(validateScheduleDateTime(yesterday, '07', '00', 'PM', now).reason, 'past-date');
  assert.equal(validateScheduleDateTime(today, '10', '00', 'AM', now).reason, 'past-time');

  const futureTime = validateScheduleDateTime(today, '07', '00', 'PM', now);
  assert.equal(futureTime.reason, null);
  assert.equal(futureTime.scheduledDate?.getHours(), 19);
  assert.equal(futureTime.scheduledDate?.getMinutes(), 0);
});
