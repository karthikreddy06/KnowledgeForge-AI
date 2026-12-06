import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity, ArrowRight, BookOpen, ChartNoAxesCombined, FlaskConical, ChevronRight, LayoutGrid, Layers3,
  Menu, MessageSquareText, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings2, Sun,
} from 'lucide-react'
import { queries } from '../hooks/queries'
import { usePreferences } from '../state/preferences'
import { ErrorBoundary } from '../components/error-boundary'
import { Modal, Skeleton } from '../components/ui'

const navigation = [
  { path: '/', label: 'Overview', icon: LayoutGrid },
  { path: '/chat', label: 'AI Chat', icon: MessageSquareText },
  { path: '/knowledge', label: 'Knowledge Base', icon: BookOpen },
  { path: '/search', label: 'Search Playground', icon: Search },
  { path: '/evaluation', label: 'Evaluation Lab', icon: FlaskConical },
  { path: '/analytics', label: 'Analytics', icon: ChartNoAxesCombined },
  { path: '/health', label: 'System Health', icon: Activity },
  { path: '/settings', label: 'Settings', icon: Settings2 },
]

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main navigation" className="side-navigation">
      {[{ name: 'Workspace', links: navigation.slice(0, 6) }, { name: 'System', links: navigation.slice(6) }].map((group) => (
        <div className="nav-group" key={group.name}>
          <div className="nav-group-label">{group.name}</div>
          {group.links.map(({ path, label, icon: Icon }) => (
            <NavLink title={label} to={path} end key={path} onClick={onNavigate}>
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

export default function Shell() {
  const { compact, setCompact, resolvedTheme, setTheme } = usePreferences()
  const health = useQuery(queries.health)
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [jumpFilter, setJumpFilter] = useState('')
  const jumpInput = useRef<HTMLInputElement>(null)
  const active = navigation.find((item) => item.path === location.pathname)?.label ?? 'Page'
  const engineStatus = health.isError ? 'API unreachable' : health.data?.status === 'healthy' ? 'All systems operational'
    : health.data?.status === 'degraded' ? 'Some services unavailable' : 'Checking services'
  const jumpRoutes = navigation.filter((route) => route.label.toLowerCase().includes(jumpFilter.toLowerCase().trim()))

  useEffect(() => {
    function showCommand(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setJumpFilter('')
        setJumpOpen(true)
      }
    }
    window.addEventListener('keydown', showCommand)
    return () => window.removeEventListener('keydown', showCommand)
  }, [])

  useEffect(() => {
    document.title = `${active} · KnowledgeForge AI`
  }, [active])

  const goTo = (path: string) => {
    setJumpOpen(false)
    navigate(path)
  }

  return (
    <div className={`app-shell ${compact ? 'sidebar-compact' : ''}`}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <aside className="app-sidebar">
        <Link className="brand" to="/" aria-label="KnowledgeForge AI Overview">
          <span className="brand-mark"><Layers3 size={23} strokeWidth={2.25} /></span>
          <span className="brand-label"><strong>KnowledgeForge<span> AI</span></strong><small>Enterprise Knowledge Intelligence</small></span>
        </Link>
        <Navigation />
        <div className="sidebar-bottom">
          <Link className="engine-link" to="/health" title={engineStatus}>
            <span className={`engine-dot ${health.data?.status === 'healthy' && !health.isError ? 'online' : ''}`} />
            <span><strong>Local engine</strong><small>{engineStatus}</small></span>
          </Link>
          <button className="collapse-control" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} title={compact ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCompact(!compact)}>
            {compact ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span>Collapse sidebar</span>
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={22} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{active}</strong></div>
          <div className="topbar-actions">
            <button className="jump-trigger" aria-label="Go to page" onClick={() => { setJumpFilter(''); setJumpOpen(true) }}>
              <Search size={17} /><span>Go to page</span><kbd>Ctrl K</kbd>
            </button>
            <button className="icon-button theme-button" title={resolvedTheme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} aria-label={resolvedTheme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} onClick={() => setTheme(resolvedTheme === 'light' ? 'dark' : 'light')}>
              {resolvedTheme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<Skeleton lines={5} label="Loading page" />}><Outlet /></Suspense>
          </ErrorBoundary>
        </main>
      </div>
      {mobileOpen && <Modal title="KnowledgeForge AI" onClose={() => setMobileOpen(false)}><Navigation onNavigate={() => setMobileOpen(false)} /></Modal>}
      {jumpOpen && (
        <Modal title="Go to page" onClose={() => setJumpOpen(false)} className="jump-modal" initialFocus={jumpInput}>
          <form onSubmit={(event) => { event.preventDefault(); if (jumpRoutes.length) goTo(jumpRoutes[0].path) }}>
            <input ref={jumpInput} className="control" aria-label="Find a page" placeholder="Find a page…" value={jumpFilter} onChange={(event) => setJumpFilter(event.target.value)} />
          </form>
          <div className="jump-results">
            {jumpRoutes.map(({ path, icon: Icon, label }) => (
              <button className="jump-route" key={path} onClick={() => goTo(path)}><Icon size={17} />{label}<ArrowRight size={15} /></button>
            ))}
            {!jumpRoutes.length && <p>No pages match your search.</p>}
          </div>
        </Modal>
      )}
    </div>
  )
}
