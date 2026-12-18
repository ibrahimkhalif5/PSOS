export const calendarListReadonlyScope =
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
export const calendarEventsReadonlyScope =
  'https://www.googleapis.com/auth/calendar.events.readonly';
export const calendarEventsWriteScope =
  'https://www.googleapis.com/auth/calendar.events';
export const userEmailScope = 'https://www.googleapis.com/auth/userinfo.email';

export const calendarReadScopes = [
  calendarListReadonlyScope,
  calendarEventsReadonlyScope,
  userEmailScope
];
