import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import './index.css'
import { arrive } from '@/arrival'
import { ScrollToTop } from '@/components/ScrollToTop'
import { whenLoggedOutElsewhere } from '@/lib/logout'
import { AddTitlePage } from '@/pages/AddTitlePage'
import { CreditsPage } from '@/pages/CreditsPage'
import { LoginPage } from '@/pages/LoginPage'
import { ManyTitlesPage } from '@/pages/ManyTitlesPage'
import { ReelPage } from '@/pages/ReelPage'
import { StatisticsPage } from '@/pages/StatisticsPage'
import { TitlePage } from '@/pages/TitlePage'

const queryClient = new QueryClient({
  defaultOptions: {
    // Being offline should show an error rather than wait silently.
    // That mode turns off reloading once the connection is back, so ask for it.
    queries: { retry: 1, networkMode: 'always', refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
})

void arrive(queryClient)

// As after logging out here, nothing private stays.
whenLoggedOutElsewhere(() => void queryClient.resetQueries())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<ReelPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/credits" element={<CreditsPage />} />
          <Route path="/titles/new" element={<AddTitlePage />} />
          <Route path="/titles/new/many" element={<ManyTitlesPage />} />
          <Route path="/titles/:id" element={<TitlePage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
