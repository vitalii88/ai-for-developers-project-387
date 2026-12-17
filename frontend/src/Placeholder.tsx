import { Container, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import MainHeading from './MainHeading'

export default function Placeholder({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Container size="lg" py="xl">
      <MainHeading>{title}</MainHeading>
      <Text mt="md">{children}</Text>
    </Container>
  )
}
