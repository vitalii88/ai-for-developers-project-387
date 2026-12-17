import { Card, Checkbox, Group, Select, Stack, Text } from '@mantine/core'
import { useLoaderData } from 'react-router'
import type { Weekday, WorkingTime, WorkingTimeInput } from './client'
import { useForm } from './form'
import FormSubmit from './FormSubmit'
import { weekdays } from './format'
import MainHeading from './MainHeading'
import { validateWorkingTime } from './validation'

// Every half hour from 03:00 to 24:00: «от» takes all but the last, «до» all but the first
const halfHours = Array.from({ length: 43 }, (_, i) => {
  const minutes = 180 + 30 * i
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 === 0 ? '00' : '30'}`
})

function WorkingTimeForm({ saved }: { saved: WorkingTime }) {
  // The form sends exactly its values, and the time zone is not part of the request
  const form = useForm<WorkingTimeInput, WorkingTime>(
    { days: saved.days, from: saved.from, to: saved.to },
    validateWorkingTime,
  )

  return (
    <form onSubmit={form.onSubmit}>
      <Stack>
        <Checkbox.Group
          label="Рабочие дни"
          value={form.values.days}
          onChange={(value) => form.setField('days', value as Weekday[])}
          error={form.errors.days}
        >
          <Group mt="xs">
            {weekdays.map(([day, label]) => (
              <Checkbox key={day} value={day} label={label} />
            ))}
          </Group>
        </Checkbox.Group>
        <Group grow align="flex-start">
          <Select
            label="От"
            data={halfHours.slice(0, -1)}
            value={form.values.from}
            onChange={(value) => value && form.setField('from', value)}
            allowDeselect={false}
            error={form.errors.from}
          />
          <Select
            label="До"
            data={halfHours.slice(1)}
            value={form.values.to}
            onChange={(value) => value && form.setField('to', value)}
            allowDeselect={false}
            error={form.errors.to}
          />
        </Group>
        <FormSubmit busy={form.busy} failed={form.failed}>
          Сохранить
        </FormSubmit>
      </Stack>
    </form>
  )
}

export default function AdminWorkingTimePage() {
  const workingTime = useLoaderData<WorkingTime>()

  return (
    <>
      <MainHeading>Рабочее время</MainHeading>
      <Card withBorder radius="lg" padding="lg" mt="lg" maw={640}>
        <Text mb="md">Часовой пояс: {workingTime.timeZone}</Text>
        <WorkingTimeForm saved={workingTime} />
      </Card>
    </>
  )
}
