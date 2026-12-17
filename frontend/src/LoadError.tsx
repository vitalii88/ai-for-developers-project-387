import { Button } from '@mantine/core'
import { useRevalidator } from 'react-router'
import Placeholder from './Placeholder'

// A failed read (network or 5xx) on any page; «Повторить» runs the loaders again
export default function LoadError() {
  const revalidator = useRevalidator()
  return (
    <Placeholder title="Не удалось загрузить данные">
      <Button loading={revalidator.state === 'loading'} onClick={() => revalidator.revalidate()}>
        Повторить
      </Button>
    </Placeholder>
  )
}
