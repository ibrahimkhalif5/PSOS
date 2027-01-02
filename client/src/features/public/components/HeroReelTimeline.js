// Length of one loop, and the moment shown as a still picture, in seconds.
export const LOOP = 19
export const STATIC_T = 16.6

// Example wording only. None of this is live account data.
// [source type, source label, title, time]
export const MSGS = [
  ['email', 'Greenwood Elementary', 'School trip announcement — Grade 4', 'now'],
  ['email', 'Greenwood Elementary', 'Permission form due Friday', '2m'],
  ['school', 'School app', 'New message from Ms. Patel', 'now'],
  ['school', 'School app', 'Picture day is Thursday', '5m'],
  ['cal', 'Calendar', 'Dentist — Treva, 3:30 PM', '15m'],
  ['cal', 'Calendar', 'Parent-teacher interviews tomorrow', '1h'],
  ['team', 'Team app', 'Soccer practice moved to 10:30', 'now'],
  ['team', 'Team app', 'Snack schedule: your turn Saturday', '3m'],
  ['dance', 'Dance studio', 'Costume fee due Dec 1', '10m'],
  ['dance', 'Dance studio', 'Extra rehearsal added Sunday', 'now'],
  ['chat', 'Group chat', '12 new messages in Grade 4 Parents', 'now'],
  ['chat', 'Coach Mike', 'Can you drive Saturday?', '1m'],
  ['pay', 'School cash', 'Payment deadline Nov 28', '1d'],
  ['bell', 'Reminders', 'Sign reading log', 'now'],
  ['email', 'Daycare', 'Early pickup Friday — PD day', '20m'],
  ['cal', 'Calendar', 'Library books due', '2h'],
]
// [source type, title, when, needs attention]
export const WEEK = [
  ['email', 'School trip', 'Thursday · 9:00 AM', false],
  ['email', 'Permission form', 'Due Friday', true],
  ['team', 'Soccer practice', 'Saturday · 10:30 AM', false],
  ['dance', 'Costume fee', 'Due Dec 1', true],
]

// One calendar item → what ParentsOS suggests from it, grouped by when to do it.
// Each group: [icon, colour, when, [[item icon, item text], ...]]
export const SOURCE = {
  dow: 'THU',
  day: '4',
  title: 'School trip — Nature Centre',
  sub: '9:00 AM – 2:30 PM · Grade 4 · Treva',
  from: 'From a Greenwood Elementary email',
}
export const SUGGEST = [
  ['clip', '#aa874e', 'By Wednesday', [['clip', 'Submit permission form + $15 fee']]],
  [
    'moon',
    '#78523b',
    'Night before',
    [
      ['book', '10-min review of habitat lesson'],
      ['bag', 'Pack lunch, water, rain jacket, sneakers'],
    ],
  ],
  ['car', '#1c4248', 'Day of trip', [['car', 'Leave home by 8:20 AM']]],
]
export const SUGGEST_COUNT = SUGGEST.reduce((n, g) => n + g[3].length, 0)
