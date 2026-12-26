import { mockMainData } from '@test'
import { render, waitFor } from '@testing-library/vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { maindata } from '@/entities/torrents'
import TorrentDetailsPage from './torrent-details.page.vue'

describe('TorrentDetailsPage', () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        // wrapper so the page's own <RouterView> renders this, not the page again
        path: '/torrent/:id',
        component: { template: '<RouterView />' },
        children: [
          { path: '', component: { template: '<div />' } },
          { path: 'content', component: { template: '<div />' } },
          { path: 'category', component: { template: '<div />' } },
          { path: 'rename', component: { template: '<div />' } },
          { path: 'subtitles', component: { template: '<div />' } },
        ],
      },
    ],
  })

  const renderPage = () =>
    render(TorrentDetailsPage, {
      global: { plugins: [router] },
    })

  beforeEach(async () => {
    await router.push('/torrent/abc')
    maindata.value = null
  })

  it('shows Rename and Subtitles only for rename-and-subtitles categories', async () => {
    // arrange
    mockMainData({ torrents: { abc: { name: 'Game', category: 'Games' } } })

    const { queryByText, getByText } = renderPage()

    // assert
    await waitFor(() => expect(getByText('Home')).toBeTruthy())
    expect(queryByText('Rename')).toBeNull()
    expect(queryByText('Subtitles')).toBeNull()

    // act
    maindata.value = null
    mockMainData({ torrents: { abc: { name: 'Show', category: 'series' } } })

    // assert
    await waitFor(() => expect(queryByText('Rename')).toBeTruthy())
    expect(queryByText('Subtitles')).toBeTruthy()

    // act
    maindata.value = null
    mockMainData({ torrents: { abc: { name: 'Pending conversion', category: 'To Convert' } } })

    // assert
    await waitFor(() => expect(queryByText('Rename')).toBeTruthy())
    expect(queryByText('Subtitles')).toBeTruthy()
  })
})
