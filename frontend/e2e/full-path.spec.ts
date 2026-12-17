import { expect, test } from '@playwright/test'
import { expectContrast } from './contrast.ts'

type Day = { date: string; slots: { free: boolean }[] }
const dayName = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

// Its own type and guest: other tests book on the same server, in any order
const title = 'Полный путь'
const guest = 'Ольга Полный Путь'
const email = 'olga.full-path@example.com'

test('the owner creates a type, a guest books it, and the owner sees the booking among the upcoming ones', async ({
  page,
}) => {
  await page.goto('/admin/event-types')
  await expectContrast(page)
  await page.getByLabel('ID', { exact: true }).fill('full-path')
  await page.getByLabel('Название').fill(title)
  await page.getByLabel('Описание').fill('Тип браузерного теста полного пути.')
  await page.getByLabel('Длительность, мин').fill('30')
  await page.getByRole('button', { name: 'Создать' }).click()
  await expect(page.getByRole('alert')).toHaveText(`Тип «${title}» создан`)
  await expectContrast(page)

  await page.getByRole('link', { name: 'Записаться', exact: true }).click()
  // A card's link is named by its whole text, which starts with the title
  await page.getByRole('link', { name: new RegExp(`^${title}`) }).click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()

  // The window starts with the server's today; the days around it in the full weeks are inactive, and today's slots may be past
  const window: Day[] = await (await page.request.get('/api/event-types/full-path/slots')).json()
  const free = window.slice(1).find((d) => d.slots.some((slot) => slot.free))!
  const dayLabel = dayName.format(new Date(free.date))
  const day = page.getByRole('button', { name: new RegExp(`^${dayLabel}, \\d+ св\\.$`) })
  // «вторник, 15 декабря, 18 св.» is shown as «вторник, 15 декабря» after the booking
  const date = (await day.getAttribute('aria-label'))?.replace(/, \d+ св\.$/, '') ?? ''
  await day.click()
  await expectContrast(page)
  // Ends by 10:00, clear of the conflict test's 10:00–11:00 on the same day
  await page.getByRole('button', { name: '09:00 – 09:30, Свободно' }).click()
  await expectContrast(page)
  await page.getByLabel('Имя').fill(guest)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Записаться', exact: true }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })).toBeVisible()
  for (const text of [`${title}, 30 мин`, date, '09:00–09:30', 'Время указано по Нью-Йорку']) {
    await expect(page.getByText(text, { exact: true })).toBeVisible()
  }
  await expectContrast(page)

  await page.getByRole('link', { name: 'Админка' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Предстоящие записи' })).toBeVisible()
  const card = page.getByRole('listitem').filter({ hasText: guest })
  for (const text of [`${title}, 30 мин`, date, '09:00–09:30', guest]) {
    await expect(card.getByText(text, { exact: true })).toBeVisible()
  }
  await expect(card.getByRole('link', { name: email })).toHaveAttribute('href', `mailto:${email}`)
  await expectContrast(page)
})
