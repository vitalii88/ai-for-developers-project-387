import { Alert, Button } from '@mantine/core'
import { useLayoutEffect, useRef } from 'react'

// The submit button of every form, with the notice of a failed send (network or server) above it
export default function FormSubmit({ busy, failed, children }: { busy: boolean; failed: boolean; children: string }) {
  const button = useRef<HTMLButtonElement>(null)
  const pressed = useRef(false)

  // loading disables the button against a double send, which drops its focus; a send must not move it, so it comes back
  useLayoutEffect(() => {
    if (busy) return
    if (pressed.current && document.activeElement === document.body) button.current?.focus()
    pressed.current = false
  }, [busy])

  return (
    <>
      {failed && <Alert color="red">Не удалось отправить. Попробуйте ещё раз.</Alert>}
      <Button
        ref={button}
        type="submit"
        loading={busy}
        onClick={(event) => (pressed.current = document.activeElement === event.currentTarget)}
      >
        {children}
      </Button>
    </>
  )
}
