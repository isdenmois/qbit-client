import { mainDataPollerStub, mockMainData } from '@test'
import { fireEvent, render, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainDataPollerKey, maindata } from '@/entities/torrents'
import { api, type TorrentFile } from '@/shared/api'
import TorrentSubtitles from './torrent-subtitles.vue'

const file = (index: number, name: string): TorrentFile => ({
  index,
  name,
  priority: 1,
  progress: 1,
  size: 100,
})

const filesSpy = vi.spyOn(api.torrent, 'files')
const pauseSpy = vi.spyOn(api.torrent, 'pause')
const resumeSpy = vi.spyOn(api.torrent, 'resume')
const renameFileSpy = vi.spyOn(api.torrent, 'renameFile')

const poller = { ...mainDataPollerStub, refresh: vi.fn() }

const renderSubtitles = async (files: TorrentFile[]) => {
  filesSpy.mockResolvedValue(files)
  maindata.value = null
  mockMainData({ torrents: { abc: { name: 'Test Torrent', state: 'uploading' } } })

  const utils = render(TorrentSubtitles, {
    props: { id: 'abc' },
    global: {
      provide: { [MainDataPollerKey as symbol]: poller },
    },
  })

  await waitFor(() => expect(filesSpy).toHaveBeenCalled())

  return utils
}

describe('TorrentSubtitles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    filesSpy.mockReset()
    pauseSpy.mockReset().mockResolvedValue('')
    resumeSpy.mockReset().mockResolvedValue('')
    renameFileSpy.mockReset().mockResolvedValue('')
  })

  it('lists misplaced subtitles with preselected matches and disabled unmatched rows', async () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Subs/Русские субтитры [Dreamers Team]/Show - 01.ass'),
      file(2, 'Root/Subs/Русские субтитры [Dreamers Team]/Show - 02.ass'),
      file(3, 'Root/Show - 01.en.srt'),
      file(4, 'Root/Русская озвучка/Show - 01.mka'),
    ]

    // act
    const { getByText, getByLabelText, getAllByText, queryByText } = await renderSubtitles(files)

    // assert
    await waitFor(() => expect(getByText(files[1].name)).toBeTruthy())
    expect(getByLabelText(`Language for Root/Subs/Русские субтитры [Dreamers Team]`).getAttribute('value')).toBe('ru')
    expect((getByLabelText(`Select ${files[1].name}`) as HTMLInputElement).checked).toBe(true)
    expect((getByLabelText(`Select ${files[2].name}`) as HTMLInputElement).checked).toBe(false)
    expect((getByLabelText(`Select ${files[2].name}`) as HTMLInputElement).disabled).toBe(true)
    expect(getAllByText('Root/Show - 01.ru.ass').length).toBeGreaterThan(0)
    expect(queryByText(files[3].name)).toBeFalsy()
    expect(queryByText(files[4].name)).toBeFalsy()
  })

  it('updates inherited rows from the folder language and reverts cleared row overrides', async () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Subs/Show - 01.ass'),
      file(2, 'Root/Show - 02.mkv'),
      file(3, 'Root/Subs/Show - 02.ass'),
    ]

    // act
    const { getByText, getByLabelText, queryByText } = await renderSubtitles(files)
    await waitFor(() => expect(getByText(files[1].name)).toBeTruthy())

    // assert: rows inherit und initially
    expect((getByLabelText(`Language for ${files[1].name}`) as HTMLInputElement).value).toBe('')
    expect((getByLabelText(`Language for ${files[3].name}`) as HTMLInputElement).value).toBe('')
    expect(getByText('Root/Show - 01.und.ass')).toBeTruthy()
    expect(getByText('Root/Show - 02.und.ass')).toBeTruthy()

    // act: pin a row override
    await fireEvent.update(getByLabelText(`Language for ${files[1].name}`), 'en')

    // assert
    expect(getByText('Root/Show - 01.en.ass')).toBeTruthy()
    expect(getByText('Root/Show - 02.und.ass')).toBeTruthy()

    // act: change folder language
    await fireEvent.update(getByLabelText('Language for Root/Subs'), 'ru')

    // assert
    expect(getByText('Root/Show - 01.en.ass')).toBeTruthy()
    expect(getByText('Root/Show - 02.ru.ass')).toBeTruthy()
    expect(queryByText('Root/Show - 02.und.ass')).toBeFalsy()
    expect((getByLabelText(`Language for ${files[3].name}`) as HTMLInputElement).placeholder).toBe('ru')

    // act: clear the row override
    await fireEvent.update(getByLabelText(`Language for ${files[1].name}`), '')

    // assert
    expect(getByText('Root/Show - 01.ru.ass')).toBeTruthy()
    expect((getByLabelText(`Language for ${files[1].name}`) as HTMLInputElement).placeholder).toBe('ru')
  })

  it('lets an unmatched subtitle pick a video and checks the row', async () => {
    // arrange
    const files = [
      file(0, 'Root/A/Show - 01.mkv'),
      file(1, 'Root/B/Show - 01.mkv'),
      file(2, 'Root/Subs/English/Show - 01.ass'),
    ]

    // act
    const { getByText, getByLabelText } = await renderSubtitles(files)
    await waitFor(() => expect(getByText(files[2].name)).toBeTruthy())

    const checkbox = getByLabelText(`Select ${files[2].name}`) as HTMLInputElement
    expect(checkbox.checked).toBe(false)
    expect(checkbox.disabled).toBe(true)

    await fireEvent.update(getByLabelText(`Video for ${files[2].name}`), '1')

    // assert
    await waitFor(() => {
      expect(checkbox.checked).toBe(true)
      expect(checkbox.disabled).toBe(false)
      expect(getByText('Root/B/Show - 01.en.ass')).toBeTruthy()
    })
  })

  it('shows an inline collision folder prompt, validates it, confirms, moves aside first, and summarizes', async () => {
    // arrange
    const files = [
      file(0, 'Root/Show - 01.mkv'),
      file(1, 'Root/Show - 01.ru.ass'),
      file(2, 'Root/Subs/Русские/Show - 01.ass'),
    ]

    // act
    const { getByText, getByLabelText, getByRole, getAllByRole } = await renderSubtitles(files)
    await waitFor(() => expect(getByText(files[2].name)).toBeTruthy())

    const folderInput = getByLabelText('Folder for existing subtitles in Root') as HTMLInputElement
    expect(folderInput.value).toBe('ru')
    expect(getByText(/Root\/ru\/Show - 01\.ru\.ass/)).toBeTruthy()

    await fireEvent.update(folderInput, 'orig')
    expect(getByText(/Root\/orig\/Show - 01\.ru\.ass/)).toBeTruthy()

    await fireEvent.update(folderInput, '../orig')
    expect(getByText('Folder name contains invalid characters')).toBeTruthy()
    expect((getByRole('button', { name: 'Move' }) as HTMLButtonElement).disabled).toBe(true)

    await fireEvent.update(folderInput, 'orig')
    await fireEvent.click(getByRole('button', { name: 'Move' }))

    // assert confirmation
    expect(getByText(/Move 1 subtitle file/)).toBeTruthy()
    expect(getByText(/move 1 existing subtitle file aside/)).toBeTruthy()

    // act
    await fireEvent.click(getAllByRole('button', { name: 'Move' }).at(-1) as HTMLElement)

    // assert
    await waitFor(() => {
      expect(renameFileSpy).toHaveBeenCalledWith('abc', 'Root/Show - 01.ru.ass', 'Root/orig/Show - 01.ru.ass')
      expect(renameFileSpy).toHaveBeenCalledWith('abc', 'Root/Subs/Русские/Show - 01.ass', 'Root/Show - 01.ru.ass')
    })
    expect(renameFileSpy.mock.calls.map((call) => call[1])).toStrictEqual([
      'Root/Show - 01.ru.ass',
      'Root/Subs/Русские/Show - 01.ass',
    ])
    expect(pauseSpy).not.toHaveBeenCalled()
    expect(resumeSpy).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(poller.refresh).toHaveBeenCalled()
      expect(getByText('Moved 1 subtitle file.')).toBeTruthy()
      expect(getByText('Moved 1 existing subtitle file aside.')).toBeTruthy()
    })
  })

  it('shows an empty state when there are no misplaced subtitles', async () => {
    // arrange
    const files = [file(0, 'Root/Show - 01.mkv'), file(1, 'Root/Show - 01.en.srt'), file(2, 'Root/Show - 01.mka')]

    // act
    const { getByText } = await renderSubtitles(files)

    // assert
    await waitFor(() => expect(getByText('No misplaced subtitles found.')).toBeTruthy())
  })
})
