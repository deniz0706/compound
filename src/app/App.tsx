import { useState } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, ChevronRight, CircleHelp, CreditCard, LayoutDashboard, Plus, Settings2, Wallet } from 'lucide-react'

type Tab = 'overview' | 'transactions' | 'accounts' | 'budgets'

const nav: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'transactions', label: 'İşlemler', icon: ArrowLeftRight },
  { id: 'accounts', label: 'Hesaplar', icon: Wallet },
  { id: 'budgets', label: 'Bütçe', icon: CreditCard }
]

function App() {
  const [tab, setTab] = useState<Tab>('overview')
  const today = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date()).toLocaleUpperCase('tr-TR')

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="COMPOUND ana sayfa">
          <span className="brand-mark">C</span>
          <span>COMPOUND</span>
        </a>
        <div className="side-label">MENÜ</div>
        <nav className="side-nav">
          {nav.map(item => {
            const Icon = item.icon
            return (
              <button key={item.id} className={tab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setTab(item.id)}>
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><Settings2 size={18} /> <span>Ayarlar</span></button>
          <div className="profile-chip"><span className="avatar">D</span><span><b>Yerel profil</b><small>Bu cihazda saklanır</small></span></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark">C</span> COMPOUND</div>
          <div className="breadcrumb">Finansal kontrol <ChevronRight size={14} /> <b>{nav.find(n => n.id === tab)?.label}</b></div>
          <div className="top-actions"><button className="icon-button" aria-label="Yardım"><CircleHelp size={18} /></button><button className="icon-button" aria-label="Bildirimler"><Bell size={18} /></button><span className="avatar">D</span></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{today}</p><h1>{tab === 'overview' ? 'Finansal genel bakış' : nav.find(n => n.id === tab)?.label}</h1><p className="subheading">Paranın kontrolü sende. Büyük resim her zaman net.</p></div>
            <button className="primary-button" onClick={() => setTab('transactions')}><Plus size={17} /> Yeni işlem</button>
          </div>

          {tab === 'overview' ? (
            <>
              <section className="balance-card">
                <div className="balance-top"><span>TOPLAM VARLIK</span><span className="period-pill">Tüm hesaplar <ChevronRight size={13} /></span></div>
                <div className="balance-value">₺0<span>,00</span></div>
                <div className="balance-foot"><span className="balance-dot" /> Henüz hesap eklenmedi</div>
                <div className="balance-decoration decoration-one" /><div className="balance-decoration decoration-two" />
              </section>

              <div className="section-heading"><div><h2>Özet</h2><p>Finansal durumunun kısa görünümü</p></div><button className="text-button">Bu ay <ChevronRight size={14} /></button></div>
              <div className="stat-grid">
                <article className="stat-card"><div className="stat-icon income"><ArrowDownLeft size={18} /></div><span>Gelir</span><strong>₺0,00</strong><small>Bu ay</small></article>
                <article className="stat-card"><div className="stat-icon expense"><ArrowUpRight size={18} /></div><span>Gider</span><strong>₺0,00</strong><small>Bu ay</small></article>
                <article className="stat-card"><div className="stat-icon transfer"><ArrowLeftRight size={18} /></div><span>Birikim</span><strong>₺0,00</strong><small>Toplam hedef katkısı</small></article>
              </div>

              <div className="lower-grid">
                <section className="panel-card activity-card"><div className="panel-title"><div><h2>Son işlemler</h2><p>Hesap hareketlerin burada görünecek</p></div><button className="subtle-button">Tümünü gör <ChevronRight size={14} /></button></div><div className="empty-state"><div className="empty-icon"><ArrowLeftRight size={21} /></div><b>Henüz bir hareket yok</b><span>İlk gelir veya giderini ekleyerek başlayabilirsin.</span></div></section>
                <section className="panel-card goal-card"><div className="panel-title"><div><h2>Sermaye hedefi</h2><p>Yatırım için oluşturduğun ana havuz</p></div><span className="goal-indicator">0%</span></div><div className="goal-visual"><div className="goal-ring"><div><b>₺0</b><small>birikmiş</small></div></div></div><div className="goal-caption"><span>Hedef belirlenmedi</span><ChevronRight size={15} /></div></section>
              </div>
            </>
          ) : (
            <section className="panel-card placeholder-panel"><div className="empty-state"><div className="empty-icon"><Wallet size={21} /></div><b>{nav.find(n => n.id === tab)?.label} alanı hazırlanıyor</b><span>Bu bölüm finans motoru ve yerel veritabanı eklendikçe çalışır hâle gelecek.</span></div></section>
          )}
          <footer>COMPOUND <span>·</span> Kişisel finans, daha büyük bir resim.</footer>
        </div>
      </section>
    </main>
  )
}

export default App