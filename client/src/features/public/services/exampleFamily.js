import {
  Bell,
  CalendarDays,
  Clock3,
  CreditCard,
  FileText,
  Mail,
  UsersRound,
} from 'lucide-react'

// Example wording only, from the same week as the homepage reel. None of this is live account data.
export const exampleWeek = [
  { icon: Mail, tone: 'teal', title: 'School trip', detail: 'Thursday, 9:00 AM' },
  { icon: FileText, tone: 'terracotta', title: 'Permission form', detail: 'Due Friday' },
  {
    icon: CalendarDays,
    tone: 'olive',
    title: 'Soccer practice',
    detail: 'Saturday, 10:30 AM',
  },
  { icon: CreditCard, tone: 'yellow', title: 'Costume fee', detail: 'Due Dec 1' },
]

export const steps = [
  {
    tone: 'teal',
    title: 'Connect what you already use.',
    examples: [
      {
        icon: Mail,
        tone: 'terracotta',
        title: 'Gmail',
        detail: 'School and activity messages',
      },
      {
        icon: CalendarDays,
        tone: 'yellow',
        title: 'Google Calendar',
        detail: 'The calendars you pick',
      },
    ],
  },
  {
    tone: 'yellow',
    title: 'ParentsOS finds what matters.',
    examples: [
      {
        icon: UsersRound,
        tone: 'teal',
        title: 'School trip',
        detail: 'For Treva, Thursday 9:00 AM',
      },
      {
        icon: CalendarDays,
        tone: 'olive',
        title: 'Soccer practice',
        detail: 'For Treva, Saturday 10:30 AM',
      },
    ],
  },
  {
    tone: 'terracotta',
    title: 'You get a heads-up before it’s urgent.',
    examples: [
      {
        icon: Bell,
        tone: 'yellow',
        title: 'Permission form',
        detail: 'Due Friday, still time to sign',
      },
      {
        icon: Clock3,
        tone: 'teal',
        title: 'Leave by 8:20 AM',
        detail: 'For the school trip',
      },
    ],
  },
]
