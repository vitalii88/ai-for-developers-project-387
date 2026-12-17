import { expect, test } from '@playwright/test'
import { expectContrast } from './contrast.ts'

type Day = { date: string; slots: { start: string; free: boolean }[] }

// Its own 60-minute type. The full-path test books before 10:00 on the same day, so 10:00–11:00 is this test's.
const hour = { id: 'conflict-hour', title: 'Час для конфликта', description: 'Тип браузерного теста конфликта.', durationMinutes: 60 }
const dayName = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

// A phone: the form sits a screen below the slot list, so the message must come into view by itself
test.use({ viewport: { width: 375, height: 667 } })

test('a slot taken while the guest fills the form: the guest sees why, the slot is busy and the form keeps the data', async ({
  page,
  request,
}) => {
  expect((await request.post('/api/event-types', { data: hour })).status()).toBe(201)
  const days: Day[] = await (await request.get(`/api/event-types/${hour.id}/slots`)).json()
  // The window starts with the owner's today; the first active day after it, whatever the time and the day of the week
  const day = days.slice(1).find((d) => d.slots.some((slot) => slot.free))!

  await page.goto(`/book/${hour.id}`)
  await page.getByRole('button', { name: new RegExp(`^${dayName.format(new Date(day.date))}, \\d+ св\\.$`) }).click()
  await page.getByRole('button', { name: '10:00 – 11:00, Свободно' }).click()
  await page.getByLabel('Имя').fill('Пётр Конфликт')
  await page.getByLabel('Email').fill('petr.conflict@example.com')

  // Meanwhile someone books intro-call at 10:30 on the real server: data, not a faked answer
  const introDays: Day[] = await (await request.get('/api/event-types/intro-call/slots')).json()
  // Slot times come in New York time with its offset, so the clock time is the text after the date
  const start = introDays.find((d) => d.date === day.date)?.slots.find((slot) => slot.start.slice(11, 16) === '10:30')?.start
  const other = { start, name: 'Другой гость', email: 'other.conflict@example.com' }
  expect((await request.post('/api/event-types/intro-call/bookings', { data: other })).status()).toBe(201)

  const address = page.url()
  const send = page.getByRole('button', { name: 'Записаться', exact: true })
  await send.click()

  const message = page.getByRole('group', { name: /^Слоты, / }).getByRole('alert')
  await expect(message).toHaveText('Слот 10:00–11:00 уже заняли, пока вы оформляли запись. Выберите другой свободный слот.')
  await expect(message).toBeInViewport()
  await expectContrast(page)
  await expect(page.getByRole('button', { name: '10:00 – 11:00, Занято' })).toBeDisabled()
  await expect(page.getByLabel('Имя')).toHaveValue('Пётр Конфликт')
  await expect(page.getByLabel('Email')).toHaveValue('petr.conflict@example.com')
  // Neither the send nor the re-read moves the guest
  expect(page.url()).toBe(address)
  await expect(send).toBeFocused()
})
