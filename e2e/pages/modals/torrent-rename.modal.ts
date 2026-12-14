import { expect, type Page } from '@playwright/test'

export class TorrentRenameModal {
  readonly seriesInput = this.page.getByLabel('Series', { exact: true })
  readonly yearInput = this.page.getByLabel('Year', { exact: true })
  readonly seasonInput = this.page.getByLabel('Season number', { exact: true })
  readonly startEpisodeInput = this.page.getByLabel('Start episode', { exact: true })
  readonly applyButton = this.page.locator('.modal .bottom button', { hasText: 'Apply' })

  constructor(private readonly page: Page) {}

  async expectOpen(name: string) {
    await this.page.locator(`h2:has-text("${name}")`).waitFor({ state: 'visible' })
  }

  async setSeries(value: string) {
    await this.seriesInput.fill(value)
  }

  async checkTitle() {
    await this.page.getByLabel('Title', { exact: true }).check()
  }

  async checkSeasonFolder() {
    await this.page.getByLabel('Season folder', { exact: true }).check()
  }

  async checkYear() {
    await this.page.getByLabel('Include year', { exact: true }).check()
  }

  async checkFile(path: string) {
    await this.page.getByLabel(`Select ${path}`, { exact: true }).check()
  }

  async uncheckFile(path: string) {
    await this.page.getByLabel(`Select ${path}`, { exact: true }).uncheck()
  }

  async expectText(text: string) {
    await expect(this.page.locator('.modal').getByText(text, { exact: true }).first()).toBeVisible()
  }

  async expectNoText(text: string) {
    await expect(this.page.locator('.modal').getByText(text, { exact: true })).toHaveCount(0)
  }

  async apply() {
    await this.applyButton.click()
  }

  async expectApplyDisabled() {
    await expect(this.applyButton).toBeDisabled()
  }

  async confirm() {
    await this.page.locator('.dialog .actions button.danger').click()
  }

  async expectSummary(text: string) {
    await expect(this.page.locator('.summary').getByText(text)).toBeVisible()
  }
}
