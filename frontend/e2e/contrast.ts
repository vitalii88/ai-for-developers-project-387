import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

// Only color-contrast: the other axe rules are not in the spec; a failure prints each element target and html, so the element is named
export async function expectContrast(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withRules('color-contrast').analyze()
  expect(violations.flatMap((v) => v.nodes.map((n) => `${n.target} ${n.html}: ${n.failureSummary}`))).toEqual([])
}
