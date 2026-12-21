import { expect, test } from '@playwright/test'
import { expectContrast } from './contrast.ts'

type Day = { date: string; slots: { start: string; free: boolean }[] }
const dayName = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

// Its own type and guest: other tests book on the same server, on the first active day at 09:00 and 10:00
const eventType = { id: 'phone-path', title: 'Путь с телефоном', description: 'Тип браузерного теста пути с телефоном.', durationMinutes: 30 }
const guest = 'Ольга Телефонная'
const email = 'olga.phone@example.com'
const phone = '+1 (555) 123-45-67'

test('a guest books with a phone, sees it on the confirmation, and the owner sees a tel link', async ({ page, request }) => {
  expect((await request.post('/api/event-types', { data: eventType })).status()).toBe(201)
  const days: Day[] = await (await request.get(`/api/event-types/${eventType.id}/slots`)).json()
  const day = days.slice(1).find((d) => d.slots.some((slot) => slot.start.slice(11, 16) === '12:00' && slot.free))!

  await page.goto(`/book/${eventType.id}`)
  await expect(page.getByRole('heading', { level: 1, name: eventType.title })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(`^${dayName.format(new Date(day.date))}, \\d+ св\\.$`) }).click()
  await page.getByRole('button', { name: '12:00 – 12:30, Свободно' }).click()
  await expectContrast(page)
  await page.getByLabel('Имя').fill(guest)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Телефон').fill(phone)
  await page.getByRole('button', { name: 'Записаться', exact: true }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })).toBeVisible()
  await expect(page.getByText(phone, { exact: true })).toBeVisible()
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0)
  await expectContrast(page)

  await page.getByRole('link', { name: 'Админка' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Предстоящие записи' })).toBeVisible()
  const card = page.getByRole('listitem').filter({ hasText: guest })
  await expect(card.getByRole('link', { name: phone, exact: true })).toHaveAttribute('href', 'tel:+15551234567')
  await expectContrast(page)
})
