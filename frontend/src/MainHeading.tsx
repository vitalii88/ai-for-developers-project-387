import { Title, type TitleProps } from '@mantine/core'
import { useLayoutEffect } from 'react'

const SERVICE = 'Запись на звонок'

// The one h1 of a screen. The tab is named after it; tabIndex -1 lets Layout focus it after a path change.
export default function MainHeading({
  children,
  ...props
}: Omit<TitleProps, 'order' | 'children'> & { children: string }) {
  // A layout effect names the tab in the commit that shows the heading, not a moment after it
  useLayoutEffect(() => {
    document.title = children === SERVICE ? SERVICE : `${children} — ${SERVICE}`
  }, [children])

  return (
    <Title order={1} tabIndex={-1} {...props}>
      {children}
    </Title>
  )
}
