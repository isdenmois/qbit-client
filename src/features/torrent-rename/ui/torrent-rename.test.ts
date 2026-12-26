import { mainDataPollerStub, mockMainData } from '@test'
import { fireEvent, render, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MainDataPollerKey, maindata } from '@/entities/torrents'
import { api, type TorrentFile } from '@/shared/api'
import TorrentRename from './torrent-rename.vue'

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
const renameSpy = vi.spyOn(api.torrent, 'rename')

const poller = { ...mainDataPollerStub, refresh: vi.fn() }

const renderRename = async (
  files: TorrentFile[],
  torrent: { name?: string; state?: 'downloading' | 'pausedUP' } = {},
) => {
  filesSpy.mockResolvedValue(files)
  maindata.value = null
  mockMainData({
    torrents: {
      abc: {
        name: torrent.name ?? 'the.show.2024.S02.1080p.WEB-DL',
        state: torrent.state ?? 'pausedUP',
      },
    },
  })

  const utils = render(TorrentRename, {
    props: { id: 'abc' },
    global: {
      provide: { [MainDataPollerKey as symbol]: poller },
    },
  })

  await waitFor(() => expect(utils.getAllByText(files[0].name).length).toBeGreaterThan(0))

  return utils
}

describe('TorrentRename', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    filesSpy.mockReset()
    pauseSpy.mockReset().mockResolvedValue('')
    resumeSpy.mockReset().mockResolvedValue('')
    renameFileSpy.mockReset().mockResolvedValue('')
    renameSpy.mockReset().mockResolvedValue('')
  })

  const episodeFiles = () => [
    file(0, 'Old/Season 2/01.mkv'),
    file(1, 'Old/Season 2/01.en.srt'),
    file(2, 'Old/Season 2/02.mkv'),
    file(3, 'Old/Season 2/info.nfo'),
    file(4, 'Old/Season 2/sample.mkv'),
  ]

  it('prefills from the torrent name, preselects cards, and previews title/season paths', async () => {
    // arrange & act
    const { getByLabelText, getByText } = await renderRename(episodeFiles())

    // assert
    expect((getByLabelText('Series') as HTMLInputElement).value).toBe('The Show')
    expect((getByLabelText('Year') as HTMLInputElement).value).toBe('2024')
    expect((getByLabelText('Year') as HTMLInputElement).disabled).toBe(false)
    expect((getByLabelText('Season number') as HTMLInputElement).value).toBe('2')
    expect((getByLabelText('Start episode') as HTMLInputElement).value).toBe('1')

    expect((getByLabelText('Title') as HTMLInputElement).checked).toBe(true)
    expect((getByLabelText('Season folder') as HTMLInputElement).checked).toBe(true)
    expect((getByLabelText('Include year') as HTMLInputElement).checked).toBe(false)

    expect((getByLabelText('Select card for Old/Season 2/01.mkv') as HTMLInputElement).checked).toBe(true)
    expect((getByLabelText('Select card for Old/Season 2/02.mkv') as HTMLInputElement).checked).toBe(true)
    expect((getByLabelText('Select folder card for Old/Season 2') as HTMLInputElement).checked).toBe(true)
    expect(getByText('The Show/Season 02/info.nfo')).toBeTruthy()
    expect(getByText('The Show/Season 02/sample.mkv')).toBeTruthy()
    expect((getByLabelText('Old/Season 2/01.en.srt suffix') as HTMLInputElement).value).toBe('.en')
    expect((getByLabelText('Old/Season 2/01.en.srt suffix') as HTMLInputElement).disabled).toBe(false)

    expect(getByText('The Show/Season 02/S02E01.mkv')).toBeTruthy()
    expect(getByText('The Show/Season 02/S02E02.mkv')).toBeTruthy()
    expect(getByText('The Show/Season 02/S02E01.en.srt')).toBeTruthy()
    expect((getByText('Apply') as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows files under subtitle folders in dedicated folder cards and moves them with the video', async () => {
    // arrange & act
    const { getByLabelText, getByText } = await renderRename([
      file(0, 'Old/01.mkv'),
      file(1, 'Old/eng sub/01.en.srt'),
      file(2, 'Old/eng sub/fonts_FuktLogik/arial.ttf'),
      file(3, 'Old/eng sub/Comment.txt'),
    ])

    // assert
    expect((getByLabelText('Select folder card for Old/eng sub/fonts_FuktLogik') as HTMLInputElement).checked).toBe(
      true,
    )
    expect((getByLabelText('Select folder card for Old/eng sub') as HTMLInputElement).checked).toBe(true)
    expect(getByText('The Show/Season 02/eng sub/fonts_FuktLogik/arial.ttf')).toBeTruthy()
    expect(getByText('The Show/Season 02/eng sub/Comment.txt')).toBeTruthy()

    // act
    await fireEvent.click(getByLabelText('Select folder card for Old/eng sub/fonts_FuktLogik'))

    // assert
    expect((getByLabelText('Select folder card for Old/eng sub/fonts_FuktLogik') as HTMLInputElement).checked).toBe(
      false,
    )
    expect(getByText('The Show/Season 02/eng sub/Comment.txt')).toBeTruthy()
  })

  it('toggles a card when its title line is clicked', async () => {
    // arrange & act
    const { getAllByText, getByLabelText } = await renderRename(episodeFiles())

    // assert
    expect((getByLabelText('Select card for Old/Season 2/01.mkv') as HTMLInputElement).checked).toBe(true)

    // act
    await fireEvent.click(getAllByText('Old/Season 2/01.mkv')[0])

    // assert
    expect((getByLabelText('Select card for Old/Season 2/01.mkv') as HTMLInputElement).checked).toBe(false)

    // act
    await fireEvent.click(getAllByText('Old/Season 2/01.mkv')[0])

    // assert
    expect((getByLabelText('Select card for Old/Season 2/01.mkv') as HTMLInputElement).checked).toBe(true)
  })

  it('builds the folder path from checked Title, Season, and Year options', async () => {
    // arrange
    const { getByLabelText, getByText, queryByText } = await renderRename(episodeFiles())

    // act
    await fireEvent.update(getByLabelText('Series'), 'The Show: Part 2')
    await fireEvent.click(getByLabelText('Include year'))

    // assert
    expect((getByLabelText('Include year') as HTMLInputElement).disabled).toBe(false)
    expect(getByText('The Show - Part 2 (2024)/Season 02/S02E01.mkv')).toBeTruthy()

    // act
    await fireEvent.click(getByLabelText('Title'))

    // assert
    expect((getByLabelText('Include year') as HTMLInputElement).disabled).toBe(true)
    expect((getByLabelText('Include year') as HTMLInputElement).checked).toBe(false)
    expect(getByText('Season 02/S02E01.mkv')).toBeTruthy()
    expect(queryByText('The Show - Part 2 (2024)/Season 02/S02E01.mkv')).toBeFalsy()
  })

  it('toggles a whole card off and on, including its sidecars', async () => {
    // arrange
    const { getByLabelText, getByText, queryByText } = await renderRename(episodeFiles())
    const card = getByLabelText('Select card for Old/Season 2/01.mkv') as HTMLInputElement
    expect(card.checked).toBe(true)
    expect(getByText('The Show/Season 02/S02E01.en.srt')).toBeTruthy()

    // act
    await fireEvent.click(card)

    // assert
    expect(card.checked).toBe(false)
    expect((getByLabelText('Old/Season 2/01.en.srt suffix') as HTMLInputElement).disabled).toBe(true)
    expect((getByLabelText('Old/Season 2/01.mkv season') as HTMLInputElement).disabled).toBe(true)
    expect(queryByText('The Show/Season 02/S02E01.mkv')).toBeFalsy()
    expect(queryByText('The Show/Season 02/S02E01.en.srt')).toBeFalsy()
    expect(getByText('The Show/Season 02/S02E02.mkv')).toBeTruthy()

    // act
    await fireEvent.click(card)

    // assert
    expect(card.checked).toBe(true)
    expect(getByText('The Show/Season 02/S02E01.mkv')).toBeTruthy()
    expect(getByText('The Show/Season 02/S02E01.en.srt')).toBeTruthy()
  })

  it('edits season and episode per card and sidecars inherit read-only', async () => {
    // arrange
    const { getByLabelText, getByText, queryByText } = await renderRename(episodeFiles())

    // act
    await fireEvent.update(getByLabelText('Old/Season 2/01.mkv episode'), '7')

    // assert
    expect(getByText('The Show/Season 02/S02E07.mkv')).toBeTruthy()
    expect(getByText('The Show/Season 02/S02E07.en.srt')).toBeTruthy()
    expect(getByText('The Show/Season 02/S02E02.mkv')).toBeTruthy()
    expect(queryByText('The Show/Season 02/S02E01.en.srt')).toBeFalsy()
  })

  it('edits a sidecar suffix, changing the preview and surviving a top-level change', async () => {
    // arrange
    const { getByLabelText, getByText } = await renderRename(episodeFiles())

    // act
    await fireEvent.update(getByLabelText('Old/Season 2/01.en.srt suffix'), 'ru')

    // assert
    expect(getByText('The Show/Season 02/S02E01.ru.srt')).toBeTruthy()
    expect((getByLabelText('Old/Season 2/01.en.srt suffix') as HTMLInputElement).value).toBe('ru')

    // act
    await fireEvent.update(getByLabelText('Series'), 'Other Show')

    // assert
    expect(getByText('Other Show/Season 02/S02E01.ru.srt')).toBeTruthy()
    expect((getByLabelText('Old/Season 2/01.en.srt suffix') as HTMLInputElement).value).toBe('ru')
  })

  it('puts unmatched sidecars in a folder card without a suffix input', async () => {
    // arrange & act
    const { getByLabelText, getByText, queryByLabelText } = await renderRename([
      ...episodeFiles(),
      file(5, 'Old/Season 2/unmatched.en.srt'),
    ])

    // assert
    expect((getByLabelText('Select folder card for Old/Season 2') as HTMLInputElement).checked).toBe(true)
    expect(getByText('The Show/Season 02/unmatched.en.srt')).toBeTruthy()
    expect(queryByLabelText('Old/Season 2/unmatched.en.srt suffix')).toBeFalsy()
  })

  it('guesses season from a folder name and episode from a localized filename', async () => {
    // arrange & act
    const { getByLabelText, getByText } = await renderRename([file(0, 'Солдаты 3/10 серия.mkv')], {
      name: 'Солдаты 3',
    })

    // assert
    expect((getByLabelText('Series') as HTMLInputElement).value).toBe('Солдаты')
    expect((getByLabelText('Season number') as HTMLInputElement).value).toBe('3')
    expect((getByLabelText('Солдаты 3/10 серия.mkv season') as HTMLInputElement).value).toBe('3')
    expect((getByLabelText('Солдаты 3/10 серия.mkv episode') as HTMLInputElement).value).toBe('10')
    expect(getByText('Солдаты/Season 03/S03E10.mkv')).toBeTruthy()
  })

  it('syncs the top Season field to a season guessed from file folders', async () => {
    // arrange & act
    const { getByLabelText, getByText } = await renderRename([file(0, 'Солдаты 3/10 серия.mkv')], {
      name: 'Old.Release',
    })

    // assert
    expect((getByLabelText('Season number') as HTMLInputElement).value).toBe('3')
    expect(getByText('Old Release/Season 03/S03E10.mkv')).toBeTruthy()
  })

  it('applies the top Season field to episodes parsed from filenames', async () => {
    // arrange
    const { getByLabelText, getByText } = await renderRename([file(0, 'Old/Show.S01E01.mkv')], {
      name: 'Show.S01.1080p',
    })
    expect(getByText('Show/Season 01/S01E01.mkv')).toBeTruthy()

    // act
    await fireEvent.update(getByLabelText('Season number'), '2')

    // assert
    expect(getByText('Show/Season 02/S02E01.mkv')).toBeTruthy()
  })

  it('resets manual row edits whenever a top field changes', async () => {
    // arrange
    const { getByLabelText, getByText } = await renderRename(episodeFiles())
    const episodeInput = getByLabelText('Old/Season 2/01.mkv episode')
    expect((episodeInput as HTMLInputElement).value).toBe('1')

    // act
    await fireEvent.update(episodeInput, '7')

    // assert
    expect(getByText('The Show/Season 02/S02E07.mkv')).toBeTruthy()

    // act
    await fireEvent.update(getByLabelText('Series'), 'Other Show')

    // assert
    expect((getByLabelText('Old/Season 2/01.mkv episode') as HTMLInputElement).value).toBe('1')
    expect(getByText('Other Show/Season 02/S02E01.mkv')).toBeTruthy()
  })

  it('blocks Apply on duplicate targets', async () => {
    // arrange & act
    const { getAllByText, queryByText } = await renderRename([file(0, 'Old/01.mkv'), file(1, 'Old/01 - copy.mkv')])

    // assert
    expect(getAllByText('Duplicate target path')).toHaveLength(2)
    expect(queryByText('Apply')?.getAttribute('disabled')).not.toBeNull()
  })

  it('pauses an active torrent, renames files and torrent, resumes, refreshes, and summarizes', async () => {
    // arrange
    const { getByLabelText, getByRole, getAllByRole, getByText } = await renderRename(episodeFiles().slice(0, 3), {
      state: 'downloading',
    })

    // act
    await fireEvent.click(getByRole('button', { name: 'Apply' }))

    // assert confirmation mentions pause/resume
    expect(getByText(/paused during the rename and resumed afterward/)).toBeTruthy()

    // act
    await fireEvent.click(getAllByRole('button', { name: 'Apply' }).at(-1) as HTMLElement)

    // assert
    await waitFor(() => {
      expect(renameSpy).toHaveBeenCalledWith('abc', 'The Show Season 2')
    })
    expect(pauseSpy).toHaveBeenCalledWith('abc')
    expect(renameFileSpy).toHaveBeenCalledWith('abc', 'Old/Season 2/01.mkv', 'The Show/Season 02/S02E01.mkv')
    expect(renameFileSpy).toHaveBeenCalledWith('abc', 'Old/Season 2/01.en.srt', 'The Show/Season 02/S02E01.en.srt')
    expect(renameFileSpy).toHaveBeenCalledWith('abc', 'Old/Season 2/02.mkv', 'The Show/Season 02/S02E02.mkv')
    expect(resumeSpy).toHaveBeenCalledWith('abc')
    expect(poller.refresh).toHaveBeenCalled()
    expect(getByText('Renamed 3 files.')).toBeTruthy()
    expect(getByText('Torrent renamed to "The Show Season 2".')).toBeTruthy()
    expect(getByLabelText('Select card for Old/Season 2/01.mkv')).toBeTruthy()
  })

  it('reports partial failures in the summary and still renames the torrent', async () => {
    // arrange
    renameFileSpy.mockImplementation(async (_id: string, oldPath: string) => {
      if (oldPath === 'Old/Season 2/01.mkv') {
        throw new Error('denied')
      }

      return ''
    })
    const { getByRole, getAllByRole, getByText } = await renderRename(episodeFiles().slice(0, 3))

    // act
    await fireEvent.click(getByRole('button', { name: 'Apply' }))
    await fireEvent.click(getAllByRole('button', { name: 'Apply' }).at(-1) as HTMLElement)

    // assert
    await waitFor(() => {
      expect(getByText('Failed to rename Old/Season 2/01.mkv: denied')).toBeTruthy()
    })
    expect(getByText('Renamed 2 files.')).toBeTruthy()
    expect(getByText('Torrent renamed to "The Show Season 2".')).toBeTruthy()
    expect(renameSpy).toHaveBeenCalledTimes(1)
  })
})
