import { Alert, Card, NumberInput, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import { useState } from 'react'
import { useLoaderData } from 'react-router'
import type { EventType } from './client'
import { useForm } from './form'
import FormSubmit from './FormSubmit'
import MainHeading from './MainHeading'
import { validateEventType, type EventTypeValues } from './validation'

function NewTypeForm() {
  const form = useForm<EventTypeValues, EventType>(
    { id: '', title: '', description: '', durationMinutes: '' },
    validateEventType,
  )
  // A saved type empties the form for the next one. Not a remount by key: that would drop the focus from the button.
  const [shown, setShown] = useState(form.saved)
  if (form.saved !== shown) {
    setShown(form.saved)
    if (form.saved) form.reset()
  }

  return (
    <form onSubmit={form.onSubmit}>
      <Stack>
        {form.saved && <Alert color="green">Тип «{form.saved.title}» создан</Alert>}
        <TextInput
          label="ID"
          description="Часть ссылки на запись: строчные латинские буквы, цифры и дефис между ними, например intro-call"
          value={form.values.id}
          onChange={(event) => form.setField('id', event.currentTarget.value)}
          error={form.errors.id}
        />
        <TextInput
          label="Название"
          value={form.values.title}
          onChange={(event) => form.setField('title', event.currentTarget.value)}
          error={form.errors.title}
        />
        <Textarea
          label="Описание"
          autosize
          minRows={3}
          value={form.values.description}
          onChange={(event) => form.setField('description', event.currentTarget.value)}
          error={form.errors.description}
        />
        <NumberInput
          label="Длительность, мин"
          value={form.values.durationMinutes}
          onChange={(value) => form.setField('durationMinutes', value)}
          error={form.errors.durationMinutes}
        />
        <FormSubmit busy={form.busy} failed={form.failed}>
          Создать
        </FormSubmit>
      </Stack>
    </form>
  )
}

export default function AdminEventTypesPage() {
  const eventTypes = useLoaderData<EventType[]>()

  return (
    <>
      <MainHeading>Типы событий</MainHeading>
      <Card withBorder radius="lg" padding="lg" mt="lg" maw={640}>
        <Title order={2} size="h3" mb="md">
          Новый тип события
        </Title>
        <NewTypeForm />
      </Card>
      <Stack component="ul" mt="xl" p={0} style={{ listStyle: 'none' }}>
        {eventTypes.map((eventType) => (
          <Card component="li" key={eventType.id} withBorder radius="lg" padding="lg">
            <Text ff="monospace" size="sm" c="gray.7">
              {eventType.id}
            </Text>
            <Text fw={700} mt="xs">
              {eventType.title}
            </Text>
            <Text>{eventType.durationMinutes} мин</Text>
            {/* pre-line keeps the owner's line breaks; gray.7, not dimmed, for WCAG AA on white */}
            <Text mt="xs" c="gray.7" style={{ whiteSpace: 'pre-line' }}>
              {eventType.description}
            </Text>
          </Card>
        ))}
      </Stack>
    </>
  )
}
