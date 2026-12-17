import type { Weekday } from './client'

// Every time is the owner's, in New York, whatever the browser's time zone is
export const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' })
// A date has no time of day: new Date('2026-12-14') is its midnight in UTC, so it is read back in UTC
export const dayName = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
// The same words for the day of an instant, which is the owner's day
export const instantDayName = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'America/New_York',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

export const weekdays: [Weekday, string][] = [
  ['mon', 'Пн'],
  ['tue', 'Вт'],
  ['wed', 'Ср'],
  ['thu', 'Чт'],
  ['fri', 'Пт'],
  ['sat', 'Сб'],
  ['sun', 'Вс'],
]
