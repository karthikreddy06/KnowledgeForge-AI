import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type Theme = 'light' | 'dark' | 'system'
interface Preferences {
  theme: Theme
  resolvedTheme: 'light' | 'dark'
  compact: boolean
  setTheme: (theme: Theme) => void
  setCompact: (compact: boolean) => void
}

const PreferencesContext = createContext<Preferences | null>(null)
const appearanceQuery = '(prefers-color-scheme: dark)'

function storedTheme(): Theme {
  const preference = localStorage.getItem('kf-theme')
  return preference === 'light' || preference === 'dark' ? preference : 'system'
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(storedTheme)
  const [compact, setCompact] = useState(() => localStorage.getItem('kf-sidebar') === 'compact')
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(appearanceQuery).matches)
  const resolvedTheme = theme === 'system' ? systemDark ? 'dark' : 'light' : theme

  useEffect(() => {
    const media = window.matchMedia(appearanceQuery)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    localStorage.setItem('kf-theme', theme)
    localStorage.setItem('kf-sidebar', compact ? 'compact' : 'expanded')
  }, [theme, resolvedTheme, compact])

  return (
    <PreferencesContext.Provider value={{ theme, resolvedTheme, compact, setTheme, setCompact }}>
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences() {
  const context = useContext(PreferencesContext)
  if (!context) throw new Error('Preferences provider is missing.')
  return context
}
