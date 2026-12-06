import { lazy, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import '@fontsource-variable/inter'
import './styles/app.css'
import { ApiError, isAbort } from './api/client'
import { Empty } from './components/ui'
import { PreferencesProvider } from './state/preferences'
import { ToastProvider } from './state/toasts'
import Shell from './layout/shell'

const Overview = lazy(() => import('./pages/overview'))
const Chat = lazy(() => import('./pages/chat'))
const Knowledge = lazy(() => import('./pages/knowledge'))
const Search = lazy(() => import('./pages/search'))
const Evaluation = lazy(() => import('./pages/evaluation'))
const Analytics = lazy(() => import('./pages/analytics'))
const Health = lazy(() => import('./pages/health'))
const Settings = lazy(() => import('./pages/settings'))

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: (count, error) => count < 1 && !isAbort(error) && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <PreferencesProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Shell />}>
                <Route index element={<Overview />} />
                <Route path="chat" element={<Chat />} />
                <Route path="knowledge" element={<Knowledge />} />
                <Route path="search" element={<Search />} />
                <Route path="evaluation" element={<Evaluation />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="health" element={<Health />} />
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<Empty title="Page not found" action={<Link className="button button-primary" to="/">Back to overview</Link>} />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  </StrictMode>,
)
