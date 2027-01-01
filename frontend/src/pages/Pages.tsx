import type { QueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Glide } from '@/components/Glide'
import { AddTitlePage } from '@/pages/AddTitlePage'
import { CreditsPage } from '@/pages/CreditsPage'
import { LoginPage } from '@/pages/LoginPage'
import { ManyTitlesPage } from '@/pages/ManyTitlesPage'
import { ReelPage } from '@/pages/ReelPage'
import { StatisticsPage } from '@/pages/StatisticsPage'
import { TitlePage } from '@/pages/TitlePage'

/** Which page belongs to which address. */
export function Pages({ queryClient }: { queryClient: QueryClient }) {
  const { pathname } = useLocation()
  return (
    <Glide pathname={pathname} queryClient={queryClient}>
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
    </Glide>
  )
}
