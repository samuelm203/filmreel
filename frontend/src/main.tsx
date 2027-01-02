import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router'
import './index.css'
import { arrive } from '@/arrival'
import { ScrollToTop } from '@/components/ScrollToTop'
import { keepOnDevice } from '@/lib/device-copy'
import { whenLoggedOutElsewhere } from '@/lib/logout'
import { Pages } from '@/pages/Pages'

const queryClient = new QueryClient({
  defaultOptions: {
    // Being offline should show an error rather than wait silently.
    // That mode turns off reloading once the connection is back, so ask for it.
    queries: { retry: 1, networkMode: 'always', refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
})

void arrive(queryClient)
keepOnDevice(queryClient)

// As after logging out here, nothing private stays.
whenLoggedOutElsewhere(() => void queryClient.resetQueries())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ScrollToTop />
        <Pages queryClient={queryClient} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
