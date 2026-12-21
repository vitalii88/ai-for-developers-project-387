import type { BookingInput, EventType, WorkingTimeInput } from './client'

// The rules and texts match backend/validate.go; api/validation-cases.json holds the cases both pass

export type FieldErrors<V> = Partial<Record<keyof V, string>>

// Characters as code points, the way Go counts runes, not UTF-16 units; the caller trims s first
function textFits(s: string, maxChars: number) {
  const n = [...s].length
  return n >= 1 && n <= maxChars
}

// What the form holds: NumberInput gives a string while the field is empty
export type EventTypeValues = Omit<EventType, 'durationMinutes'> & { durationMinutes: number | string }

// A repeated id needs the server, which answers with that field error
export function validateEventType(values: EventTypeValues): FieldErrors<EventTypeValues> {
  const errors: FieldErrors<EventTypeValues> = {}
  const id = values.id.trim()
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 50) {
    errors.id = 'Только строчные латинские буквы, цифры и дефис между ними, до 50 символов'
  }
  if (!textFits(values.title.trim(), 100)) {
    errors.title = 'Введите название, до 100 символов'
  }
  if (!textFits(values.description.trim(), 500)) {
    errors.description = 'Введите описание, до 500 символов'
  }
  const minutes = values.durationMinutes
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 5 || minutes > 1260) {
    errors.durationMinutes = 'Целое число минут от 5 до 1260'
  }
  return errors
}

// Zero-padded HH:MM strings compare in time order, so no parsing; 24:00, the end of the day, only as the end
export function validateWorkingTime(values: WorkingTimeInput): FieldErrors<WorkingTimeInput> {
  const errors: FieldErrors<WorkingTimeInput> = {}
  if (values.days.length === 0) {
    errors.days = 'Выберите хотя бы один день'
  }
  const fromOk = /^([01][0-9]|2[0-3]):[03]0$/.test(values.from) && values.from >= '03:00'
  if (!fromOk) {
    errors.from = 'Время от 03:00 до 23:30 с шагом 30 минут'
  }
  // A wrong from has its own error, so to is not compared with it
  if (!/^(([01][0-9]|2[0-3]):[03]0|24:00)$/.test(values.to) || (fromOk && values.to <= values.from)) {
    errors.to = 'Время позже начала, до 24:00 с шагом 30 минут'
  }
  return errors
}

// What the booking form holds: the chosen slot's start and the guest's fields, empty phone and comment for none
export type BookingValues = Required<BookingInput>

// The phone rules match backend/validate.go: up to 30 characters, allowed symbols and at least 5 digits
function validPhone(s: string) {
  return [...s].length <= 30 && /^[0-9 +()-]+$/.test(s) && (s.match(/[0-9]/g)?.length ?? 0) >= 5
}

// The browser's (WHATWG) email rule, with at least two domain labels
const email =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/

// Whether start gives a slot needs the server, which refuses an unavailable slot
export function validateBooking(values: BookingValues): FieldErrors<BookingValues> {
  const errors: FieldErrors<BookingValues> = {}
  if (!textFits(values.name.trim(), 100)) {
    errors.name = 'Введите имя, до 100 символов'
  }
  // The pattern takes only ASCII, so .length counts its characters
  const address = values.email.trim()
  if (address.length > 254 || !email.test(address)) {
    errors.email = 'Введите email вида name@example.com'
  }
  const phone = values.phone.trim()
  if (phone !== '' && !validPhone(phone)) {
    errors.phone = 'Введите телефон, например +1 555 123-4567'
  }
  // Empty is no comment
  if ([...values.comment.trim()].length > 500) {
    errors.comment = 'Комментарий — до 500 символов'
  }
  return errors
}
