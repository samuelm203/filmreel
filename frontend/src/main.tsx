import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import './index.css'
import { ScrollToTop } from '@/components/ScrollToTop'
import { LoginPage } from '@/pages/LoginPage'
import { ReelPage } from '@/pages/ReelPage'

const queryClient = new QueryClient({
  defaultOptions: {
    // Being offline should show an error rather than wait silently.
    // That mode turns off reloading once the connection is back, so ask for it.
    queries: { retry: 1, networkMode: 'always', refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<ReelPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
