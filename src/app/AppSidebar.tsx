import { ArrowLeftRight, CreditCard, LayoutDashboard, PieChart, Target, Wallet } from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'

type Tab = 'overview' | 'transactions' | 'statistics' | 'accounts' | 'exchange' | 'budgets' | 'obligations' | 'debts' | 'assets' | 'recurring' | 'allocation' | 'goals' | 'growth' | 'settings'
type NavSection = { id: string; label: string; icon: typeof LayoutDashboard; defaultTab: Tab; routes: Tab[] }

export const nav: NavSection[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard, defaultTab: 'overview', routes: ['overview'] },
  { id: 'transactions', label: 'İşlemler', icon: ArrowLeftRight, defaultTab: 'transactions', routes: ['transactions'] },
  { id: 'wallet', label: 'Cüzdan & Varlıklar', icon: Wallet, defaultTab: 'accounts', routes: ['accounts', 'assets', 'exchange'] },
  { id: 'planning', label: 'Planlama', icon: Target, defaultTab: 'budgets', routes: ['budgets', 'allocation', 'goals', 'growth'] },
  { id: 'payments', label: 'Ödemeler', icon: CreditCard, defaultTab: 'obligations', routes: ['obligations', 'debts', 'recurring'] },
  { id: 'statistics', label: 'Analiz', icon: PieChart, defaultTab: 'statistics', routes: ['statistics'] }
]

export { type Tab }

export function AppSidebar({ tab, mobileMenuOpen, onNavigate }: {
  tab: Tab
  mobileMenuOpen: boolean
  onNavigate: (tab: Tab) => void
}) {
  return <>
    {mobileMenuOpen && <button className="sidebar-backdrop" aria-label="Menüyü kapat" onClick={() => onNavigate(tab)} />}
    <aside className={mobileMenuOpen ? 'sidebar mobile-open' : 'sidebar'}>
      <a className="brand" href="#" onClick={event => { event.preventDefault(); onNavigate('overview') }} aria-label="COMPOUND ana sayfa">
        <span className="brand-mark">C</span><span>COMPOUND</span>
      </a>
      <div className="side-label">MENÜ</div>
      <nav className="side-nav">
        {nav.map(item => {
          const Icon = item.icon
          return <button key={item.id} title={item.label} aria-label={item.label} className={item.routes.includes(tab) ? 'nav-item active' : 'nav-item'} onClick={() => onNavigate(item.defaultTab)}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span></button>
        })}
      </nav>
      <div className="sidebar-bottom">
        <button className={tab === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => onNavigate('settings')}><span>Ayarlar</span></button>
        <div className="profile-chip"><span className="avatar">L</span><span><b>Yerel profil</b><small>Bu cihazda saklanır</small></span></div>
      </div>
    </aside>
  </>
}
