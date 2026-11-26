import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import './platform.css'
import { formatSubscriptionDate } from './subscription'

type Company = { id: string; name: string; region: string; userLimit: number | null; userCount: number; subscriptionEndDate: string | null; subscriptionExpired: boolean }
type CompanyUser = { id: string; email: string; name: string; role: 'owner' | 'admin' | 'member'; companyCount: number; fixedEmail: boolean }
type CompanyDetail = { company: Company; users: CompanyUser[] }
const roleLabels = { owner: 'Firma sahibi', admin: 'Firma yöneticisi', member: 'Danışman' }
const endpoint = '/api/platform/companies'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'İşlem tamamlanamadı. Yeniden deneyin.')
  return data as T
}

function submit<T>(path: string, method: string, body: unknown) {
  return request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

const usage = ({ userCount, userLimit }: Company) => userLimit === null ? `${userCount} kullanıcı · Limitsiz` : `${userCount} / ${userLimit} kullanıcı`
const errorText = (error: unknown) => error instanceof Error ? error.message : 'İşlem tamamlanamadı. Yeniden deneyin.'
const termLabel = (company: Company) => company.subscriptionEndDate === null ? 'Süresiz üyelik' : `${company.subscriptionExpired ? 'Süresi doldu' : 'Bitiş'} · ${formatSubscriptionDate(company.subscriptionEndDate)}`
type SubscriptionMode = '' | 'unlimited' | 'dated'

function PlatformDialog({ title, onClose, busy, children }: { title: string; onClose: () => void; busy: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="platform-dialog" aria-label={title} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
    <header><h2>{title}</h2><button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Kapat</button></header>
    {children}
  </dialog>
}

function SubscriptionFields({ mode, onChange, endDate = '' }: { mode: SubscriptionMode; onChange: (mode: SubscriptionMode) => void; endDate?: string }) {
  return <>
    <label className="platform-field">Üyelik süresi<select required value={mode} onChange={(event) => onChange(event.target.value as SubscriptionMode)}>
      <option value="" disabled>Seçin</option><option value="dated">Bitiş tarihi belirle</option><option value="unlimited">Süresiz</option>
    </select></label>
    {mode === 'dated' && <label className="platform-field">Bitiş tarihi<input name="subscriptionEndDate" type="date" required defaultValue={endDate} max="9999-12-31" /><small>Erişim, bu günün sonuna kadar Türkiye saatiyle devam eder.</small></label>}
  </>
}

export default function PlatformAdmin() {
  const [companies, setCompanies] = useState<Company[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [subscriptionMode, setSubscriptionMode] = useState<SubscriptionMode>('')
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    request<{ companies: Company[] }>(endpoint, { signal: controller.signal })
      .then(({ companies }) => {
        if (controller.signal.aborted) return
        setCompanies(companies)
        setSelectedId((current) => companies.some((company) => company.id === current) ? current : companies[0]?.id ?? '')
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadError(errorText(error)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  function updateCompany(company: Company) {
    setCompanies((items) => [...items.filter((item) => item.id !== company.id), company].sort((a, b) => a.name.localeCompare(b.name, 'tr')))
  }

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setCreateError('')
    setCreating(true)
    try {
      const { company } = await submit<{ company: Company }>(endpoint, 'POST', {
        name: fields.get('name'), region: fields.get('region'), userLimit: Number(fields.get('userLimit')), subscriptionEndDate: fields.get('subscriptionEndDate'),
      })
      updateCompany(company)
      setQuery('')
      setSelectedId(company.id)
      setCreateOpen(false)
    } catch (error) {
      setCreateError(errorText(error))
    } finally {
      setCreating(false)
    }
  }

  const search = query.trim().toLocaleLowerCase('tr')
  const visibleCompanies = companies.filter((company) => `${company.name} ${company.region}`.toLocaleLowerCase('tr').includes(search))

  return <div className="platform-grid">
      <section className="team-panel platform-companies">
        <div className="platform-card-header"><h2>Firmalar</h2><button className="secondary-button" disabled={loading || Boolean(loadError)} onClick={() => { setSubscriptionMode(''); setCreateError(''); setCreateOpen(true) }}>Yeni firma</button></div>
        <label className="platform-field">Firma ara<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {loading && <p role="status">Firmalar yükleniyor…</p>}
        {loadError && <div role="alert"><p>{loadError}</p><button className="secondary-button" onClick={() => setReload((value) => value + 1)}>Tekrar dene</button></div>}
        {!loading && !loadError && <div className="platform-company-list">
          {visibleCompanies.length === 0 && <p>Gösterilecek firma yok.</p>}
          {visibleCompanies.map((company) => <button key={company.id} aria-pressed={company.id === selectedId} onClick={() => setSelectedId(company.id)}>
            <strong>{company.name}</strong>
            <span>{company.region} · {usage(company)}</span>
            <span className={company.subscriptionExpired ? 'platform-expired' : undefined}>{termLabel(company)}</span>
          </button>)}
        </div>}
      </section>
      {createOpen && <PlatformDialog title="Yeni firma" busy={creating} onClose={() => setCreateOpen(false)}>
        <form className="platform-form" onSubmit={(event) => void createCompany(event)}>
          <label className="platform-field">Firma adı<input name="name" required minLength={2} maxLength={80} /></label>
          <label className="platform-field">Şehir / bölge<input name="region" required minLength={2} maxLength={80} /></label>
          <label className="platform-field">Kullanıcı limiti<input name="userLimit" type="number" min={1} step={1} required /></label>
          <SubscriptionFields mode={subscriptionMode} onChange={setSubscriptionMode} />
          {createError && <p className="platform-error" role="alert">{createError}</p>}
          <button className="search-button" disabled={creating || loading || Boolean(loadError)}>{creating ? 'Oluşturuluyor…' : 'Firma oluştur'}</button>
        </form>
      </PlatformDialog>}
    {selectedId && <CompanySettings key={selectedId} id={selectedId} onCompanyChange={updateCompany} />}
  </div>
}

function CompanySettings({ id, onCompanyChange }: { id: string; onCompanyChange: (company: Company) => void }) {
  const [detail, setDetail] = useState<CompanyDetail | null>(null)
  const [limit, setLimit] = useState('')
  const [subscriptionMode, setSubscriptionMode] = useState<SubscriptionMode>('')
  const [loadingError, setLoadingError] = useState('')
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [section, setSection] = useState<'users' | 'settings'>('users')
  const [userAction, setUserAction] = useState<{ kind: 'create' } | { kind: 'edit' | 'remove'; user: CompanyUser } | null>(null)
  const [existingAccount, setExistingAccount] = useState(false)
  const [userError, setUserError] = useState('')
  const path = `${endpoint}/${encodeURIComponent(id)}`

  useEffect(() => {
    const controller = new AbortController()
    setLoadingError('')
    request<CompanyDetail>(path, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setDetail(data)
        setLimit(data.company.userLimit === null ? '' : String(data.company.userLimit))
        setSubscriptionMode(data.company.subscriptionEndDate === null ? 'unlimited' : 'dated')
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadingError(errorText(error)) })
    return () => controller.abort()
  }, [path, reload])

  async function saveLimit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const { company } = await submit<{ company: Company }>(path, 'PATCH', { userLimit: Number(limit) })
      onCompanyChange(company)
      setDetail((current) => current && { ...current, company })
      setLimit(String(company.userLimit))
      setMessage({ text: 'Kullanıcı limiti güncellendi.' })
    } catch (error) {
      setMessage({ text: errorText(error), error: true })
    } finally {
      setBusy(false)
    }
  }

  function openUserAction(action: NonNullable<typeof userAction>) {
    setUserError('')
    setExistingAccount(false)
    setUserAction(action)
  }

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userAction) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setMessage(null)
    setUserError('')
    try {
      if (userAction.kind === 'create') {
        const { company, user } = await submit<{ company: Company; user: CompanyUser }>(`${path}/users`, 'POST', { ...fields, existing: existingAccount })
        onCompanyChange(company)
        setDetail((current) => current && { company, users: [...current.users, user] })
        setMessage({ text: existingAccount ? `${user.name} firmaya eklendi.` : `${user.name} için hesap oluşturuldu.` })
      } else if (userAction.kind === 'edit') {
        const { user } = await submit<{ user: CompanyUser }>(`${path}/users/${encodeURIComponent(userAction.user.id)}`, 'PATCH', fields)
        setDetail((current) => current && { ...current, users: current.users.map((item) => item.id === user.id ? user : item) })
        setMessage({ text: `${user.name} güncellendi.` })
      } else {
        const { user } = userAction
        const { company } = await request<{ company: Company }>(`${path}/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' })
        onCompanyChange(company)
        setDetail((current) => current && { company, users: current.users.filter((item) => item.id !== user.id) })
        setMessage({ text: `${user.name} firmadan çıkarıldı.` })
      }
      setUserAction(null)
    } catch (error) {
      setUserError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function saveSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const endDate = new FormData(event.currentTarget).get('subscriptionEndDate')
    setBusy(true)
    setMessage(null)
    try {
      const { company } = await submit<{ company: Company }>(path, 'PATCH', { subscriptionEndDate: endDate })
      onCompanyChange(company)
      setDetail((current) => current && { ...current, company })
      setMessage({ text: 'Üyelik süresi güncellendi.' })
    } catch (error) {
      setMessage({ text: errorText(error), error: true })
    } finally {
      setBusy(false)
    }
  }

  if (!detail) return <section className="team-panel">
    {loadingError ? <div role="alert"><p>{loadingError}</p><button className="secondary-button" onClick={() => setReload((value) => value + 1)}>Tekrar dene</button></div> : <p role="status">Firma bilgileri yükleniyor…</p>}
  </section>

  const { company, users } = detail
  const full = company.userLimit !== null && company.userCount >= company.userLimit
  const editedUser = userAction?.kind === 'edit' ? userAction.user : null
  return <section className="team-panel platform-company-detail">
    <div className="platform-card-header"><div>
      <h2>{company.name}</h2>
      <p>{company.region} · {usage(company)} · <span className={company.subscriptionExpired ? 'platform-expired' : undefined}>{termLabel(company)}</span></p>
    </div></div>
    <div className="platform-switch" role="group" aria-label="Firma bölümü">
      <button aria-pressed={section === 'users'} onClick={() => setSection('users')}>Kullanıcılar</button>
      <button aria-pressed={section === 'settings'} onClick={() => setSection('settings')}>Firma ayarları</button>
    </div>
    {message && <p className={message.error ? 'platform-error' : 'platform-status'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {section === 'users' ? <section className="platform-user-section">
      <div className="platform-card-header"><h3>Firma kullanıcıları</h3><button className="search-button" disabled={full || busy} onClick={() => openUserAction({ kind: 'create' })}>Yeni kullanıcı</button></div>
      {full && <p>Kullanıcı limiti dolu. Firma ayarlarından limiti artırabilirsin.</p>}
      {users.length ? <ul className="platform-user-list" aria-label="Firma kullanıcıları">
        {users.map((user) => <li key={user.id}>
          <div className="platform-user-identity"><strong>{user.name}</strong><span>{user.email}</span><span>{roleLabels[user.role]}</span></div>
          <div className="platform-user-actions">
            <button type="button" className="secondary-button" aria-label={`${user.name} düzenle`} onClick={() => openUserAction({ kind: 'edit', user })}>Düzenle</button>
            <button type="button" className="secondary-button platform-danger" aria-label={`${user.name} sil`} onClick={() => openUserAction({ kind: 'remove', user })}>Sil</button>
          </div>
        </li>)}
      </ul> : <p>Bu firmaya henüz kullanıcı eklenmedi.</p>}
    </section> : <div className="platform-company-forms">
      <section>
        <h3>Kullanıcı limiti</h3>
        <form className="platform-limit-form" onSubmit={(event) => void saveLimit(event)}>
          <label className="platform-field">Yeni kullanıcı limiti<input type="number" min={Math.max(1, company.userCount)} step={1} required value={limit} onChange={(event) => setLimit(event.target.value)} /></label>
          <button className="secondary-button" disabled={busy || limit === String(company.userLimit)}>Limiti kaydet</button>
        </form>
      </section>
      <section>
        <h3>Firma üyeliği</h3>
        <p className={company.subscriptionExpired ? 'platform-expired' : undefined}>{termLabel(company)}</p>
        <form className="platform-form" onSubmit={(event) => void saveSubscription(event)}>
          <SubscriptionFields mode={subscriptionMode} onChange={setSubscriptionMode} endDate={company.subscriptionEndDate ?? ''} />
          <button className="secondary-button" disabled={busy}>Üyelik süresini kaydet</button>
        </form>
      </section>
    </div>}
    {userAction && <PlatformDialog title={userAction.kind === 'create' ? 'Yeni kullanıcı' : userAction.kind === 'edit' ? 'Kullanıcıyı düzenle' : 'Kullanıcıyı firmadan çıkar'} busy={busy} onClose={() => setUserAction(null)}>
      <form className="platform-form" onSubmit={(event) => void saveUser(event)}>
        {userAction.kind === 'remove' ? <>
          <p><strong>{userAction.user.name}</strong> ({userAction.user.email}) için <strong>{company.name}</strong> erişimini kaldırmak üzeresin.</p>
          <p>Bu işlem firmada bir kullanıcı yeri açar. Hesap gerektiğinde tekrar eklenebilir.</p>
        </> : <>
          {userAction.kind === 'create' && <label className="platform-toggle"><input type="checkbox" checked={existingAccount} onChange={(event) => setExistingAccount(event.target.checked)} /> Mevcut hesabı ekle</label>}
          {!existingAccount && <label className="platform-field">Ad soyad<input name="name" required minLength={2} maxLength={80} defaultValue={editedUser?.name} /></label>}
          <label className="platform-field">E-posta<input name="email" type="email" required maxLength={254} defaultValue={editedUser?.email} readOnly={editedUser?.fixedEmail} /></label>
          {editedUser?.fixedEmail ? <small>Bu hesabın e-postası sunucu ayarından yönetilir.</small> : editedUser && editedUser.companyCount > 1 && <small>Ad ve e-posta hesabın bağlı olduğu tüm firmalarda güncellenir.</small>}
          {userAction.kind === 'create' && !existingAccount && <label className="platform-field">Başlangıç parolası<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /><small>En az 12 karakter</small></label>}
          <label className="platform-field">Firma rolü<select name="role" defaultValue={editedUser?.role ?? (users.length ? 'member' : 'owner')}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </>}
        {userError && <p className="platform-error" role="alert">{userError}</p>}
        <button className={userAction.kind === 'remove' ? 'secondary-button platform-danger' : 'search-button'} disabled={busy}>{userAction.kind === 'remove' ? 'Firmadan çıkar' : userAction.kind === 'edit' ? 'Değişiklikleri kaydet' : existingAccount ? 'Hesabı firmaya ekle' : 'Kullanıcı oluştur'}</button>
      </form>
    </PlatformDialog>}
  </section>
}
