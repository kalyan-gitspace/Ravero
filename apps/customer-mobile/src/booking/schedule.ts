export type Meridiem = 'AM' | 'PM';

export type ScheduleDateTimeValidation = {
  scheduledDate: Date | null;
  reason: 'incomplete' | 'past-date' | 'past-time' | null;
};

export function validateScheduleDateTime(
  date: Date | null,
  hoursInput: string,
  minutesInput: string,
  meridiem: Meridiem | null,
  now = Date.now(),
): ScheduleDateTimeValidation {
  if (!date || !Number.isFinite(date.getTime())) {
    return { scheduledDate: null, reason: 'incomplete' };
  }

  const currentDate = new Date(now);
  const today = new Date(
    currentDate.getFullYear(),
    currentDate.getMonth(),
    currentDate.getDate(),
  );
  const selectedDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (selectedDay.getTime() < today.getTime()) {
    return { scheduledDate: null, reason: 'past-date' };
  }

  if (
    !/^(0[1-9]|1[0-2])$/.test(hoursInput) ||
    !/^[0-5][0-9]$/.test(minutesInput) ||
    !meridiem
  ) {
    return { scheduledDate: null, reason: 'incomplete' };
  }

  const hours = Number(hoursInput);
  const hour24 = meridiem === 'PM' ? (hours % 12) + 12 : hours % 12;
  const scheduled = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hour24,
    Number(minutesInput),
  );
  return scheduled.getTime() > now
    ? { scheduledDate: scheduled, reason: null }
    : { scheduledDate: null, reason: 'past-time' };
}

export function createFutureScheduleDate(
  date: Date | null,
  hoursInput: string,
  minutesInput: string,
  meridiem: Meridiem | null,
  now = Date.now(),
): Date | null {
  return validateScheduleDateTime(date, hoursInput, minutesInput, meridiem, now).scheduledDate;
}
