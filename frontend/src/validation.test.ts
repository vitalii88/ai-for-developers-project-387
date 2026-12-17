import { expect, test } from 'vitest'
import table from '../../api/validation-cases.json'
import { validateBooking, validateEventType, validateWorkingTime } from './validation'

// go test runs the same table against the server's validation, so the rules and texts cannot drift apart
const validators = { eventType: validateEventType, workingTime: validateWorkingTime, booking: validateBooking }

const cases = table.cases.map((c) => {
  const value = c.repeat ? (c.value as string).repeat(c.repeat) : c.value
  const name = `${c.form}.${c.field} = ${JSON.stringify(c.value)}${c.repeat ? ` ×${c.repeat}` : ''}${c.with ? ` with ${JSON.stringify(c.with)}` : ''}`
  return { ...c, value, name }
})

test.each(cases)('$name', ({ form, field, value, with: other, result }) => {
  const validate = validators[form as keyof typeof validators] as (input: object) => Record<string, string | undefined>
  const input = { ...table.valid[form as keyof typeof table.valid], ...other, [field]: value }

  expect(validate(input)[field] ?? 'ok').toBe(result)
})
