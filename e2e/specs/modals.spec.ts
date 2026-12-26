import { expect, test } from '@playwright/test'
import { mockAppPreferences } from '../mocks/app.mock'
import { applyDefaultMocks, maindataSeed, mockMaindata } from '../mocks/handlers'
import {
  mockTorrentActions,
  mockTorrentAdd,
  mockTorrentFiles,
  mockTorrentParseMetadata,
  mockTorrentProperties,
  sampleTorrentMetadata,
} from '../mocks/torrents.mock'
import { mockTransferLimits } from '../mocks/transfer.mock'
import { HomePage } from '../pages/home.page'
import { AddTorrentModal } from '../pages/modals/add-torrent.modal'
import { LimitsModal } from '../pages/modals/limits.modal'
import { TorrentCategoryModal } from '../pages/modals/torrent-category.modal'
import { TorrentContentModal } from '../pages/modals/torrent-content.modal'
import { TorrentDetailsModal } from '../pages/modals/torrent-details.modal'
import { TorrentRenameModal } from '../pages/modals/torrent-rename.modal'
import { TorrentSubtitlesModal } from '../pages/modals/torrent-subtitles.modal'
import { routes } from '../utils/routes'
import { takeModalScreenshot, takeScreenshot } from '../utils/take-screenshot'

test.beforeEach(async ({ page }) => {
  await applyDefaultMocks(page)
})

test('add torrent: select file, category, submit', async ({ page }) => {
  await mockTorrentAdd(page)
  const home = new HomePage(page)
  await home.goto('/')

  const modal = new AddTorrentModal(page)

  const selectFile = modal.selectFile('e2e/fixtures/sample.torrent')
  await home.openAddTorrent()
  await modal.expectOpen()
  await selectFile
  await modal.selectCategory('Anime')

  await takeModalScreenshot(page, 'add-torrent')

  await modal.submit()
  await expect(page).toHaveURL('/')
})

test('add torrent: select priorities before creation', async ({ page }) => {
  const add = await mockTorrentAdd(page)
  const parse = await mockTorrentParseMetadata(page, [sampleTorrentMetadata])
  const home = new HomePage(page)
  await home.goto('/')

  const modal = new AddTorrentModal(page)

  const selectFile = modal.selectFile('e2e/fixtures/sample.torrent')
  await home.openAddTorrent()
  await modal.expectOpen()
  await selectFile

  // act: tick the checkbox, the parsed explorer replaces the form, skip the first file
  await modal.checkPriorities()
  await modal.expectExplorer('my files')
  await modal.selectExplorerFile('file 1.txt')
  await modal.skipSelection()

  await takeModalScreenshot(page, 'add-torrent-priorities')

  await modal.submit()

  // assert: the add request carries the picked priorities
  await expect(page).toHaveURL('/')
  expect(parse.requests).toBe(1)
  expect(add[0].filePriorities).toBe('0,1')
})

test('add torrent: back from priorities adds without filePriorities', async ({ page }) => {
  const add = await mockTorrentAdd(page)
  const home = new HomePage(page)
  await home.goto('/')

  const modal = new AddTorrentModal(page)

  const selectFile = modal.selectFile('e2e/fixtures/sample.torrent')
  await home.openAddTorrent()
  await modal.expectOpen()
  await selectFile

  // act: tick the checkbox, then go back to the form
  await modal.checkPriorities()
  await modal.expectExplorer('my files')
  await modal.backToForm()
  await modal.expectForm()

  await modal.submit()

  // assert: the add request has no priorities after clearing them
  await expect(page).toHaveURL('/')
  expect(add[0].filePriorities).toBeUndefined()
})

test('limits: change download/upload limits', async ({ page }) => {
  // arrange
  const limits = await mockTransferLimits(page)
  const preferencesUpdates = await mockAppPreferences(page)
  await page.goto('/limits')

  const modal = new LimitsModal(page)
  await modal.expectOpen()

  // act
  await modal.setDownloadLimit('5 MB')
  await modal.expectDownloadLimitSelected('5 MB')
  await modal.setUploadLimit('3 MB')
  await modal.expectUploadLimitSelected('3 MB')
  await modal.setMaxActiveDownloads('3')
  await modal.expectMaxActiveDownloadsSelected('3')
  await modal.setMaxRatio('5')
  await modal.expectMaxRatioSelected('5')

  // assert
  expect(limits.download).toContain(5 * 1024 * 1024)
  expect(limits.upload).toContain(3 * 1024 * 1024)
  expect(preferencesUpdates).toContainEqual({ max_active_downloads: 3 })
  expect(preferencesUpdates).toContainEqual({ max_ratio: 5 })
  await takeModalScreenshot(page, 'limits')
})

test('torrent details: pause/resume/delete', async ({ page }) => {
  const modal = new TorrentDetailsModal(page)
  const actions = await mockTorrentActions(page)
  await mockTorrentProperties(page, '1111111111111111111111111111111111111111', { comment: '' })

  await test.step('Open details modal', async () => {
    await page.goto(routes.torrentDetails('1111111111111111111111111111111111111111'))

    await modal.expectOpen('Downloading Torrent')
  })

  await test.step('Pause torrent', async () => {
    await modal.pause()
    await modal.expectPaused()

    expect(actions.stop).toHaveLength(1)
  })

  await test.step('Resume torrent', async () => {
    await modal.resume()
    await modal.expectResumed()

    expect(actions.start).toHaveLength(1)
  })

  await test.step('Delete torrent', async () => {
    await modal.delete()
    await modal.setDeleteFiles(true)
    await takeScreenshot(page, 'delete-dialog')

    await modal.confirmDelete()

    await expect(page).toHaveURL('/')
    expect(actions.delete).toHaveLength(1)
  })
})

test('torrent content: navigate folders, change priority', async ({ page }) => {
  const modal = new TorrentContentModal(page)
  await mockTorrentProperties(page, '1111111111111111111111111111111111111111', { comment: '' })
  await mockTorrentFiles(page, '1111111111111111111111111111111111111111', [
    {
      index: 0,
      name: 'Season 1/episode.mkv',
      priority: 1,
      progress: 0.5,
      size: 1_000_000_000,
    },
    {
      index: 1,
      name: 'Season 2/episode.mkv',
      priority: 1,
      progress: 0.5,
      size: 1_000_000_000,
    },
  ])

  await page.goto(routes.torrentContent('1111111111111111111111111111111111111111'))

  await modal.expectOpen('Downloading Torrent')
  await takeModalScreenshot(page, 'torrent-content')

  // act: show sizes
  await modal.toggleSizes()

  // assert: folder size aggregates its files (1 000 000 000 bytes ≈ 954 MB)
  await modal.expectFolderSize('Season 1', '954 MB')

  await modal.openFolder('Season 1')
  await takeModalScreenshot(page, 'torrent-content-dir')

  await modal.selectFile('episode.mkv')
  await modal.setPriority(7)
})

test('torrent content: select folder, expand its files for priority', async ({ page }) => {
  const modal = new TorrentContentModal(page)
  const actions = await mockTorrentActions(page)
  await mockTorrentProperties(page, '1111111111111111111111111111111111111111', { comment: '' })
  await mockTorrentFiles(page, '1111111111111111111111111111111111111111', [
    {
      index: 0,
      name: 'Season 1/episode.mkv',
      priority: 1,
      progress: 0.5,
      size: 1_000_000_000,
    },
    {
      index: 1,
      name: 'Season 1/bonus/special.mkv',
      priority: 1,
      progress: 0.5,
      size: 500_000_000,
    },
    {
      index: 2,
      name: 'Season 2/episode.mkv',
      priority: 1,
      progress: 0.5,
      size: 1_000_000_000,
    },
  ])

  await page.goto(routes.torrentContent('1111111111111111111111111111111111111111'))

  await modal.expectOpen('Downloading Torrent')

  // act: right-click the folder to select the whole tree
  await modal.selectFolder('Season 1')
  await modal.expectFolderSelected('Season 1')
  await takeModalScreenshot(page, 'torrent-content-folder-selected')

  // act: send a priority
  await modal.setPriority(7)

  // assert: the selection is cleared once the request completed
  await expect(page.locator('.modal .bottom button')).toHaveCount(0)

  // assert: one filePrio request with all descendant indexes expanded
  expect(actions.filePrio).toHaveLength(1)
  const request = actions.filePrio[0]
  expect(request.hash).toBe('1111111111111111111111111111111111111111')
  expect(
    request.id
      .split('|')
      .map(Number)
      .sort((a, b) => a - b),
  ).toEqual([0, 1])
  expect(request.priority).toBe('7')
})

test('torrent content: enabling a skipped file resumes a paused torrent', async ({ page }) => {
  const modal = new TorrentContentModal(page)
  const actions = await mockTorrentActions(page)
  const hash = '1111111111111111111111111111111111111111'
  const data = maindataSeed()

  data.torrents[hash] = { ...data.torrents[hash], state: 'stoppedDL' }

  await mockMaindata(page, data)
  await mockTorrentProperties(page, hash, { comment: '' })
  await mockTorrentFiles(page, hash, [{ index: 0, name: 'episode.mkv', priority: 0, progress: 0, size: 1_000_000_000 }])

  await page.goto(routes.torrentContent(hash))

  await modal.expectOpen('Downloading Torrent')
  await modal.selectFile('episode.mkv')

  // act: unskip the only file
  await modal.setPriority(1)

  // assert: the paused torrent is resumed
  await expect.poll(() => actions.start.length).toBe(1)
  expect(actions.start[0].hashes).toBe(hash)
})

test('torrent rename: defaults preselect cards and sidecars, subfolder sidecar keeps rus/ offset', async ({ page }) => {
  const modal = new TorrentRenameModal(page)
  const actions = await mockTorrentActions(page)
  const hash = '2222222222222222222222222222222222222222'
  const seed = maindataSeed()
  seed.torrents[hash] = {
    ...seed.torrents[hash],
    name: 'the.show.2024.S02.1080p.WEB-DL',
    state: 'uploading',
  }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [
    { index: 0, name: 'Old/Season 2/01.mkv', priority: 1, progress: 1, size: 1 },
    { index: 1, name: 'Old/Season 2/rus/01.ru.srt', priority: 1, progress: 1, size: 1 },
    { index: 2, name: 'Old/Season 2/02.mkv', priority: 1, progress: 1, size: 1 },
    { index: 3, name: 'Old/Season 2/info.nfo', priority: 1, progress: 1, size: 1 },
    { index: 4, name: 'Old/Season 2/sample.mkv', priority: 1, progress: 1, size: 1 },
  ])

  await page.goto(routes.torrentRename(hash))

  await modal.expectOpen('the.show.2024.S02.1080p.WEB-DL')
  await expect(modal.seriesInput).toHaveValue('The Show')
  await expect(modal.yearInput).toHaveValue('2024')
  await expect(modal.seasonInput).toHaveValue('2')
  // Title and Season default on, Year defaults off
  await modal.expectChecked('Title')
  await modal.expectChecked('Season folder')
  await modal.expectUnchecked('Include year')
  // Cards, their sidecars, and the folder card for remaining files are preselected
  await modal.expectCardChecked('Old/Season 2/01.mkv')
  await modal.expectCardChecked('Old/Season 2/02.mkv')
  await modal.expectSuffixValue('Old/Season 2/rus/01.ru.srt', '.ru')
  await modal.expectFolderCardChecked('Old/Season 2')
  await modal.expectText('The Show/Season 02/S02E01.mkv')
  await modal.expectText('The Show/Season 02/rus/S02E01.ru.srt')
  await modal.expectText('The Show/Season 02/S02E02.mkv')
  await modal.expectText('The Show/Season 02/info.nfo')
  await modal.expectText('The Show/Season 02/sample.mkv')

  await modal.apply()
  await expect(page.locator('.dialog')).toContainText('paused during the rename and resumed afterward')
  await modal.confirm()

  await expect.poll(() => actions.rename.length).toBe(1)
  expect(actions.stop).toHaveLength(1)
  expect(actions.start).toHaveLength(1)
  expect(actions.renameFile).toHaveLength(5)
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/rus/01.ru.srt',
    newPath: 'The Show/Season 02/rus/S02E01.ru.srt',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/01.mkv',
    newPath: 'The Show/Season 02/S02E01.mkv',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/02.mkv',
    newPath: 'The Show/Season 02/S02E02.mkv',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/info.nfo',
    newPath: 'The Show/Season 02/info.nfo',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/sample.mkv',
    newPath: 'The Show/Season 02/sample.mkv',
  })
  expect(actions.rename[0]).toMatchObject({ hash, name: 'The Show Season 2' })
  await modal.expectSummary('Renamed 5 files.')
  await modal.expectSummary('Torrent renamed to "The Show Season 2".')
})

test('torrent rename: Title and Season off renames in place and skips torrent rename', async ({ page }) => {
  const modal = new TorrentRenameModal(page)
  const actions = await mockTorrentActions(page)
  const hash = '2222222222222222222222222222222222222222'
  const seed = maindataSeed()
  seed.torrents[hash] = {
    ...seed.torrents[hash],
    name: 'the.show.2024.S02.1080p.WEB-DL',
    state: 'pausedUP',
  }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [
    { index: 0, name: 'Old/Season 2/01.mkv', priority: 1, progress: 1, size: 1 },
    { index: 1, name: 'Old/Season 2/01.en.srt', priority: 1, progress: 1, size: 1 },
  ])

  await page.goto(routes.torrentRename(hash))

  await modal.expectOpen('the.show.2024.S02.1080p.WEB-DL')
  await modal.uncheckTitle()
  await modal.uncheckSeasonFolder()
  await modal.expectText('Old/Season 2/S02E01.mkv')
  await modal.expectText('Old/Season 2/S02E01.en.srt')

  await modal.apply()
  await modal.confirm()

  await expect.poll(() => actions.renameFile.length).toBe(2)
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/01.mkv',
    newPath: 'Old/Season 2/S02E01.mkv',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Old/Season 2/01.en.srt',
    newPath: 'Old/Season 2/S02E01.en.srt',
  })
  expect(actions.rename).toHaveLength(0)
  await modal.expectSummary('Renamed 2 files.')
})

test('torrent rename: blocks duplicate targets', async ({ page }) => {
  const modal = new TorrentRenameModal(page)
  const hash = '2222222222222222222222222222222222222222'
  const seed = maindataSeed()
  seed.torrents[hash] = { ...seed.torrents[hash], name: 'Show.S01.1080p' }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [
    { index: 0, name: 'Old/01.mkv', priority: 1, progress: 1, size: 1 },
    { index: 1, name: 'Old/01 - copy.mkv', priority: 1, progress: 1, size: 1 },
  ])

  await page.goto(routes.torrentRename(hash))

  await modal.expectOpen('Show.S01.1080p')
  await expect(page.locator('.modal').getByText('Duplicate target path')).toHaveCount(2)
  await modal.expectApplyDisabled()
})

test('torrent rename: reports partial failures and keeps going', async ({ page }) => {
  const modal = new TorrentRenameModal(page)
  const hash = '2222222222222222222222222222222222222222'
  const actions = await mockTorrentActions(page, {
    failRenamePaths: ['Old/Season 2/01.mkv'],
  })
  const seed = maindataSeed()
  seed.torrents[hash] = {
    ...seed.torrents[hash],
    name: 'the.show.2024.S02.1080p.WEB-DL',
    state: 'pausedUP',
  }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [
    { index: 0, name: 'Old/Season 2/01.mkv', priority: 1, progress: 1, size: 1 },
    { index: 1, name: 'Old/Season 2/02.mkv', priority: 1, progress: 1, size: 1 },
  ])

  await page.goto(routes.torrentRename(hash))

  await modal.expectOpen('the.show.2024.S02.1080p.WEB-DL')
  await modal.apply()
  await modal.confirm()

  await expect.poll(() => actions.renameFile.length).toBe(2)
  expect(actions.stop).toHaveLength(0)
  await expect(page.locator('.summary')).toContainText('Failed to rename Old/Season 2/01.mkv')
  await modal.expectSummary('Renamed 1 file.')
  await modal.expectSummary('Torrent renamed to "The Show Season 2".')
})

test('torrent subtitles: move misplaced subtitles, number duplicates, and set collisions aside', async ({ page }) => {
  const modal = new TorrentSubtitlesModal(page)
  const actions = await mockTorrentActions(page)
  const hash = '2222222222222222222222222222222222222222'
  const seed = maindataSeed()
  seed.torrents[hash] = { ...seed.torrents[hash], name: 'Anime Show', state: 'uploading' }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [
    { index: 0, name: 'Root/Show - 01.mkv', priority: 1, progress: 1, size: 1 },
    { index: 1, name: 'Root/Show - 02.mkv', priority: 1, progress: 1, size: 1 },
    { index: 2, name: 'Root/Русские субтитры [Dreamers Team]/Show - 01.ass', priority: 1, progress: 1, size: 1 },
    { index: 3, name: 'Root/Русские субтитры [Dreamers Team]/Show - 02.ass', priority: 1, progress: 1, size: 1 },
    { index: 4, name: 'Root/Русские субтитры [Dreamers Team]/Show - 01.srt', priority: 1, progress: 1, size: 1 },
    { index: 5, name: 'Root/Show - 01.ru.ass', priority: 1, progress: 1, size: 1 },
    { index: 6, name: 'Root/Русская озвучка [AAC]/Show - 01.mka', priority: 1, progress: 1, size: 1 },
  ])

  await page.goto(routes.torrentSubtitles(hash))

  await modal.expectOpen('Anime Show')
  await modal.expectInputValue('Language for Root/Русские субтитры [Dreamers Team]', 'ru')
  await modal.expectText('Root/Show - 01.ru.2.srt')
  await modal.expectInputValue('Folder for existing subtitles in Root', 'ru')

  await modal.setAsideFolder('Root', 'orig')
  await modal.expectText(/Root\/orig\/Show - 01\.ru\.ass/)

  await modal.move()
  await expect(page.locator('.dialog')).toContainText('Move 3 subtitle files')
  await expect(page.locator('.dialog')).toContainText('move 1 existing subtitle file aside')
  await modal.confirm()

  await expect.poll(() => actions.renameFile.length).toBe(4)
  expect(actions.stop).toHaveLength(0)
  expect(actions.start).toHaveLength(0)
  expect(actions.renameFile[0]).toMatchObject({
    hash,
    oldPath: 'Root/Show - 01.ru.ass',
    newPath: 'Root/orig/Show - 01.ru.ass',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Root/Русские субтитры [Dreamers Team]/Show - 01.ass',
    newPath: 'Root/Show - 01.ru.ass',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Root/Русские субтитры [Dreamers Team]/Show - 01.srt',
    newPath: 'Root/Show - 01.ru.2.srt',
  })
  expect(actions.renameFile).toContainEqual({
    hash,
    oldPath: 'Root/Русские субтитры [Dreamers Team]/Show - 02.ass',
    newPath: 'Root/Show - 02.ru.ass',
  })
  await modal.expectSummary('Moved 3 subtitle files.')
  await modal.expectSummary('Moved 1 existing subtitle file aside.')
})

test('torrent rename: guesses season from a folder name', async ({ page }) => {
  const modal = new TorrentRenameModal(page)
  const hash = '2222222222222222222222222222222222222222'
  const seed = maindataSeed()
  seed.torrents[hash] = {
    ...seed.torrents[hash],
    name: 'Солдаты 3',
    state: 'pausedUP',
  }

  await mockMaindata(page, seed)
  await mockTorrentFiles(page, hash, [{ index: 0, name: 'Солдаты 3/10 серия.mkv', priority: 1, progress: 1, size: 1 }])

  await page.goto(routes.torrentRename(hash))

  await modal.expectOpen('Солдаты 3')
  await expect(modal.seriesInput).toHaveValue('Солдаты')
  await expect(modal.seasonInput).toHaveValue('3')
  await modal.expectText('Солдаты/Season 03/S03E10.mkv')
})

test('torrent category: change category', async ({ page }) => {
  await page.goto(routes.torrentCategory('2222222222222222222222222222222222222222'))

  const modal = new TorrentCategoryModal(page)
  await modal.expectOpen('Completed Torrent')
  await modal.selectCategory('Games')
  await takeModalScreenshot(page, 'torrent-category')
})
