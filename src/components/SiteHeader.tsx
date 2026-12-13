import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Menu, Moon, Sun, X } from 'lucide-react'
import { kashmirNavItems } from '../data/siteNavigation'

const disabledNavItemsOnMaintenance = ['/tour-packages', '/local-trips', '/car-rentals', '/hotels']

export default function SiteHeader({ homePath = '/', navItems = kashmirNavItems, maintenanceMode = false }: {
  homePath?: string
  navItems?: string[][]
  maintenanceMode?: boolean
}) {
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem('avelof:theme') === 'dark' }
    catch (error) { console.warn('Could not read the saved theme preference.', error); return false }
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLElement>(null)
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const location = useLocation()

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    try { localStorage.setItem('avelof:theme', darkMode ? 'dark' : 'light') }
    catch (error) { console.warn('Could not save the theme preference.', error) }
  }, [darkMode])

  useEffect(() => {
    const syncTheme = (event: StorageEvent) => {
      if (event.key === 'avelof:theme' || event.key === null) setDarkMode(event.newValue === 'dark')
    }
    window.addEventListener('storage', syncTheme)
    return () => window.removeEventListener('storage', syncTheme)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target) && !menuToggleRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenuOpen(false); menuToggleRef.current?.focus() }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissEscape)
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)
  const returnHome = (event: MouseEvent<HTMLAnchorElement>) => {
    closeMenu()
    if (location.pathname === homePath && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    }
  }

  return <header className="site-header">
    <div className="header-brand-group">
      <Link className="brand" to={homePath} aria-label="AVELOF home" onClick={returnHome}><img className="brand-logo" src="/app-icon-512.png?v=chinar-1" alt="" width={44} height={44} /><span>AVELOF<small>BEYOND EXPECTATIONS</small></span></Link>
      <button type="button" className="theme-toggle" role="switch" aria-label="Dark mode" aria-checked={darkMode} onClick={() => setDarkMode((current) => !current)}>{darkMode ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}<span className="theme-toggle-track" aria-hidden="true"><span className="theme-toggle-thumb" /></span></button>
    </div>
    <button ref={menuToggleRef} className="icon-button menu-toggle" aria-expanded={menuOpen} aria-controls="main-navigation" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => { const next = !menuOpen; setMenuOpen(next); if (next) window.dispatchEvent(new Event('avelof:pause-review-carousel')) }}>{menuOpen ? <X /> : <Menu />}</button>
    <nav ref={menuRef} id="main-navigation" className={menuOpen ? 'main-nav is-open' : 'main-nav'} aria-label="Main navigation">
      {navItems.map(([label, href]) => {
        const isDisabled = maintenanceMode && disabledNavItemsOnMaintenance.includes(href)
        return isDisabled
          ? <span key={href} className="nav-link-disabled" title="Temporarily disabled during maintenance">{label}</span>
          : <NavLink key={href} to={href} onClick={closeMenu}>{label}</NavLink>
      })}
    </nav>
  </header>
}
