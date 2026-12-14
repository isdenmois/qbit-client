import { expect, type Page } from '@playwright/test'

export class TorrentSubtitlesModal {
  readonly moveButton = this.page.locator('.modal .bottom button', { hasText: 'Move' })

  constructor(private readonly page: Page) {}

  async expectOpen(name: string) {
    await this.page.locator(`h2:has-text("${name}")`).waitFor({ state: 'visible' })
  }

  async setFolderLanguage(dir: string, value: string) {
    await this.page.getByLabel(`Language for ${dir}`, { exact: true }).fill(value)
  }

  async setRowLanguage(path: string, value: string) {
    await this.page.getByLabel(`Language for ${path}`, { exact: true }).fill(value)
  }

  async setAsideFolder(dir: string, value: string) {
    await this.page.getByLabel(`Folder for existing subtitles in ${dir}`, { exact: true }).fill(value)
  }

  async expectText(text: string | RegExp) {
    await expect(this.page.locator('.modal').getByText(text).first()).toBeVisible()
  }

  async expectInputValue(label: string, value: string) {
    await expect(this.page.getByLabel(label, { exact: true })).toHaveValue(value)
  }

  async move() {
    await this.moveButton.click()
  }

  async confirm() {
    await this.page.locator('.dialog .actions button.danger').click()
  }

  async expectMoveDisabled() {
    await expect(this.moveButton).toBeDisabled()
  }

  async expectSummary(text: string) {
    await expect(this.page.locator('.summary').getByText(text)).toBeVisible()
  }
}
