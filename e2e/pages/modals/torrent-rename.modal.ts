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

  async uncheckTitle() {
    await this.page.getByLabel('Title', { exact: true }).uncheck()
  }

  async checkSeasonFolder() {
    await this.page.getByLabel('Season folder', { exact: true }).check()
  }

  async uncheckSeasonFolder() {
    await this.page.getByLabel('Season folder', { exact: true }).uncheck()
  }

  async checkYear() {
    await this.page.getByLabel('Include year', { exact: true }).check()
  }

  async expectChecked(label: string) {
    await expect(this.page.getByLabel(label, { exact: true })).toBeChecked()
  }

  async expectUnchecked(label: string) {
    await expect(this.page.getByLabel(label, { exact: true })).not.toBeChecked()
  }

  async checkCard(videoPath: string) {
    await this.page.getByLabel(`Select card for ${videoPath}`, { exact: true }).check()
  }

  async uncheckCard(videoPath: string) {
    await this.page.getByLabel(`Select card for ${videoPath}`, { exact: true }).uncheck()
  }

  async expectCardChecked(videoPath: string) {
    await expect(this.page.getByLabel(`Select card for ${videoPath}`, { exact: true })).toBeChecked()
  }

  async expectCardUnchecked(videoPath: string) {
    await expect(this.page.getByLabel(`Select card for ${videoPath}`, { exact: true })).not.toBeChecked()
  }

  async setCardSeason(videoPath: string, value: string) {
    await this.page.getByLabel(`${videoPath} season`, { exact: true }).fill(value)
  }

  async setCardEpisode(videoPath: string, value: string) {
    await this.page.getByLabel(`${videoPath} episode`, { exact: true }).fill(value)
  }

  async setSuffix(sidecarPath: string, value: string) {
    await this.page.getByLabel(`${sidecarPath} suffix`, { exact: true }).fill(value)
  }

  async expectSuffixValue(sidecarPath: string, value: string) {
    await expect(this.page.getByLabel(`${sidecarPath} suffix`, { exact: true })).toHaveValue(value)
  }

  async expectFolderCardChecked(dir: string) {
    await expect(this.page.getByLabel(`Select folder card for ${dir}`, { exact: true })).toBeChecked()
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
