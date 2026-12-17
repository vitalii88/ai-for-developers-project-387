import { useState, type FormEvent } from 'react'
import { data, useFetcher } from 'react-router'
import type { ApiError } from './client'
import type { FieldErrors } from './validation'

// What a form's action returns: the saved object, field errors, the code the server refused with, or a failed send
export type Answer<T> =
  | { saved: T }
  | { fields: Record<string, string> }
  | { refused: string }
  | { failed: true }

// Failures carry an error status, so the loaders do not run again: they would fail too and replace the form
export async function send<T>(call: () => Promise<{ data?: T; error?: unknown }>, refusals: readonly string[] = []) {
  try {
    const result = await call()
    if (result.error === undefined) return { saved: result.data as T }
    // Typed as ApiError, but a network failure gives the TypeError and a non-JSON body its text
    const error = result.error as Partial<ApiError> | null
    if (error?.code === 'validation_failed' && error.fields) return data({ fields: error.fields }, { status: 422 })
    // A refusal is no failure: the loaders run again, so the page shows its data as it is now
    if (error?.code && refusals.includes(error.code)) return { refused: error.code }
  } catch {
    // Thrown before or after the request: for the user it is the same failed send
  }
  return data({ failed: true as const }, { status: 503 })
}

// One set of error rules for every form: none before the first submit, a server error until its field changes
export function useForm<V extends Record<string, string | number | string[]>, T>(empty: V, validate: (values: V) => FieldErrors<V>) {
  const fetcher = useFetcher<Answer<T>>()
  const [values, setValues] = useState(empty)
  const [submitted, setSubmitted] = useState(false)
  const [sent, setSent] = useState<V>() // the values the server answered about
  const busy = fetcher.state !== 'idle'
  const answer = fetcher.data

  const errors: FieldErrors<V> = {}
  // While a send is on its way, the last answer is about other values
  if (submitted && !busy && answer && 'fields' in answer) {
    for (const [field, message] of Object.entries(answer.fields)) {
      if (sent?.[field] === values[field]) errors[field as keyof V] = message
    }
  }
  if (submitted) Object.assign(errors, validate(values))

  return {
    values,
    errors,
    busy,
    failed: answer !== undefined && 'failed' in answer,
    saved: answer && 'saved' in answer ? answer.saved : undefined,
    // Why the server refused the sent values; not while busy, so the page's data has been read again by then
    refused: !busy && answer && 'refused' in answer ? answer.refused : undefined,
    sent,
    setField<K extends keyof V>(field: K, value: V[K]) {
      setValues((current) => ({ ...current, [field]: value }))
    },
    onSubmit(event: FormEvent) {
      event.preventDefault()
      setSubmitted(true)
      if (Object.keys(validate(values)).length > 0) return
      setSent(values)
      void fetcher.submit(values, { method: 'post', encType: 'application/json' })
    },
    // Empties the form as it was before the first submit
    reset() {
      setValues(empty)
      setSubmitted(false)
      setSent(undefined)
    },
  }
}
