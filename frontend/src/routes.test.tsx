import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { expect, test } from 'vitest'
import type { ApiError, Booking, BookingInput, Day, EventType, Slot, WorkingTime, WorkingTimeInput } from './client'
import { client } from './client/client.gen'
import { routes } from './routes'

function renderAt(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
}

// The generated client gets this response instead of the network; the SDK and loaders run for real
function respond(status: number, body: EventType[] | Booking[] | ApiError) {
  client.setConfig({ fetch: async () => Response.json(body, { status }) })
}

const workingTime: WorkingTime = {
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  from: '09:00',
  to: '18:00',
  timeZone: 'America/New_York',
}

// Answers the read of any page: the working time on its address, an empty list on the others
function respondToReads() {
  client.setConfig({
    fetch: async (request) =>
      Response.json(new URL((request as Request).url).pathname === '/api/working-time' ? workingTime : []),
  })
}

const introCall: EventType = {
  id: 'intro-call',
  title: 'Знакомство',
  description: 'Короткий звонок, чтобы познакомиться и обсудить вашу задачу.',
  durationMinutes: 30,
}

// getBy*/findBy* throw when the element is missing, so they are the assertions
test('home page shows the service, its pitch and why it is convenient', () => {
  renderAt('/')

  const headings = within(screen.getByRole('main')).getAllByRole('heading', { level: 1 })
  expect(headings.map((h) => h.textContent)).toEqual(['Запись на звонок'])
  screen.getByText('Запись за минуту')
  screen.getByText(
    'Хватит переписываться в поисках удобного времени: откройте календарь, выберите свободное окно — и звонок назначен.',
  )
  screen.getByRole('heading', { level: 2, name: 'Почему это удобно' })
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Свободное время на 14 дней вперёд',
    'Длительность звонка под вашу задачу',
    'Записи не пересекаются: одно время — одна запись',
  ])
})

test('the logo leads home, and the tab is named after the service again', async () => {
  respond(200, [])
  renderAt('/admin')

  fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Запись на звонок' }))

  await screen.findByRole('heading', { level: 1, name: 'Запись на звонок' })
  expect(document.title).toBe('Запись на звонок')
})

test('the call-to-action button opens the booking page', async () => {
  respond(200, [])
  renderAt('/')

  fireEvent.click(screen.getByRole('link', { name: 'Записаться на звонок' }))

  await screen.findByRole('heading', { level: 1, name: 'Выберите тип события' })
})

test('the header button opens the booking page', async () => {
  respond(200, [])
  renderAt('/')

  fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Записаться' }))

  await screen.findByRole('heading', { level: 1, name: 'Выберите тип события' })
})

test('the admin link opens the upcoming bookings', async () => {
  respond(200, [])
  renderAt('/')

  fireEvent.click(screen.getByRole('link', { name: 'Админка' }))

  await screen.findByRole('heading', { level: 1, name: 'Предстоящие записи' })
})

test('the admin row marks the current page and leads to the other admin pages', async () => {
  respondToReads()
  renderAt('/admin/event-types')

  await screen.findByRole('heading', { level: 1, name: 'Типы событий' })
  const row = screen.getByRole('navigation', { name: 'Админка' })
  expect(within(row).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('aria-current')])).toEqual([
    ['Предстоящие записи', null],
    ['Типы событий', 'page'],
    ['Рабочее время', null],
  ])

  fireEvent.click(within(row).getByRole('link', { name: 'Рабочее время' }))

  await screen.findByRole('heading', { level: 1, name: 'Рабочее время' })
})

test('the admin row marks the upcoming bookings as current on /admin/ with a trailing slash', async () => {
  respond(200, [])
  renderAt('/admin/')

  within(await screen.findByRole('navigation', { name: 'Админка' })).getByRole('link', {
    name: 'Предстоящие записи',
    current: 'page',
  })
})

test.each([
  ['/', 'Запись на звонок'],
  ['/admin', 'Предстоящие записи — Запись на звонок'],
  ['/admin/event-types', 'Типы событий — Запись на звонок'],
  ['/admin/working-time', 'Рабочее время — Запись на звонок'],
  ['/no-such-page', 'Страница не найдена — Запись на звонок'],
])('%s has one main heading, and the tab is named after it', async (path, title) => {
  respondToReads()
  renderAt(path)

  expect(await screen.findAllByRole('heading', { level: 1 })).toHaveLength(1)
  expect(document.title).toBe(title)
})

test('a navigation moves the focus to the new main heading, the first load does not', async () => {
  respond(200, [])
  renderAt('/')
  expect(screen.getByRole('heading', { level: 1, name: 'Запись на звонок' }).matches(':focus')).toBe(false)

  fireEvent.click(screen.getByRole('link', { name: 'Админка' }))

  const heading = await screen.findByRole('heading', { level: 1, name: 'Предстоящие записи' })
  expect(heading.matches(':focus')).toBe(true)
})

test('an unknown address shows "not found" with a way home', async () => {
  renderAt('/no-such-page')

  screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })
  fireEvent.click(screen.getByRole('link', { name: 'На главную' }))

  await screen.findByRole('heading', { level: 1, name: 'Запись на звонок' })
})

test('an unknown admin address shows "not found" without the admin row', () => {
  renderAt('/admin/что-угодно')

  screen.getByRole('heading', { level: 1, name: 'Страница не найдена' })
  expect(screen.queryByRole('navigation', { name: 'Админка' })).toBeNull()
})

test('the booking page lists the event types in the order the API gives', async () => {
  respond(200, [
    introCall,
    { id: 'deep-dive', title: 'Разбор задачи', description: 'Подробно разбираем вашу задачу.', durationMinutes: 90 },
  ])
  renderAt('/book')

  await screen.findByRole('heading', { level: 1, name: 'Выберите тип события' })
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Знакомство',
    'Разбор задачи',
  ])
  screen.getByText('Короткий звонок, чтобы познакомиться и обсудить вашу задачу.')
  screen.getByText('30 мин')
  screen.getByText('90 мин')
})

test('the booking page says so when the owner has no event types yet', async () => {
  respond(200, [])
  renderAt('/book')

  await screen.findByText('Владелец ещё не создал ни одного типа события.')
})

test.each([
  ['the server fails', () => respond(500, { code: 'internal_error', message: 'Внутренняя ошибка сервера' })],
  ['the network fails', () => client.setConfig({ fetch: () => Promise.reject(new TypeError('Failed to fetch')) })],
])('when %s, the page under the header offers to retry', async (_, fail) => {
  fail()
  renderAt('/book')

  await screen.findByRole('heading', { level: 1, name: 'Не удалось загрузить данные' })
  within(screen.getByRole('banner')).getByRole('link', { name: 'Записаться' })
  expect(document.title).toBe('Не удалось загрузить данные — Запись на звонок')

  respond(200, [introCall])
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))

  await screen.findByRole('heading', { level: 2, name: 'Знакомство' })
  expect(document.title).toBe('Выберите тип события — Запись на звонок')
  // «Повторить» keeps the address, so the focus is not moved to the heading
  expect(screen.getByRole('heading', { level: 1, name: 'Выберите тип события' }).matches(':focus')).toBe(false)
})

const deepDive: EventType = {
  id: 'deep-dive',
  title: 'Разбор задачи',
  description: 'Подробно разбираем вашу задачу.',
  durationMinutes: 90,
}

// Answers the event types page: GET with the list, POST with post(). Returns the methods it was asked with.
function serveEventTypes(list: EventType[], post: () => Response = () => Response.json(deepDive, { status: 201 })) {
  const methods: string[] = []
  client.setConfig({
    // The generated client passes one Request
    fetch: async (request) => {
      const { method } = request as Request
      methods.push(method)
      return method === 'POST' ? post() : Response.json(list)
    },
  })
  return methods
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } })
}

function fillNewType(eventType: EventType) {
  type('ID', eventType.id)
  type('Название', eventType.title)
  type('Описание', eventType.description)
  type('Длительность, мин', String(eventType.durationMinutes))
}

const fieldValue = (label: string) => (screen.getByRole('textbox', { name: label }) as HTMLInputElement).value

const idError = 'Только строчные латинские буквы, цифры и дефис между ними, до 50 символов'

test('the event types page has the new-type form and lists the types in creation order', async () => {
  serveEventTypes([introCall, deepDive])
  renderAt('/admin/event-types')

  await screen.findByRole('heading', { level: 2, name: 'Новый тип события' })
  for (const label of ['ID', 'Название', 'Описание', 'Длительность, мин']) screen.getByRole('textbox', { name: label })
  const items = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(items).toHaveLength(2)
  for (const [item, eventType, minutes] of [
    [items[0], introCall, '30 мин'],
    [items[1], deepDive, '90 мин'],
  ] as const) {
    within(item).getByText(eventType.id)
    within(item).getByText(eventType.title)
    within(item).getByText(minutes)
    within(item).getByText(eventType.description)
  }
})

test('the new-type form shows errors only after a submit, sends nothing while they last, and updates them as the owner types', async () => {
  const methods = serveEventTypes([introCall])
  renderAt('/admin/event-types')
  await screen.findByRole('heading', { level: 2, name: 'Новый тип события' })

  type('ID', 'Deep-Dive')
  type('Название', 'Разбор задачи')
  expect(screen.queryByText(idError)).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

  screen.getByText(idError)
  screen.getByText('Введите описание, до 500 символов')
  screen.getByText('Целое число минут от 5 до 1260')
  expect(screen.queryByText('Введите название, до 100 символов')).toBeNull()
  expect(methods).toEqual(['GET'])

  type('ID', 'deep-dive')
  expect(screen.queryByText(idError)).toBeNull()
  screen.getByText('Введите описание, до 500 символов')
  expect(fieldValue('Название')).toBe('Разбор задачи')
})

test('a field error from the server shows under its field until the owner changes it', async () => {
  serveEventTypes([introCall], () =>
    Response.json(
      { code: 'validation_failed', message: 'Проверьте поля', fields: { id: 'Тип с id «intro-call» уже есть' } } satisfies ApiError,
      { status: 422 },
    ),
  )
  renderAt('/admin/event-types')
  await screen.findByRole('heading', { level: 2, name: 'Новый тип события' })
  fillNewType({ ...deepDive, id: 'intro-call' })

  fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

  await screen.findByText('Тип с id «intro-call» уже есть')
  expect(fieldValue('Название')).toBe('Разбор задачи')
  expect(fieldValue('Длительность, мин')).toBe('90')

  type('ID', 'deep-dive')
  expect(screen.queryByText('Тип с id «intro-call» уже есть')).toBeNull()
})

test.each([
  ['the server fails', () => Response.json({ code: 'internal_error', message: 'Внутренняя ошибка сервера' }, { status: 500 })],
  ['the server cannot read the request', () => Response.json({ code: 'bad_request', message: 'Некорректный запрос' }, { status: 400 })],
  ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
])('when %s, the new-type form stays with its input and asks to try again', async (_, fail) => {
  // Only the first read works: reading again after the failed submit would replace the page with the load error
  let reads = 0
  client.setConfig({ fetch: async () => (reads++ === 0 ? Response.json([introCall]) : fail()) })
  renderAt('/admin/event-types')
  await screen.findByRole('heading', { level: 2, name: 'Новый тип события' })
  fillNewType(deepDive)

  fireEvent.click(screen.getByRole('button', { name: 'Создать' }))

  expect((await screen.findByRole('alert')).textContent).toBe('Не удалось отправить. Попробуйте ещё раз.')
  expect(fieldValue('ID')).toBe('deep-dive')
  expect(fieldValue('Описание')).toBe('Подробно разбираем вашу задачу.')
  expect((screen.getByRole('button', { name: 'Создать' }) as HTMLButtonElement).disabled).toBe(false)
})

test('a created type is announced by its saved title, joins the list, and the form starts empty', async () => {
  const list = [introCall]
  serveEventTypes(list, () => {
    list.push(deepDive)
    return Response.json(deepDive, { status: 201 })
  })
  renderAt('/admin/event-types')
  await screen.findByRole('heading', { level: 2, name: 'Новый тип события' })
  fillNewType({ ...deepDive, title: '  Разбор задачи ' })
  const button = screen.getByRole('button', { name: 'Создать' }) as HTMLButtonElement
  button.focus()

  fireEvent.click(button)

  expect(button.disabled).toBe(true)
  // Chromium moves the focus off a button that turns disabled; jsdom does not, so the test does it
  button.blur()
  expect((await screen.findByRole('alert')).textContent).toBe('Тип «Разбор задачи» создан')
  await within(screen.getByRole('list')).findByText('deep-dive')
  for (const label of ['ID', 'Название', 'Описание', 'Длительность, мин']) expect(fieldValue(label)).toBe('')
  // The send ended where it started: on the button
  expect(button.matches(':focus')).toBe(true)
})

const dayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const toError = 'Время позже начала, до 24:00 с шагом 30 минут'

// Answers the working time page: GET with the saved time, PUT with put(body); returns the methods it was asked with
function serveWorkingTime(put: (body: WorkingTimeInput) => Response) {
  const methods: string[] = []
  let saved = workingTime
  client.setConfig({
    fetch: async (request) => {
      const { method } = request as Request
      methods.push(method)
      if (method !== 'PUT') return Response.json(saved)
      const response = put(await (request as Request).json())
      if (response.ok) saved = await response.clone().json()
      return response
    },
  })
  return methods
}

async function openWorkingTime() {
  renderAt('/admin/working-time')
  await screen.findByRole('heading', { level: 1, name: 'Рабочее время' })
}

const dayBoxes = () =>
  within(screen.getByRole('group', { name: 'Рабочие дни' })).getAllByRole('checkbox') as HTMLInputElement[]
const checkedDays = () => dayBoxes().filter((box) => box.checked).map((box) => box.labels?.[0]?.textContent)
const hours = (label: string) => (screen.getByRole('combobox', { name: label }) as HTMLInputElement).value

// jsdom gives every element a zero size, so Mantine hides an open dropdown and only hidden: true finds its options
function openOptions(label: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  return within(screen.getByRole('listbox', { name: label, hidden: true }))
}

function choose(label: string, option: string) {
  fireEvent.click(openOptions(label).getByRole('option', { name: option, hidden: true }))
}

test('the working time page shows the saved days, the hours with a 30-minute step and the time zone from the server', async () => {
  client.setConfig({
    fetch: async () =>
      Response.json({ days: ['mon', 'sun'], from: '03:00', to: '24:00', timeZone: 'Europe/Kyiv' } satisfies WorkingTime),
  })
  await openWorkingTime()

  expect(dayBoxes().map((box) => box.labels?.[0]?.textContent)).toEqual(dayLabels)
  expect(checkedDays()).toEqual(['Пн', 'Вс'])
  expect([hours('От'), hours('До')]).toEqual(['03:00', '24:00'])
  screen.getByText('Часовой пояс: Europe/Kyiv')

  const options = (label: string) =>
    openOptions(label)
      .getAllByRole('option', { hidden: true })
      .map((option) => option.textContent)
  const from = options('От')
  expect([from.length, from[0], from[1], from.at(-1)]).toEqual([42, '03:00', '03:30', '23:30'])
  const to = options('До')
  expect([to.length, to[0], to.at(-1)]).toEqual([42, '03:30', '24:00'])
})

test('the working time form checks the days and the hours on submit, sends nothing while they are wrong, and updates the errors as the owner fixes them', async () => {
  const methods = serveWorkingTime(() => Response.json(workingTime))
  await openWorkingTime()

  for (const box of dayBoxes().filter((box) => box.checked)) fireEvent.click(box)
  choose('До', '09:00')
  expect(screen.queryByText(toError)).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  screen.getByRole('group', { name: 'Рабочие дни', description: 'Выберите хотя бы один день' })
  screen.getByRole('combobox', { name: 'До', description: toError })
  expect(methods).toEqual(['GET'])

  choose('До', '09:30')
  expect(screen.queryByText(toError)).toBeNull()
  screen.getByText('Выберите хотя бы один день')
  expect(checkedDays()).toEqual([])
})

test('saving sends the chosen days and hours, and the form keeps them when the page reads them again', async () => {
  const sent: WorkingTimeInput[] = []
  const methods = serveWorkingTime((body) => {
    sent.push(body)
    return Response.json({ ...body, timeZone: 'America/New_York' } satisfies WorkingTime)
  })
  await openWorkingTime()

  for (const label of ['Вт', 'Ср', 'Чт', 'Пт', 'Сб']) fireEvent.click(screen.getByRole('checkbox', { name: label }))
  choose('От', '10:00')
  choose('До', '24:00')
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  await waitFor(() => expect(methods).toEqual(['GET', 'PUT', 'GET']))
  expect(sent).toEqual([{ days: ['mon', 'sat'], from: '10:00', to: '24:00' }])
  expect(checkedDays()).toEqual(['Пн', 'Сб'])
  expect([hours('От'), hours('До')]).toEqual(['10:00', '24:00'])
})

test('a working time field error from the server shows under its field until the owner changes it', async () => {
  serveWorkingTime(() =>
    Response.json(
      { code: 'validation_failed', message: 'Проверьте поля', fields: { to: toError } } satisfies ApiError,
      { status: 422 },
    ),
  )
  await openWorkingTime()

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  await screen.findByRole('combobox', { name: 'До', description: toError })
  expect(checkedDays()).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт'])

  choose('До', '18:30')
  expect(screen.queryByText(toError)).toBeNull()
})

test('when the server fails, the working time form stays with its input and asks to try again', async () => {
  const methods = serveWorkingTime(() =>
    Response.json({ code: 'internal_error', message: 'Внутренняя ошибка сервера' } satisfies ApiError, { status: 500 }),
  )
  await openWorkingTime()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Сб' }))

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  expect((await screen.findByRole('alert')).textContent).toBe('Не удалось отправить. Попробуйте ещё раз.')
  expect(checkedDays()).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'])
  // A failed send does not read the page again: a failing read would replace the form with the load error
  expect(methods).toEqual(['GET', 'PUT'])
})

// Window from Monday 14 December 2026, in UTC (14:00Z is 09:00 New York): the page must show New York time in any zone
function windowOf(slots: Record<string, Slot[]>, firstDecemberDay = 14): Day[] {
  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 11, firstDecemberDay + i)).toISOString().slice(0, 10)
    return { date, slots: slots[date] ?? [] }
  })
}

const window14 = windowOf({
  '2026-12-14': [
    { start: '2026-12-14T14:00:00Z', end: '2026-12-14T14:30:00Z', free: false },
    { start: '2026-12-14T14:30:00Z', end: '2026-12-14T15:00:00Z', free: true },
    { start: '2026-12-15T04:30:00Z', end: '2026-12-15T05:00:00Z', free: true },
  ],
  // Only a busy slot
  '2026-12-15': [{ start: '2026-12-15T14:00:00Z', end: '2026-12-15T14:30:00Z', free: false }],
})

// Answers like the server: the list, the type and its window by path; with no type, not_found for it
function serveBooking(eventType: EventType | null, days: Day[] = window14) {
  client.setConfig({
    fetch: async (request) => {
      const { pathname } = new URL((request as Request).url)
      if (pathname === '/api/event-types') return Response.json(eventType ? [eventType] : [])
      if (!eventType) return Response.json({ code: 'not_found', message: 'Не найдено' } satisfies ApiError, { status: 404 })
      return Response.json(pathname.endsWith('/slots') ? days : eventType)
    },
  })
}

const dayButtons = () => screen.getAllByRole('button', { name: /декабря/ }) as HTMLButtonElement[]
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

test('a card on /book opens the booking page of its type', async () => {
  serveBooking(introCall)
  renderAt('/book')

  fireEvent.click(await screen.findByRole('link', { name: /Знакомство/ }))

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
})

test('the booking page shows the type, says the time is New York time and lays out 14 days', async () => {
  serveBooking(introCall)
  renderAt('/book/intro-call')

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
  expect(document.title).toBe('Знакомство — Запись на звонок')
  screen.getByText('30 мин')
  screen.getByText(introCall.description)
  screen.getByText('Время указано по Нью-Йорку')
  expect(dayButtons().map((day) => day.getAttribute('aria-label'))).toEqual([
    'понедельник, 14 декабря, 2 св.',
    'вторник, 15 декабря',
    'среда, 16 декабря',
    'четверг, 17 декабря',
    'пятница, 18 декабря',
    'суббота, 19 декабря',
    'воскресенье, 20 декабря',
    'понедельник, 21 декабря',
    'вторник, 22 декабря',
    'среда, 23 декабря',
    'четверг, 24 декабря',
    'пятница, 25 декабря',
    'суббота, 26 декабря',
    'воскресенье, 27 декабря',
  ])
})

test('the calendar draws the full weeks the window touches: days outside it are inactive, like a day without slots', async () => {
  // Wednesday 16 December to Tuesday 29 December
  const free = { start: '2026-12-16T14:00:00Z', end: '2026-12-16T14:30:00Z', free: true }
  serveBooking(introCall, windowOf({ '2026-12-16': [free] }, 16))
  renderAt('/book/intro-call')

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
  const days = screen.getAllByRole('button', { name: /^\S+, \d+ \S+/ }) as HTMLButtonElement[]
  const labels = days.map((day) => day.getAttribute('aria-label'))
  expect(labels).toHaveLength(21)
  expect(labels.slice(0, 3)).toEqual(['понедельник, 14 декабря', 'вторник, 15 декабря', 'среда, 16 декабря, 1 св.'])
  expect(labels.slice(-6)).toEqual([
    'вторник, 29 декабря',
    'среда, 30 декабря',
    'четверг, 31 декабря',
    'пятница, 1 января',
    'суббота, 2 января',
    'воскресенье, 3 января',
  ])
  expect(days.filter((day) => !day.disabled)).toHaveLength(1)
  expect(days[0].textContent).toBe('14')
  expect(days[20].textContent).toBe('3')
})

test('a window from Monday to Sunday gets no days before or after it', async () => {
  serveBooking(introCall)
  renderAt('/book/intro-call')

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
  expect(screen.getAllByRole('button', { name: /^\S+, \d+ \S+/ })).toHaveLength(14)
})

test('a day shows how many free slots it has, and a day without free slots is inactive', async () => {
  serveBooking(introCall)
  renderAt('/book/intro-call')

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
  expect(button('понедельник, 14 декабря, 2 св.').disabled).toBe(false)
  screen.getByText('2 св.')
  // Only a busy slot, and a day without slots
  expect(button('вторник, 15 декабря').disabled).toBe(true)
  expect(button('суббота, 19 декабря').disabled).toBe(true)
})

test('a chosen day lists its slots in New York time: a free one can be chosen, a busy one is grey and cannot', async () => {
  serveBooking(introCall)
  renderAt('/book/intro-call')

  fireEvent.click(await screen.findByRole('button', { name: 'понедельник, 14 декабря, 2 св.' }))

  const slots = screen.getAllByRole('button', { name: /^\d\d:\d\d – / }) as HTMLButtonElement[]
  expect(slots.map((slot) => [slot.getAttribute('aria-label'), slot.disabled])).toEqual([
    ['09:00 – 09:30, Занято', true],
    ['09:30 – 10:00, Свободно', false],
    ['23:30 – 00:00, Свободно', false],
  ])
  expect(slots.map((slot) => slot.textContent)).toEqual(['09:00 – 09:30Занято', '09:30 – 10:00Свободно', '23:30 – 00:00Свободно'])
  const free = button('09:30 – 10:00, Свободно')
  fireEvent.click(free)
  expect(free.getAttribute('aria-pressed')).toBe('true')
  expect(button('понедельник, 14 декабря, 2 св.').getAttribute('aria-pressed')).toBe('true')
})

test('with no free slot in the whole window, every day is inactive and the page sends the guest to another type', async () => {
  serveBooking(introCall, windowOf({ '2026-12-15': [{ start: '2026-12-15T14:00:00Z', end: '2026-12-15T14:30:00Z', free: false }] }))
  renderAt('/book/intro-call')

  await screen.findByText('В ближайшие 14 дней свободных слотов нет. Выберите другой тип события.')
  expect(dayButtons().filter((day) => !day.disabled)).toEqual([])

  fireEvent.click(screen.getByRole('link', { name: 'Все типы событий' }))

  await screen.findByRole('heading', { level: 1, name: 'Выберите тип события' })
})

test('an unknown type shows «Тип события не найден» with a way to all types', async () => {
  serveBooking(null)
  renderAt('/book/no-such-type')

  await screen.findByRole('heading', { level: 1, name: 'Тип события не найден' })
  expect(document.title).toBe('Тип события не найден — Запись на звонок')

  fireEvent.click(screen.getByRole('link', { name: 'Все типы событий' }))

  await screen.findByRole('heading', { level: 1, name: 'Выберите тип события' })
})

const internalError = () =>
  Response.json({ code: 'internal_error', message: 'Внутренняя ошибка сервера' } satisfies ApiError, { status: 500 })

test.each([
  ['the slots', (url: string) => (url.endsWith('/slots') ? internalError() : Response.json(introCall))],
  ['the type', (url: string) => (url.endsWith('/slots') ? Response.json(window14) : internalError())],
  ['the network', () => Promise.reject(new TypeError('Failed to fetch'))],
])('when %s fail, the booking page offers to retry instead of «Тип события не найден»', async (_, answer) => {
  client.setConfig({ fetch: async (request) => answer((request as Request).url) })
  renderAt('/book/intro-call')

  await screen.findByRole('heading', { level: 1, name: 'Не удалось загрузить данные' })
  serveBooking(introCall)
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
})

// Answers intro-call's page and its POST by post(body); an answered POST switches the window to daysAfter. Logs "METHOD path".
function serveBookingForm(post: (body: BookingInput) => Response | Promise<Response>, daysAfter = window14) {
  const requests: string[] = []
  let days = window14
  let posted = false
  client.setConfig({
    fetch: async (request) => {
      const { method, url } = request as Request
      const { pathname } = new URL(url)
      requests.push(`${method} ${pathname}`)
      if (method !== 'POST') {
        // The re-read after a send takes a moment, as over a network, and the page must wait for it
        if (posted) await new Promise((resolve) => setTimeout(resolve, 50))
        return Response.json(pathname.endsWith('/slots') ? days : introCall)
      }
      const response = await post(await (request as Request).json())
      ;[days, posted] = [daysAfter, true]
      return response
    },
  })
  return requests
}

const monday = 'понедельник, 14 декабря, 2 св.'
const lateSlot = '23:30 – 00:00, Свободно' // 04:30Z on Tuesday: Monday in New York

// Opens intro-call and chooses Monday's last slot
async function chooseLateSlot() {
  renderAt('/book/intro-call')
  fireEvent.click(await screen.findByRole('button', { name: monday }))
  fireEvent.click(button(lateSlot))
}

function fillGuest(name: string, email: string, comment: string, phone = '') {
  type('Имя', name)
  type('Email', email)
  type('Телефон', phone)
  type('Комментарий', comment)
}

const booked: Booking = {
  start: '2026-12-14T23:30:00-05:00',
  end: '2026-12-15T00:00:00-05:00',
  eventType: introCall,
  name: 'Анна',
  email: 'anna@example.com',
  comment: 'Обсудить проект.',
}

// The re-read after the booking: Monday's late slot is busy now
const window14AfterBooking = windowOf({
  '2026-12-14': [
    { start: '2026-12-14T14:00:00Z', end: '2026-12-14T14:30:00Z', free: false },
    { start: '2026-12-14T14:30:00Z', end: '2026-12-14T15:00:00Z', free: true },
    { start: '2026-12-15T04:30:00Z', end: '2026-12-15T05:00:00Z', free: false },
  ],
})

test('a chosen free slot opens the form, which sends the slot and the guest data to the server', async () => {
  const sent: BookingInput[] = []
  serveBookingForm((body) => {
    sent.push(body)
    return Response.json(booked, { status: 201 })
  })
  await chooseLateSlot()

  const phone = screen.getByRole('textbox', {
    name: 'Телефон',
    description: 'Необязательно. Например, +1 555 123-4567',
  })
  const email = screen.getByRole('textbox', { name: 'Email' })
  const comment = screen.getByRole('textbox', { name: 'Комментарий', description: 'Необязательно. О чём хотите поговорить?' })
  expect(email.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(phone.compareDocumentPosition(comment) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  fillGuest('  Анна ', 'anna@example.com', 'Обсудить проект.', '  +1 555 123-4567  ')
  fireEvent.click(button('Записаться'))

  await screen.findByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })
  expect(sent).toEqual([
    {
      start: '2026-12-15T04:30:00Z',
      name: '  Анна ',
      email: 'anna@example.com',
      phone: '  +1 555 123-4567  ',
      comment: 'Обсудить проект.',
    },
  ])
})

test('the success screen replaces the page and shows what the server saved, in New York time, without the comment', async () => {
  serveBookingForm(() => Response.json(booked, { status: 201 }), window14AfterBooking)
  await chooseLateSlot()
  fillGuest('  Анна ', 'anna@example.com', 'Обсудить проект.')

  fireEvent.click(button('Записаться'))

  const heading = await screen.findByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })
  expect(heading.matches(':focus')).toBe(true)
  expect(document.title).toBe('Запись подтверждена. До встречи! — Запись на звонок')
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  screen.getByText('Знакомство, 30 мин')
  screen.getByText('понедельник, 14 декабря')
  screen.getByText('23:30–00:00')
  screen.getByText('Время указано по Нью-Йорку')
  screen.getByText('Анна, anna@example.com')
  expect(screen.queryByText('Обсудить проект.')).toBeNull()
  expect(screen.queryByText(introCall.description)).toBeNull()
  expect(screen.queryByRole('button', { name: monday })).toBeNull()
})

test('the confirmation shows the phone as plain text without a tel link', async () => {
  const withPhone: Booking = { ...booked, phone: '+1 555 123-4567' }
  serveBookingForm(() => Response.json(withPhone, { status: 201 }), window14AfterBooking)
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.', '+1 555 123-4567')
  fireEvent.click(button('Записаться'))

  await screen.findByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })
  screen.getByText('+1 555 123-4567')
  expect(screen.queryByRole('link', { name: '+1 555 123-4567' })).toBeNull()
  expect(screen.getAllByRole('link').some((link) => link.getAttribute('href')?.startsWith('tel:'))).toBe(false)
})

test('the confirmation without a phone keeps its former text, has no phone row and has no tel link', async () => {
  serveBookingForm(() => Response.json(booked, { status: 201 }), window14AfterBooking)
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.')
  fireEvent.click(button('Записаться'))

  await screen.findByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })
  screen.getByText('Анна, anna@example.com')
  expect(screen.queryAllByText(/^$/, { selector: 'p' })).toEqual([])
  expect(screen.getAllByRole('link').some((link) => link.getAttribute('href')?.startsWith('tel:'))).toBe(false)
})

test('a bad phone shows under the field on submit and sends nothing until fixed', async () => {
  const sent: BookingInput[] = []
  const requests = serveBookingForm((body) => {
    sent.push(body)
    return Response.json(booked, { status: 201 })
  })
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.', '12-34')

  fireEvent.click(button('Записаться'))

  screen.getByRole('textbox', { name: 'Телефон', description: /Введите телефон, например \+1 555 123-4567/ })
  expect(sent).toEqual([])
  expect(requests).toEqual(['GET /api/event-types/intro-call', 'GET /api/event-types/intro-call/slots'])

  type('Телефон', '+1 555 123-4567')
  expect(screen.queryByText('Введите телефон, например +1 555 123-4567')).toBeNull()
  expect(screen.queryByRole('textbox', { name: 'Телефон', description: /Введите/ })).toBeNull()
})

test('a phone field error from the server shows under the field and keeps the input until changed', async () => {
  const phoneError = 'Введите телефон, например +1 555 123-4567'
  serveBookingForm(() =>
    Response.json(
      { code: 'validation_failed', message: 'Проверьте поля', fields: { phone: phoneError } } satisfies ApiError,
      { status: 422 },
    ),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.', '+7 999 000-00-00')

  fireEvent.click(button('Записаться'))

  await screen.findByRole('textbox', { name: 'Телефон', description: new RegExp(phoneError.replace(/[.+]/g, '\\$&')) })
  expect(fieldValue('Телефон')).toBe('+7 999 000-00-00')
  expect(fieldValue('Имя')).toBe('Анна')

  type('Телефон', '+7 999 000-00-01')
  expect(screen.queryByText(phoneError)).toBeNull()
})

test('a refusal keeps the phone in the form and does not turn into a confirmation', async () => {
  serveBookingForm(
    () => Response.json({ code: 'conflict', message: 'Сообщение сервера' } satisfies ApiError, { status: 409 }),
    window14AfterBooking,
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.', '+1 555 123-4567')

  fireEvent.click(button('Записаться'))

  expect((await screen.findByRole('alert')).textContent).toContain('уже заняли')
  expect(screen.queryByRole('heading', { level: 1, name: 'Запись подтверждена. До встречи!' })).toBeNull()
  expect(fieldValue('Телефон')).toBe('+1 555 123-4567')
})

test('«Записаться ещё» returns to the re-read slots of the same day, with no slot chosen and an empty form', async () => {
  const second: Booking = { ...booked, start: '2026-12-14T09:30:00-05:00', end: '2026-12-14T10:00:00-05:00', name: 'Борис' }
  const answers = [booked, second]
  serveBookingForm(() => Response.json(answers.shift(), { status: 201 }), window14AfterBooking)
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.')
  fireEvent.click(button('Записаться'))

  fireEvent.click(await screen.findByRole('button', { name: 'Записаться ещё' }))

  await screen.findByRole('heading', { level: 1, name: 'Знакомство' })
  expect(button('понедельник, 14 декабря, 1 св.').getAttribute('aria-pressed')).toBe('true')
  const slots = screen.getAllByRole('button', { name: /^\d\d:\d\d – / })
  expect(slots.map((slot) => [slot.getAttribute('aria-label'), slot.getAttribute('aria-pressed')])).toEqual([
    ['09:00 – 09:30, Занято', 'false'],
    ['09:30 – 10:00, Свободно', 'false'],
    ['23:30 – 00:00, Занято', 'false'],
  ])
  expect(screen.queryByRole('textbox', { name: 'Имя' })).toBeNull()
  expect(screen.getByRole('group', { name: 'Слоты, понедельник, 14 декабря' }).matches(':focus')).toBe(true)

  fireEvent.click(button('09:30 – 10:00, Свободно'))
  for (const label of ['Имя', 'Email', 'Комментарий']) expect(fieldValue(label)).toBe('')

  // The next booking of the same visit gets its own success screen
  fillGuest('Борис', 'anna@example.com', '')
  fireEvent.click(button('Записаться'))
  await screen.findByText('Борис, anna@example.com')
  screen.getByText('09:30–10:00')
})

test('«Записаться ещё» unchooses the day when the re-read leaves it no free slot', async () => {
  serveBookingForm(
    () => Response.json(booked, { status: 201 }),
    windowOf({
      '2026-12-14': [{ start: '2026-12-15T04:30:00Z', end: '2026-12-15T05:00:00Z', free: false }],
      '2026-12-16': [{ start: '2026-12-16T14:00:00Z', end: '2026-12-16T14:30:00Z', free: true }],
    }),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', '')
  fireEvent.click(button('Записаться'))

  fireEvent.click(await screen.findByRole('button', { name: 'Записаться ещё' }))

  const day = await screen.findByRole('button', { name: 'понедельник, 14 декабря' })
  expect([(day as HTMLButtonElement).disabled, day.getAttribute('aria-pressed')]).toEqual([true, 'false'])
  expect(screen.queryAllByRole('button', { name: /^\d\d:\d\d – / })).toEqual([])
  // No slot list to go back to, so the focus goes to the top of the page
  expect(screen.getByRole('heading', { level: 1, name: 'Знакомство' }).matches(':focus')).toBe(true)
})

test('a guest field error from the server shows under its field, and the form keeps the input', async () => {
  const emailError = 'Введите email вида name@example.com'
  serveBookingForm(() =>
    Response.json(
      { code: 'validation_failed', message: 'Проверьте поля', fields: { email: emailError } } satisfies ApiError,
      { status: 422 },
    ),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.')

  fireEvent.click(button('Записаться'))

  await screen.findByRole('textbox', { name: 'Email', description: emailError })
  expect(fieldValue('Имя')).toBe('Анна')
  expect(fieldValue('Комментарий')).toBe('Обсудить проект.')
})

test.each([
  ['the server fails', internalError],
  ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
])('when %s, the booking form stays with its input, asks to try again and the slots are not read again', async (_, fail) => {
  const requests = serveBookingForm(fail)
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.')

  fireEvent.click(button('Записаться'))

  expect((await screen.findByRole('alert')).textContent).toBe('Не удалось отправить. Попробуйте ещё раз.')
  expect(fieldValue('Имя')).toBe('Анна')
  expect(fieldValue('Email')).toBe('anna@example.com')
  expect(button(lateSlot).getAttribute('aria-pressed')).toBe('true')
  expect(requests.filter((r) => r.endsWith('/slots'))).toHaveLength(1)
})

// The re-read after a slot_unavailable: the owner's hours changed, Monday's late slot is gone
const window14WithoutLateSlot = windowOf({
  '2026-12-14': [
    { start: '2026-12-14T14:00:00Z', end: '2026-12-14T14:30:00Z', free: false },
    { start: '2026-12-14T14:30:00Z', end: '2026-12-14T15:00:00Z', free: true },
  ],
})

test.each([
  ['conflict', 409, window14AfterBooking, 'Слот 23:30–00:00 уже заняли, пока вы оформляли запись. Выберите другой свободный слот.'],
  // The slot is not in the re-read list: the message still names it, its end from the type's duration
  ['slot_unavailable', 422, window14WithoutLateSlot, 'Слот 23:30–00:00 больше недоступен. Выберите другой свободный слот.'],
])('a %s answer reads the slots again, names the slot above them and keeps the guest data', async (code, status, daysAfter, message) => {
  const requests = serveBookingForm(
    () => Response.json({ code, message: 'Сообщение сервера' } satisfies ApiError, { status }),
    daysAfter,
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.', '+1 555 123-4567')

  fireEvent.click(button('Записаться'))

  // Shown once the slots are read again, not before: when it appears, the late slot is no longer free
  expect((await screen.findByRole('alert')).textContent).toBe(message)
  expect(screen.queryByRole('button', { name: lateSlot })).toBeNull()
  within(screen.getByRole('group', { name: 'Слоты, понедельник, 14 декабря' })).getByRole('alert')
  expect(requests.filter((r) => r.endsWith('/slots'))).toHaveLength(2)
  expect(screen.queryByText('Сообщение сервера')).toBeNull()
  // No failed-send alert next to it
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([message])
  expect(fieldValue('Телефон')).toBe('+1 555 123-4567')

  // Another slot: the form still has what the guest typed, and the message has done its job
  fireEvent.click(button('09:30 – 10:00, Свободно'))
  expect(fieldValue('Имя')).toBe('Анна')
  expect(fieldValue('Email')).toBe('anna@example.com')
  expect(fieldValue('Телефон')).toBe('+1 555 123-4567')
  expect(fieldValue('Комментарий')).toBe('Обсудить проект.')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('when the re-read leaves the day no free slot, the message sends the guest to another day', async () => {
  serveBookingForm(
    () => Response.json({ code: 'conflict', message: 'Сообщение сервера' } satisfies ApiError, { status: 409 }),
    windowOf({
      '2026-12-14': [{ start: '2026-12-15T04:30:00Z', end: '2026-12-15T05:00:00Z', free: false }],
      '2026-12-16': [{ start: '2026-12-16T14:00:00Z', end: '2026-12-16T14:30:00Z', free: true }],
    }),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', '')

  fireEvent.click(button('Записаться'))

  expect((await screen.findByRole('alert')).textContent).toBe('В этот день свободных слотов не осталось, выберите другой день.')
  button('23:30 – 00:00, Занято')
  expect(fieldValue('Имя')).toBe('Анна')
})

test('when the re-read leaves no free slot in the whole window, the message names the slot above the empty-window text', async () => {
  serveBookingForm(
    () => Response.json({ code: 'conflict', message: 'Сообщение сервера' } satisfies ApiError, { status: 409 }),
    windowOf({ '2026-12-14': [{ start: '2026-12-15T04:30:00Z', end: '2026-12-15T05:00:00Z', free: false }] }),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', '')

  fireEvent.click(button('Записаться'))

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toBe('Слот 23:30–00:00 уже заняли, пока вы оформляли запись. Выберите другой свободный слот.')
  const empty = screen.getByText('В ближайшие 14 дней свободных слотов нет. Выберите другой тип события.')
  expect(alert.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(fieldValue('Имя')).toBe('Анна')
})

test('when the chosen day has left the window, the message names the slot, no day stays chosen, and the next slot gets the guest data', async () => {
  serveBookingForm(
    () => Response.json({ code: 'slot_unavailable', message: 'Сообщение сервера' } satisfies ApiError, { status: 422 }),
    // Past midnight in New York: the window starts on Tuesday
    windowOf({ '2026-12-16': [{ start: '2026-12-16T14:00:00Z', end: '2026-12-16T14:30:00Z', free: true }] }, 15),
  )
  await chooseLateSlot()
  fillGuest('Анна', 'anna@example.com', 'Обсудить проект.')

  fireEvent.click(button('Записаться'))

  expect((await screen.findByRole('alert')).textContent).toBe('Слот 23:30–00:00 больше недоступен. Выберите другой свободный слот.')
  expect(dayButtons().filter((day) => day.getAttribute('aria-pressed') === 'true')).toEqual([])
  expect(screen.queryAllByRole('button', { name: /^\d\d:\d\d – / })).toEqual([])

  fireEvent.click(button('среда, 16 декабря, 1 св.'))
  fireEvent.click(button('09:00 – 09:30, Свободно'))
  expect(fieldValue('Имя')).toBe('Анна')
  expect(fieldValue('Email')).toBe('anna@example.com')
  expect(fieldValue('Комментарий')).toBe('Обсудить проект.')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('with no upcoming bookings, the admin home says so', async () => {
  respond(200, [])
  renderAt('/admin')

  await screen.findByText('Предстоящих записей нет.')
  screen.getByText('Время указано по Нью-Йорку')
})

test('an upcoming booking card shows the type, the New York date and time, the guest and the comment; without a comment, no row', async () => {
  const later: Booking = {
    start: '2026-12-15T09:00:00-05:00',
    end: '2026-12-15T10:30:00-05:00',
    eventType: deepDive,
    name: 'Борис',
    email: 'boris@example.com',
  }
  respond(200, [{ ...booked, comment: 'Обсудить\nпроект.' }, later])
  renderAt('/admin')

  const cards = await screen.findAllByRole('listitem')
  // In the API's order; booked starts at 04:30Z on Tuesday, Monday in New York
  expect(cards.map((card) => card.textContent)).toEqual([
    'Знакомство, 30 мин' + 'понедельник, 14 декабря' + '23:30–00:00' + 'Анна' + 'anna@example.com' + 'Обсудить\nпроект.',
    'Разбор задачи, 90 мин' + 'вторник, 15 декабря' + '09:00–10:30' + 'Борис' + 'boris@example.com',
  ])
  expect(within(cards[1]).getByRole('link', { name: 'boris@example.com' }).getAttribute('href')).toBe(
    'mailto:boris@example.com',
  )
  expect(screen.getAllByRole('link').some((link) => link.getAttribute('href')?.startsWith('tel:'))).toBe(false)
  // Once under the heading, not on every card
  screen.getByText('Время указано по Нью-Йорку')
  expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([])
})

test('an upcoming booking card shows the phone next to the email as a tel link with a cleaned address and the guest text', async () => {
  const withPlus: Booking = {
    ...booked,
    name: 'Анна',
    phone: '+1 (555) 123-45-67',
  }
  const withoutPlus: Booking = {
    ...booked,
    start: '2026-12-15T09:00:00-05:00',
    end: '2026-12-15T09:30:00-05:00',
    name: 'Борис',
    email: 'boris@example.com',
    phone: '8 (999) 123-45-67',
  }
  respond(200, [withPlus, withoutPlus])
  renderAt('/admin')

  const cards = await screen.findAllByRole('listitem')
  expect(within(cards[0]).getByRole('link', { name: '+1 (555) 123-45-67' }).getAttribute('href')).toBe('tel:+15551234567')
  expect(within(cards[1]).getByRole('link', { name: '8 (999) 123-45-67' }).getAttribute('href')).toBe('tel:89991234567')
  expect(cards[0].textContent).toBe(
    'Знакомство, 30 мин' + 'понедельник, 14 декабря' + '23:30–00:00' + 'Анна' + 'anna@example.com' + '+1 (555) 123-45-67' + 'Обсудить проект.',
  )
})

test('an upcoming booking card keeps a leading plus only when it comes before the first digit in the tel link', async () => {
  const plusBeforeDigit: Booking = { ...booked, name: 'Анна', phone: '(+7) 999 123-45-67' }
  const plusAfterDigit: Booking = {
    ...booked,
    start: '2026-12-15T09:00:00-05:00',
    end: '2026-12-15T09:30:00-05:00',
    name: 'Борис',
    email: 'boris@example.com',
    phone: '8 999 +123-45-67',
  }
  respond(200, [plusBeforeDigit, plusAfterDigit])
  renderAt('/admin')

  const cards = await screen.findAllByRole('listitem')
  expect(within(cards[0]).getByRole('link', { name: '(+7) 999 123-45-67' }).getAttribute('href')).toBe(
    'tel:+79991234567',
  )
  expect(within(cards[1]).getByRole('link', { name: '8 999 +123-45-67' }).getAttribute('href')).toBe(
    'tel:89991234567',
  )
})
