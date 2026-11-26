import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Symbol, { type IconName } from './Symbol'
import PlatformAdmin from './PlatformAdmin'
import { formatSubscriptionDate } from './subscription'

// lucide-react ikonlarının yerini SF Symbols geometrisini izleyen yerel set aldı.
// Adlar arayüz kodunda okunur kalsın diye ince sarmalayıcılar kullanılıyor.
const icon = (name: IconName) => function Icon({ size = 18, fill, className, ...rest }: { size?: number; fill?: string; className?: string } & Record<string, unknown>) {
  return <Symbol name={name} size={size} filled={Boolean(fill && fill !== 'none')} className={className} {...rest} />
}
const ArrowDownUp = icon('arrow.up.arrow.down')
const ArrowLeft = icon('chevron.left')
const ArrowRight = icon('arrow.right')
const Check = icon('checkmark')
const ChevronDown = icon('chevron.down')
const ChevronRight = icon('chevron.right')
const ClipboardPaste = icon('doc.on.doc')
const Clock3 = icon('clock')
const Command = icon('command')
const Filter = icon('line.3.horizontal.decrease')
const Grid2X2 = icon('square.grid.2x2')
const Heart = icon('heart')
const Home = icon('house')
const Layers2 = icon('square.stack.3d.up')
const MapPin = icon('mappin.and.ellipse')
const MessageCircle = icon('bubble.left.and.bubble.right')
const Search = icon('magnifyingglass')
const Settings2 = icon('gearshape')
const ShieldCheck = icon('shield.lefthalf.filled')
const SlidersHorizontal = icon('line.3.horizontal.decrease')
const Sparkles = icon('sparkles')
const Users = icon('person.2')
const X = icon('xmark')

import { formatPrice, type Listing, type ListingMedia, type Office } from './data'
import {
  matchesSavedSearch, matchesStatusScope, mapStatusScopeToParam, parseNumber, parseWhatsAppExport, possibleDuplicateMessageInfo,
  type ExportMessage, type SavedSearch, type StatusScope,
} from './parse'

type View = 'portfolio' | 'groups' | 'team' | 'settings' | 'platform'
type ShareEvent = Listing['history'][number] & { price?: number; previousPrice?: number; posterInitials?: string; kind?: 'status' | 'price'; status?: Listing['status']; listingSnapshot?: Partial<Listing> }
type WorkspaceAccess = { id: string; display_name: string; region: string; role: string; groups: string[]; subscriptionEndDate: string | null; subscriptionExpired: boolean }
type AuthState = { user: { id: string; email: string; name: string; platformAdmin: boolean }; workspaces: WorkspaceAccess[] }
const defaultOffice: Office = { id: 'istanbul', name: 'Bürküt GYO · İstanbul', initials: 'BÜ', area: 'İstanbul', listings: [], groups: [], groupCount: 0 }

function BrandMark() {
  return <img className="brand-mark brand-emblem" src="/favicon.svg" alt="" />
}

function ListingCover({ src }: { src: string }) {
  const [failed, setFailed] = useState(false)

  if (src && !failed) return <>
    <img className="card-cover-photo" src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    <div className="image-shade" />
  </>

  return <div className="card-cover-brand" aria-hidden="true">
    <BrandMark />
    <strong>Bürküt<span>GYO</span></strong>
  </div>
}

type BridgeScan = { status: 'running' | 'complete' | 'failed' | 'disabled'; groups: number; scanned: number; failed: number; limited: number; messages: number }
type BridgeAccess = 'none' | 'legacy' | 'key'
type BridgeState = { status: 'offline' | 'starting' | 'qr' | 'authenticated' | 'ready' | 'disconnected' | 'disconnecting'; qr: string | null; scan?: BridgeScan | null; canManage?: boolean; bridgeAccess?: BridgeAccess; revision?: number; lastReceivedAt?: number; lastSkippedReason?: string | null; skipReasons?: Record<string, number>; totals?: { created: number; matched: number; skipped: number; duplicates: number; attached: number }; account?: { name: string; tail: string } | null }

function scanLabel(scan: BridgeScan) {
  if (scan.status === 'failed') return 'WhatsApp grup geçmişi taranamadı.'
  if (scan.status === 'disabled') return 'Geçmiş taraması kapalı. Yeni grup mesajları izleniyor.'
  if (!scan.groups) return scan.status === 'running' ? 'WhatsApp grupları aranıyor…' : 'Taranabilecek WhatsApp grubu bulunamadı.'
  return `${scan.status === 'running' ? 'Tarama sürüyor' : 'Tarama tamamlandı'} · ${scan.scanned}/${scan.groups} grup okundu · ${scan.messages} mesaj incelendi`
}
const BRIDGE_LABELS: Record<BridgeState['status'], string> = {
  offline: 'Köprü servisi çalışmıyor. whatsapp-bridge başlatıldığında burada görünür.',
  starting: 'Köprü başlatılıyor, QR kodu hazırlanıyor...',
  qr: 'Telefonda WhatsApp > Bağlı Cihazlar > Cihaz Bağla yolunu izleyip bu kodu okutun.',
  authenticated: 'Doğrulandı, bağlantı tamamlanıyor...',
  ready: 'WhatsApp bağlı. Grup mesajları izleniyor ve ilanlar otomatik ekleniyor.',
  disconnected: 'Bağlantı koptu. Köprü kendiliğinden yeniden bağlanmayı deniyor.',
  disconnecting: 'Telefonla bağlantı kesiliyor, yeni QR hazırlanıyor...',
}

function WhatsAppConnectModal({ workspaceId, workspaceName, onClose }: { workspaceId: string; workspaceName: string; onClose: () => void }) {
  const [state, setState] = useState<BridgeState | null>(null)
  const [failed, setFailed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [actionError, setActionError] = useState('')
  const [scanPending, setScanPending] = useState(false)
  const [issuedKey, setIssuedKey] = useState('')
  const [keyPending, setKeyPending] = useState(false)
  const [keyConfirmation, setKeyConfirmation] = useState<'rotate' | 'revoke' | null>(null)
  const [keyNotice, setKeyNotice] = useState('')
  const changeBridgeKey = async (enable: boolean) => {
    setActionError('')
    setKeyNotice('')
    setKeyPending(true)
    try {
      const response = await fetch(`/api/whatsapp/key?workspaceId=${encodeURIComponent(workspaceId)}`, { method: enable ? 'POST' : 'DELETE' })
      const result = await response.json().catch(() => ({})) as { token?: string | null; bridgeAccess?: BridgeAccess; error?: string }
      if (!response.ok || !result.bridgeAccess) throw new Error(result.error ?? 'Firma bağlantı anahtarı değiştirilemedi.')
      setIssuedKey(result.token ?? '')
      setKeyConfirmation(null)
      setState((current) => current && { ...current, bridgeAccess: result.bridgeAccess, status: 'offline', qr: null, account: null, scan: null })
      if (!enable) setKeyNotice('Firma bağlantı anahtarı iptal edildi.')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Firma bağlantı anahtarı değiştirilemedi.')
    } finally {
      setKeyPending(false)
    }
  }
  const requestScan = async () => {
    setActionError('')
    setScanPending(true)
    try {
      const response = await fetch(`/api/whatsapp/rescan?workspaceId=${encodeURIComponent(workspaceId)}`, { method: 'POST' })
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? 'Tarama başlatılamadı.')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Tarama başlatılamadı.')
    } finally {
      setScanPending(false)
    }
  }
  const disconnect = async () => {
    setActionError('')
    const response = await fetch(`/api/whatsapp/disconnect?workspaceId=${encodeURIComponent(workspaceId)}`, { method: 'POST' })
    if (!response.ok) { setActionError(((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'Bağlantı kesilemedi.'); return }
    setConfirming(false)
    setState((current) => current && { ...current, status: 'disconnecting', qr: null, account: null })
  }
  useEffect(() => {
    let active = true
    const load = () => fetch(`/api/whatsapp/status?workspaceId=${encodeURIComponent(workspaceId)}`).then(async (response) => {
      if (!response.ok) throw new Error()
      const data = await response.json() as BridgeState
      if (active) { setState(data); setFailed(false) }
    }).catch(() => { if (active) setFailed(true) })
    void load()
    const timer = setInterval(() => { void load() }, 3000)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { active = false; clearInterval(timer); document.removeEventListener('keydown', onKey) }
  }, [onClose, workspaceId])
  const status = state?.status ?? 'offline'
  return <div className="intake-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="whatsapp-connect" role="dialog" aria-modal="true" aria-label="WhatsApp bağlantısı">
      <header><h2>WhatsApp bağlantısı · {workspaceName}</h2><button className="close-button" onClick={onClose} aria-label="Kapat"><X size={19} /></button></header>
      <div className={`whatsapp-connect-body status-${status}`}>
        {status === 'qr' && state?.qr ? <img src={state.qr} alt="WhatsApp eşleştirme QR kodu" width={300} height={300} /> : <div className="whatsapp-connect-icon"><MessageCircle size={34} /></div>}
        <p>{failed ? 'Durum sunucudan alınamadı.' : state?.bridgeAccess === 'none' && status === 'offline' ? 'Bu firmanın WhatsApp bağlantısı henüz kurulmadı.' : state ? BRIDGE_LABELS[status] : 'Durum kontrol ediliyor...'}</p>
        {status === 'ready' && state?.account && <p className="whatsapp-account">Bağlı hesap: <strong>{state.account.name || 'WhatsApp'}</strong>{state.account.tail && <> · •••• {state.account.tail}</>}</p>}
        {status === 'qr' && !state?.canManage && <p>QR kodunu ofis yöneticisi okutabilir.</p>}
        {status === 'ready' && state?.scan && <div role="status">
          <p>{scanLabel(state.scan)}</p>
          {state.scan.failed > 0 && <p>{state.scan.failed} grubun geçmişi okunamadı.</p>}
          {state.scan.limited > 0 && <p>{state.scan.limited} grupta yalnızca WhatsApp Web’de yüklü mesajlar okundu.</p>}
        </div>}
        {state?.totals && <p>{state.totals.created} yeni ilan · {state.totals.matched} eşleşme · {state.totals.skipped} atlandı · {state.totals.duplicates} tekrar · {state.totals.attached} medya</p>}
        {Boolean(state?.lastReceivedAt) && <p>Son mesaj · {new Date(state!.lastReceivedAt!).toLocaleString('tr-TR')}</p>}
        {state?.skipReasons && Object.entries(state.skipReasons).map(([reason, count]) => <p key={reason}>{count} · {reason}</p>)}
        {status === 'ready' && state?.canManage && <button className="whatsapp-disconnect" disabled={scanPending || state.scan?.status === 'running'} onClick={() => void requestScan()}>Grup geçmişini yeniden tara</button>}
        {state?.canManage && ['ready', 'authenticated'].includes(status) && (confirming
          ? <div className="whatsapp-confirm"><span>Telefonla bağlantı kesilsin mi? Daha önce alınan ilanlar silinmez; yeni QR ile başka bir telefon bağlanabilir.</span><div><button className="danger" onClick={() => void disconnect()}>Evet, bağlantıyı kes</button><button onClick={() => setConfirming(false)}>Vazgeç</button></div></div>
          : <button className="whatsapp-disconnect" onClick={() => setConfirming(true)}>Bağlantıyı kes ve başka telefon bağla</button>)}
        {state?.canManage && state.bridgeAccess && <div className="whatsapp-key-panel">
          {issuedKey && <div className="whatsapp-key-issued">
            <label>Firma bağlantı anahtarı<input type="text" readOnly value={issuedKey} spellCheck={false} onFocus={(event) => event.target.select()} /></label>
            <p>Anahtar sadece bu ekranda gösterilir. Windows köprüsünde <strong>4</strong> seçip anahtarı yapıştırın.</p>
            <button className="secondary-button" onClick={() => void navigator.clipboard.writeText(issuedKey).then(() => setKeyNotice('Firma anahtarı kopyalandı.')).catch(() => setKeyNotice('Anahtarı seçip elle kopyalayabilirsiniz.'))}>Anahtarı kopyala</button>
          </div>}
          {keyConfirmation ? <div className="whatsapp-confirm">
            <p>{keyConfirmation === 'rotate' ? 'Yeni anahtar oluşturulunca bu firmanın eski köprü anahtarı geçersiz olacak.' : 'Bu firmanın köprüsü yeni anahtar oluşturulana kadar bağlanamayacak.'}</p>
            <div><button className="danger" disabled={keyPending} onClick={() => void changeBridgeKey(keyConfirmation === 'rotate')}>{keyConfirmation === 'rotate' ? 'Yeni anahtar oluştur' : 'Anahtarı iptal et'}</button><button disabled={keyPending} onClick={() => setKeyConfirmation(null)}>Vazgeç</button></div>
          </div> : <div className="whatsapp-key-actions">
            <button className="secondary-button" disabled={keyPending} onClick={() => state.bridgeAccess === 'none' ? void changeBridgeKey(true) : setKeyConfirmation('rotate')}>{state.bridgeAccess === 'none' ? 'Firma anahtarı oluştur' : 'Firma anahtarını yenile'}</button>
            {state.bridgeAccess !== 'none' && <button className="secondary-button" disabled={keyPending} onClick={() => setKeyConfirmation('revoke')}>Anahtarı iptal et</button>}
          </div>}
          {keyNotice && <p role="status">{keyNotice}</p>}
        </div>}
        {actionError && <p className="whatsapp-error" role="alert">{actionError}</p>}
      </div>
    </section>
  </div>
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

async function apiPost(path: string, body: unknown) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(result.error ?? 'Kayıt sunucuya yazılamadı.')
  }
  return await response.json() as Record<string, unknown>
}

async function apiUploadMedia(workspaceId: string, listingId: string, file: File): Promise<ListingMedia> {
  const response = await fetch(`/api/workspaces/${workspaceId}/media?listingId=${encodeURIComponent(listingId)}`, {
    method: 'POST', headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) }, body: file,
  })
  const result = await response.json().catch(() => ({})) as { media?: ListingMedia; error?: string }
  if (!response.ok || !result.media) throw new Error(result.error ?? 'Medya yüklenemedi.')
  return result.media
}

function App() {
  const [session, setSession] = useState<AuthState | null>(null)
  const [sessionNotice, setSessionNotice] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [officeId, setOfficeIdState] = useState(() => readStored('burkut-demo-workspace', defaultOffice.id))
  const setOfficeId = (id: string) => {
    setOfficeIdState(id)
    try { localStorage.setItem('burkut-demo-workspace', JSON.stringify(id)) } catch { /* Seçim kalıcı olmasa da uygulama çalışır. */ }
  }
  const [requestedView, setView] = useState<View>('portfolio')
  const view = requestedView === 'platform' && !session?.user.platformAdmin ? 'settings' : requestedView
  const workspaceAccess = session?.workspaces.find((item) => item.id === officeId)
  const hadWorkspace = Boolean(workspaceAccess)
  const workspaceExpired = workspaceAccess?.subscriptionExpired === true
  const hasWorkspace = Boolean(workspaceAccess) && !workspaceExpired
  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  // Seçili ilan kimlikle tutulur; ayrıntı her zaman güncel liste üzerinden
  // türetilir. Böylece düzenleme/silme/durum sonrası modal bayat veri göstermez.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Kaydedilen ilanlar ve aramalar sunucuda durur: ilan seçimi kullanıcıya
  // özel (cihazdan bağımsız), aramalar ofisteki herkesin gördüğü listedir.
  const [savedIds, setSavedIds] = useState<string[]>([])
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([])
  const [savedSearchesOpen, setSavedSearchesOpen] = useState(false)
  const [searchName, setSearchName] = useState('')
  const [searchNameOpen, setSearchNameOpen] = useState(false)
  const [savedOnly, setSavedOnly] = useState(false)
  const [type, setType] = useState('Tümü')
  const [propertyType, setPropertyType] = useState('Tümü')
  const [district, setDistrict] = useState('Tümü')
  const [neighborhood, setNeighborhood] = useState('Tümü')
  const [room, setRoom] = useState('Tümü')
  const [floor, setFloor] = useState('Tümü')
  const [deed, setDeed] = useState('Tümü')
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [areaMin, setAreaMin] = useState('')
  const [areaMax, setAreaMax] = useState('')
  const [loanOnly, setLoanOnly] = useState(false)
  // Varsayılan olarak yalnızca canlı portföy görünür; satılan ve arşivdeki
  // ilanlar bilinçli bir filtre seçimiyle açılır.
  const [statusFilter, setStatusFilter] = useState<StatusScope>('live')
  const [selectedGroup, setSelectedGroup] = useState('')
  const [sort, setSort] = useState('En yeni')
  const [officeOpen, setOfficeOpen] = useState(false)
  const officeMenuRef = useRef<HTMLDivElement>(null)
  // Ofis menüsü dış tıklamada ve Escape'te kapanır; açık kalıp içeriği kapatmasın.
  useEffect(() => {
    if (!officeOpen) return
    const onPointerDown = (event: PointerEvent) => { if (!officeMenuRef.current?.contains(event.target as Node)) setOfficeOpen(false) }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOfficeOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown) }
  }, [officeOpen])
  const [notice, setNotice] = useState('')
  const [simulatedEvents, setSimulatedEvents] = useState<Record<string, ShareEvent[]>>({})
  // İlk sunucu yanıtı gelene kadar portföy boş kalır.
  const [manualListings, setManualListings] = useState<Record<string, Listing[]>>({})
  // Izgaranın verisi sunucudan sayfalanmış gelir. `manualListings` ise tüm
  // portföyü tutar; açılır listeler, eşleştirme ve kaydedilenler onu kullanır.
  const [pageState, setPageState] = useState<{ key: string; items: Listing[]; total: number; nextCursor: number | null }>({ key: '', items: [], total: 0, nextCursor: null })
  const [pageLoading, setPageLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const reloadWorkspace = () => setReloadKey((value) => value + 1)
  const [intakeOpen, setIntakeOpen] = useState(false)
  const [batchImportOpen, setBatchImportOpen] = useState(false)
  const [whatsappOpen, setWhatsappOpen] = useState(false)
  const [bridgeHealth, setBridgeHealth] = useState<{ officeId: string; status: BridgeState['status'] } | null>(null)
  const bridgeOnline = bridgeHealth?.officeId === officeId && bridgeHealth.status === 'ready'
  useEffect(() => {
    if (!session?.user.id) return
    const controller = new AbortController()
    let revision: number | undefined
    let busy = false
    const poll = async () => {
      if (busy) return
      busy = true
      try {
        const sessionResponse = await fetch('/api/session', { signal: controller.signal })
        if (!sessionResponse.ok) return
        const next = await sessionResponse.json() as AuthState | { user: null }
        if (controller.signal.aborted) return
        if (!('workspaces' in next)) {
          endSession('Oturumunuz sona erdi. Devam etmek için yeniden giriş yapın.')
          return
        }
        setSession((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next)
        const currentOffice = next.workspaces.find((office) => office.id === officeId)
        if (!currentOffice) {
          const available = next.workspaces.find((office) => !office.subscriptionExpired) ?? next.workspaces[0]
          if (available) changeOffice(available.id)
          if (hadWorkspace && !available && !next.user.platformAdmin) setView('settings')
          return
        }
        if (currentOffice.subscriptionExpired) return
        const response = await fetch(`/api/whatsapp/status?workspaceId=${encodeURIComponent(officeId)}`, { signal: controller.signal })
        if (!response.ok) return
        const status = await response.json() as BridgeState
        if (controller.signal.aborted) return
        setBridgeHealth({ officeId, status: status.status })
        if (revision !== status.revision && (revision !== undefined || status.revision)) setReloadKey((value) => value + 1)
        revision = status.revision
      } catch {
        if (!controller.signal.aborted) setBridgeHealth(null)
      } finally { busy = false }
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, 5000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [officeId, session?.user.id, hadWorkspace])
  const [batchQueues, setBatchQueues] = useState<Record<string, ExportMessage[]>>(() => readStored('burkut-demo-import-queues', {}))
  const [intakePrefill, setIntakePrefill] = useState<(ExportMessage & { group: string }) | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  useEffect(() => {
    if (!workspaceExpired) return
    setSelectedId(null)
    setWhatsappOpen(false)
    setBatchImportOpen(false)
    setIntakeOpen(false)
    setIntakePrefill(null)
    setFilterOpen(false)
    setOfficeOpen(false)
    setNotice('')
  }, [workspaceExpired])
  const [serverGroups, setServerGroups] = useState<Record<string, string[]>>({})
  const currentGroups = Array.from(new Set([...(serverGroups[officeId] ?? []), ...(workspaceAccess?.groups ?? [])]))
  const office: Office = workspaceAccess
    ? {
        id: workspaceAccess.id,
        name: workspaceAccess.display_name,
        initials: workspaceAccess.display_name.slice(0, 2).toLocaleUpperCase('tr-TR'),
        area: workspaceAccess.region,
        listings: [],
        groups: currentGroups,
        groupCount: currentGroups.length,
      }
    : defaultOffice
  const batchMessages = batchQueues[officeId] ?? []
  const setBatchMessages = (messages: ExportMessage[]) => setBatchQueues((queues) => ({ ...queues, [officeId]: messages }))
  const inviteToken = new URLSearchParams(window.location.search).get('invite')
  const listings = [...(manualListings[officeId] ?? [])].map((listing) => {
    const events = simulatedEvents[`${officeId}:${listing.id}`] ?? []
    if (!events.length) return listing
    // Zaman çizelgesi olayları en yeniden eskiye sıralıdır. Fiyatı yalnızca
    // fiyat olayları taşır; durum olayı ilanın fiyatını değiştirmemeli.
    const latestPriceEvent = events.find((event) => typeof event.price === 'number')
    const latest = events[0]
    return {
      ...listing,
      ...(latest.listingSnapshot ?? {}),
      price: listing.price,
      posts: listing.posts + events.length,
      groups: Array.from(new Set([...listing.groups, ...events.map((event) => event.group)])),
      history: [...events, ...listing.history],
      updated: 'Az önce',
      poster: latestPriceEvent?.person ?? listing.poster,
      posterInitials: latestPriceEvent?.posterInitials ?? listing.posterInitials,
    }
  })
  // Ayrıntı modalı kimlikle açılır ve her render'da güncel listeden okunur.
  // Sayfada olmayan bir ilan (ör. toplu kuyruktan açılan) tam listede aranır.
  const selectedListing = selectedId
    ? listings.find((item) => item.id === selectedId) ?? pageState.items.find((item) => item.id === selectedId) ?? null
    : null
  const districts = Array.from(new Set(listings.map((item) => item.district)))
  const neighborhoods = Array.from(new Set(listings.filter((item) => district === 'Tümü' || item.district === district).map((item) => item.neighborhood)))
  const floors = Array.from(new Set(listings.map((item) => item.floor ?? 'Belirtilmemiş')))
  const deeds = Array.from(new Set(listings.map((item) => item.deed ?? 'Belirtilmemiş')))

  useEffect(() => {
    try { localStorage.setItem('burkut-demo-import-queues', JSON.stringify(batchQueues)) } catch { setNotice('İçe aktarma kuyruğu bu tarayıcıda saklanamadı; bazı kayıtlar yenilemede kaybolabilir.') }
  }, [batchQueues])
  useEffect(() => {
    let active = true
    fetch('/api/session')
      .then(async (response) => {
        if (!response.ok) throw new Error('Oturum kontrol edilemedi.')
        return await response.json() as AuthState & { user: AuthState['user'] | null }
      })
      .then((data) => { if (active && data.user) applySession(data as AuthState) })
      .catch(() => { if (active) setSession(null) })
      .finally(() => { if (active) setAuthLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!hasWorkspace) return
    let active = true
    fetch(`/api/workspaces/${officeId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('Çalışma alanı verisi yüklenemedi.')
        return await response.json() as { listings: Listing[]; events: Record<string, ShareEvent[]>; groups?: string[] }
      })
      .then((data) => {
        if (!active) return
        setManualListings((current) => ({ ...current, [officeId]: data.listings }))
        if (data.groups) setServerGroups((current) => ({ ...current, [officeId]: data.groups! }))
        setSimulatedEvents((current) => ({ ...current, ...data.events }))
      })
      .catch(() => { if (active) setNotice('Veri sunucusuna ulaşılamadı. Yerel API çalışıyor mu?') })
    return () => { active = false }
  }, [officeId, session?.user.id, reloadKey, hasWorkspace])

  // Kaydedilen ilanlar (kullanıcıya özel) ve kayıtlı aramalar (ofise açık)
  // sunucudan gelir; ofis değişince yeniden istenir.
  useEffect(() => {
    if (!hasWorkspace) return
    let active = true
    Promise.all([
      fetch(`/api/workspaces/${officeId}/saved`).then(async (response) => {
        if (!response.ok) throw new Error('Kaydedilenler yüklenemedi.')
        return await response.json() as { savedIds: string[] }
      }),
      fetch(`/api/workspaces/${officeId}/searches`).then(async (response) => {
        if (!response.ok) throw new Error('Kayıtlı aramalar yüklenemedi.')
        return await response.json() as { searches: Array<Omit<SavedSearch, 'workspaceId'> & { authorName?: string }> }
      }),
    ])
      .then(([saved, searches]) => {
        if (!active) return
        setSavedIds(saved.savedIds)
        setSavedSearches(searches.searches.map((item) => ({ ...item, workspaceId: officeId })))
      })
      .catch(() => { if (active) setNotice('Kaydedilenler sunucudan alınamadı.') })
    return () => { active = false }
  }, [officeId, session?.user.id, reloadKey, hasWorkspace])

  // Sunucu tarafı arama: filtreler değiştiğinde yalnızca ilk sayfa istenir.
  // Yazarken istek fırtınasını önlemek için 250 ms bekleniyor ve önceki istek
  // iptal ediliyor.
  const pageKey = JSON.stringify([officeId, submittedQuery, type, propertyType, district, neighborhood, room, floor, deed, priceMin, priceMax, areaMin, areaMax, loanOnly, selectedGroup, sort, statusFilter, reloadKey])
  useEffect(() => {
    if (!hasWorkspace || savedOnly) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ limit: '48' })
      if (submittedQuery.trim()) params.set('q', submittedQuery.trim())
      if (type !== 'Tümü') params.set('type', type)
      if (propertyType !== 'Tümü') params.set('property', propertyType)
      if (district !== 'Tümü') params.set('district', district)
      if (neighborhood !== 'Tümü') params.set('neighborhood', neighborhood)
      if (room !== 'Tümü') params.set('rooms', room)
      if (floor !== 'Tümü') params.set('floor', floor)
      if (deed !== 'Tümü') params.set('deed', deed)
      if (selectedGroup) params.set('group', selectedGroup)
      const priceMinValue = parseNumber(priceMin)
      const priceMaxValue = parseNumber(priceMax)
      const areaMinValue = parseNumber(areaMin)
      const areaMaxValue = parseNumber(areaMax)
      if (priceMinValue !== null) params.set('minPrice', String(priceMinValue))
      if (priceMaxValue !== null) params.set('maxPrice', String(priceMaxValue))
      if (areaMinValue !== null) params.set('minArea', String(areaMinValue))
      if (areaMaxValue !== null) params.set('maxArea', String(areaMaxValue))
      if (loanOnly) params.set('loanOnly', '1')
      const statusParam = mapStatusScopeToParam(statusFilter)
      if (statusParam) params.set('status', statusParam)
      if (sort === 'Fiyat: artan') params.set('sort', 'price-asc')
      if (sort === 'Fiyat: azalan') params.set('sort', 'price-desc')

      setPageLoading(true)
      fetch(`/api/workspaces/${officeId}?${params.toString()}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Arama yapılamadı.')
          return await response.json() as { listings: Listing[]; total: number; nextCursor: number | null }
        })
        .then((data) => {
          setPageState({ key: pageKey, items: data.listings, total: data.total, nextCursor: data.nextCursor })
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          setNotice(error instanceof Error ? error.message : 'Arama yapılamadı.')
        })
        .finally(() => setPageLoading(false))
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [pageKey, session?.user.id, hasWorkspace, savedOnly, officeId, submittedQuery, type, propertyType, district, neighborhood, room, floor, deed, priceMin, priceMax, areaMin, areaMax, loanOnly, selectedGroup, sort, statusFilter])

  const loadMore = async () => {
    if (pageState.nextCursor === null || loadingMore) return
    setLoadingMore(true)
    try {
      const next = new URLSearchParams({
        limit: '48', cursor: String(pageState.nextCursor), ...(submittedQuery.trim() ? { q: submittedQuery.trim() } : {}),
      })
      if (type !== 'Tümü') next.set('type', type)
      if (district !== 'Tümü') next.set('district', district)
      if (neighborhood !== 'Tümü') next.set('neighborhood', neighborhood)
      if (room !== 'Tümü') next.set('rooms', room)
      if (propertyType !== 'Tümü') next.set('property', propertyType)
      if (floor !== 'Tümü') next.set('floor', floor)
      if (deed !== 'Tümü') next.set('deed', deed)
      if (selectedGroup) next.set('group', selectedGroup)
      for (const [field, raw] of [['minPrice', priceMin], ['maxPrice', priceMax], ['minArea', areaMin], ['maxArea', areaMax]]) {
        const value = parseNumber(raw)
        if (value !== null) next.set(field, String(value))
      }
      if (loanOnly) next.set('loanOnly', '1')
      const statusParam = mapStatusScopeToParam(statusFilter)
      if (statusParam) next.set('status', statusParam)
      if (sort === 'Fiyat: artan') next.set('sort', 'price-asc')
      if (sort === 'Fiyat: azalan') next.set('sort', 'price-desc')
      const response = await fetch(`/api/workspaces/${officeId}?${next.toString()}`)
      if (!response.ok) throw new Error('Sonraki sayfa yüklenemedi.')
      const data = await response.json() as { listings: Listing[]; total: number; nextCursor: number | null }
      setPageState((current) => current.key === pageKey && current.nextCursor === pageState.nextCursor
        ? { key: current.key, items: [...current.items, ...data.listings], total: data.total, nextCursor: data.nextCursor }
        : current)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sonraki sayfa yüklenemedi.')
    } finally {
      setLoadingMore(false)
    }
  }

  const visibleListings = useMemo(() => {
    // "Kaydedilenler" sunucudaki kullanıcı seçimine dayanır; sayfadaki kartlar
    // sınırlı olduğu için tam liste yardımcı portföy üzerinden filtrelenir.
    if (savedOnly) {
      return listings
        .filter((item) => savedIds.includes(item.id) && matchesStatusScope(item.status ?? 'active', statusFilter))
        .sort((a, b) => sort === 'Fiyat: artan' ? a.price - b.price : sort === 'Fiyat: azalan' ? b.price - a.price : 0)
    }
    return pageState.items
  }, [savedOnly, listings, savedIds, statusFilter, sort, pageState.items])

  const submitSearch = () => {
    setSubmittedQuery(query)
    setView('portfolio')
  }
  const toggleSaved = (id: string) => {
    const adding = !savedIds.includes(id)
    setSavedIds((items) => adding ? [...items, id] : items.filter((item) => item !== id))
    const request = adding
      ? fetch(`/api/workspaces/${officeId}/saved`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listingId: id }) })
      : fetch(`/api/workspaces/${officeId}/saved?listingId=${encodeURIComponent(id)}`, { method: 'DELETE' })
    void request.then(async (response) => {
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string }
        throw new Error(result.error ?? 'Kaydedilenler güncellenemedi.')
      }
    }).catch((error: unknown) => {
      // İyimser güncelleme geri alınır; seçim hiçbir zaman sessizce kaybolmaz.
      setSavedIds((items) => adding ? items.filter((item) => item !== id) : [...items, id])
      setNotice(error instanceof Error ? error.message : 'Kaydedilenler güncellenemedi.')
    })
  }
  const clearFilters = () => { setType('Tümü'); setPropertyType('Tümü'); setDistrict('Tümü'); setNeighborhood('Tümü'); setRoom('Tümü'); setFloor('Tümü'); setDeed('Tümü'); setPriceMin(''); setPriceMax(''); setAreaMin(''); setAreaMax(''); setLoanOnly(false); setSelectedGroup(''); setSavedOnly(false); setQuery(''); setSubmittedQuery(''); setStatusFilter('live') }
  const workspaceSearches = savedSearches.filter((item) => item.workspaceId === officeId)
  const saveCurrentSearch = (event: FormEvent) => {
    event.preventDefault()
    const name = searchName.trim()
    if (!name) return
    const criteria = { name, query: submittedQuery, type, propertyType, district, neighborhood, room, floor, deed, priceMin, priceMax, areaMin, areaMax, loanOnly, selectedGroup }
    void apiPost(`/api/workspaces/${officeId}/searches`, { search: criteria })
      .then((result) => {
        const saved = result.search as Omit<SavedSearch, 'workspaceId'> & { authorName?: string }
        setSavedSearches((items) => [{ ...saved, workspaceId: officeId }, ...items])
        setSearchName(''); setSearchNameOpen(false); setNotice('Arama bu çalışma alanına kaydedildi'); window.setTimeout(() => setNotice(''), 3000)
      })
      .catch((error: unknown) => setNotice(error instanceof Error ? error.message : 'Arama kaydedilemedi.'))
  }
  const deleteSavedSearch = (id: string) => {
    setSavedSearches((items) => items.filter((item) => item.id !== id))
    void fetch(`/api/workspaces/${officeId}/searches/${encodeURIComponent(id)}`, { method: 'DELETE' })
      .then(async (response) => {
        if (!response.ok) {
          const result = await response.json().catch(() => ({})) as { error?: string }
          throw new Error(result.error ?? 'Arama silinemedi.')
        }
      })
      .catch((error: unknown) => { setNotice(error instanceof Error ? error.message : 'Arama silinemedi.'); reloadWorkspace() })
  }
  const applySavedSearch = (preset: SavedSearch) => {
    setQuery(preset.query); setSubmittedQuery(preset.query); setType(preset.type); setPropertyType(preset.propertyType); setDistrict(preset.district); setNeighborhood(preset.neighborhood); setRoom(preset.room); setFloor(preset.floor); setDeed(preset.deed); setPriceMin(preset.priceMin); setPriceMax(preset.priceMax); setAreaMin(preset.areaMin); setAreaMax(preset.areaMax); setLoanOnly(preset.loanOnly); setSelectedGroup(preset.selectedGroup); setSavedOnly(false); setView('portfolio'); setSavedSearchesOpen(false)
  }
  const saveImportedListing = async (draft: ListingDraft, mediaFiles: File[], separateFromMatch: boolean): Promise<string | false> => {
    const normalize = (value: string) => value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gu, '')
    const suggestedMatch = intakePrefill?.suggestedListingId ? listings.find((item) => item.id === intakePrefill.suggestedListingId) : undefined
    const match = separateFromMatch ? undefined : suggestedMatch ?? listings.find((item) => item.type === draft.type && normalize(item.property) === normalize(draft.property) && normalize(item.district) === normalize(draft.district) && normalize(item.neighborhood) === normalize(draft.neighborhood) && normalize(item.rooms) === normalize(draft.rooms) && Math.abs(item.area - draft.area) / Math.max(item.area, draft.area) <= 0.15)
    let savedListingId = ''
    const event: ShareEvent = { date: 'Az önce', label: match ? (match.price === draft.price ? 'Tekrar paylaşım · mevcut ilana eşleşti' : 'Yeni fiyat · mevcut ilana eşleşti') : 'İlan uygulamaya aktarıldı', value: formatPrice(draft.price, draft.type), group: draft.group, person: draft.poster, price: draft.price, posterInitials: draft.poster.slice(0, 2).toLocaleUpperCase('tr-TR') }
    if (match) {
      savedListingId = match.id
      const key = `${officeId}:${match.id}`
      const updatedListing: Listing = { ...match, title: draft.title || match.title, price: draft.price, floor: draft.floor || match.floor, netArea: draft.netArea ?? match.netArea, deed: draft.deed || match.deed, loan: draft.loan || match.loan, assessed: draft.assessed || match.assessed, features: Array.from(new Set([...match.features, ...draft.features])), poster: draft.poster, posterInitials: event.posterInitials ?? match.posterInitials, groups: Array.from(new Set([...match.groups, draft.group])), description: draft.description || (draft.keepSourceMessage ? draft.message : match.description) }
      event.listingSnapshot = { title: updatedListing.title, price: updatedListing.price, floor: updatedListing.floor, netArea: updatedListing.netArea, deed: updatedListing.deed, loan: updatedListing.loan, assessed: updatedListing.assessed, features: updatedListing.features, poster: updatedListing.poster, posterInitials: updatedListing.posterInitials, groups: updatedListing.groups, description: updatedListing.description, media: match.media ?? [] }
      let uploaded: ListingMedia[] = []
      const uploadErrors: string[] = []
      try { await apiPost(`/api/workspaces/${officeId}/shares`, { listing: updatedListing, event }) }
      catch (error) { setNotice(error instanceof Error ? error.message : 'Paylaşım kaydedilemedi.'); return false }
      for (const file of mediaFiles) {
        try { uploaded.push(await apiUploadMedia(officeId, match.id, file)) }
        catch (error) { uploadErrors.push(error instanceof Error ? error.message : 'Bir medya dosyası yüklenemedi.') }
      }
      updatedListing.media = [...(match.media ?? []), ...uploaded]
      event.listingSnapshot = { title: updatedListing.title, price: updatedListing.price, floor: updatedListing.floor, netArea: updatedListing.netArea, deed: updatedListing.deed, loan: updatedListing.loan, assessed: updatedListing.assessed, features: updatedListing.features, poster: updatedListing.poster, posterInitials: updatedListing.posterInitials, groups: updatedListing.groups, description: updatedListing.description, media: updatedListing.media }
      setSimulatedEvents((current) => ({ ...current, [key]: [event, ...(current[key] ?? [])] }))
      const alert = workspaceSearches.find((preset) => matchesSavedSearch(preset, updatedListing))
      const baseNotice = alert ? `İlan güncellendi · “${alert.name}” aramasıyla eşleşti` : match.price === draft.price ? 'Aynı daire bulundu · yeni kayıt açılmadı' : 'Aynı daire bulundu · fiyat geçmişine eklendi'
      setNotice(uploadErrors.length ? `${baseNotice} · ${uploadErrors.length} medya yüklenemedi` : uploaded.length ? `${baseNotice} · ${uploaded.length} medya eklendi` : baseNotice)
    } else {
      const id = `BK-${Date.now().toString().slice(-7)}`
      const personInitials = draft.poster.slice(0, 2).toLocaleUpperCase('tr-TR')
      const listing: Listing = { id, title: draft.title || `${draft.neighborhood} ${draft.rooms} ${draft.property.toLocaleLowerCase('tr-TR')}`, type: draft.type, property: draft.property, city: office.area, district: draft.district, neighborhood: draft.neighborhood, price: draft.price, rooms: draft.rooms, area: draft.area, netArea: draft.netArea, floor: draft.floor || undefined, features: draft.features, deed: draft.deed || undefined, loan: draft.loan || undefined, assessed: draft.assessed || undefined, poster: draft.poster, posterInitials: personInitials, groups: [draft.group], posts: 1, updated: 'Az önce', image: '', tone: 'blue', description: draft.description || (draft.keepSourceMessage ? draft.message : 'Açıklama belirtilmemiş.'), history: [event] }
      let result: { outcome?: string; listing?: Listing; event?: ShareEvent }
      try { result = await apiPost(`/api/workspaces/${officeId}/listings`, { listing, forceNew: separateFromMatch }) as { outcome?: string; listing?: Listing; event?: ShareEvent } }
      catch (error) { setNotice(error instanceof Error ? error.message : 'İlan kaydedilemedi.'); return false }
      const canonical = result.listing ?? listing
      savedListingId = canonical.id
      const key = `${officeId}:${canonical.id}`
      const uploaded: ListingMedia[] = []
      const uploadErrors: string[] = []
      for (const file of mediaFiles) {
        try { uploaded.push(await apiUploadMedia(officeId, canonical.id, file)) }
        catch (error) { uploadErrors.push(error instanceof Error ? error.message : 'Bir medya dosyası yüklenemedi.') }
      }
      canonical.media = [...(canonical.media ?? []), ...uploaded]
      if (result.outcome === 'matched' && result.event) {
        const mergedEvent = result.event
        mergedEvent.listingSnapshot = { ...(mergedEvent.listingSnapshot ?? {}), media: canonical.media }
        setManualListings((current) => ({ ...current, [officeId]: [canonical, ...(current[officeId] ?? []).filter((item) => item.id !== canonical.id)] }))
        setSimulatedEvents((current) => ({ ...current, [key]: [mergedEvent, ...(current[key] ?? [])] }))
        const alert = workspaceSearches.find((preset) => matchesSavedSearch(preset, canonical))
        const baseNotice = alert ? `Tekrar eşleşti · “${alert.name}” alarmına uyuyor` : 'Başka danışman aynı daireyi eklemiş · mevcut ilana bağlandı'
        setNotice(uploadErrors.length ? `${baseNotice} · ${uploadErrors.length} medya yüklenemedi` : uploaded.length ? `${baseNotice} · ${uploaded.length} medya eklendi` : baseNotice)
      } else {
        setManualListings((current) => ({ ...current, [officeId]: [canonical, ...(current[officeId] ?? []).filter((item) => item.id !== canonical.id)] }))
        const alert = workspaceSearches.find((preset) => matchesSavedSearch(preset, canonical))
        const baseNotice = alert ? `İlan portföye eklendi · “${alert.name}” alarmına eşleşti` : 'İlan portföye eklendi'
        setNotice(uploadErrors.length ? `${baseNotice} · ${uploadErrors.length} medya yüklenemedi` : uploaded.length ? `${baseNotice} · ${uploaded.length} medya eklendi` : baseNotice)
      }
    }
    setIntakeOpen(false)
    if (intakePrefill) {
      setBatchQueues((queues) => ({ ...queues, [officeId]: (queues[officeId] ?? []).map((item) => item.id === intakePrefill.id ? { ...item, status: 'imported', linkedListingId: savedListingId } : item) }))
      setIntakePrefill(null)
    }
    reloadWorkspace()
    window.setTimeout(() => setNotice(''), 3600)
    return savedListingId || false
  }
  const updateListing = async (listingId: string, patch: Partial<Listing>, status?: Listing['status']) => {
    const response = await fetch(`/api/workspaces/${officeId}/listings/${encodeURIComponent(listingId)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patch, status }),
    })
    const result = await response.json().catch(() => ({})) as { listing?: Listing; error?: string }
    if (!response.ok || !result.listing) throw new Error(result.error ?? 'İlan güncellenemedi.')
    reloadWorkspace()
    return result.listing
  }
  const changeListingStatus = async (listingId: string, status: Listing['status']) => {
    const response = await fetch(`/api/workspaces/${officeId}/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    })
    const result = await response.json().catch(() => ({})) as { listing?: Listing; error?: string }
    if (!response.ok || !result.listing) throw new Error(result.error ?? 'Durum değiştirilemedi.')
    reloadWorkspace()
  }
  const deleteListing = async (listingId: string) => {
    const response = await fetch(`/api/workspaces/${officeId}/listings/${encodeURIComponent(listingId)}`, { method: 'DELETE' })
    const result = await response.json().catch(() => ({})) as { error?: string }
    if (!response.ok) throw new Error(result.error ?? 'İlan silinemedi.')
    setSelectedId(null)
    reloadWorkspace()
  }
  const deleteListingMedia = async (listingId: string, mediaId: string) => {
    try {
      const response = await fetch(`/api/workspaces/${officeId}/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' })
      const result = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Medya silinemedi.')
      const withoutMedia = (listing: Listing): Listing => listing.id === listingId ? { ...listing, media: (listing.media ?? []).filter((item) => item.id !== mediaId) } : listing
      setManualListings((current) => ({ ...current, [officeId]: (current[officeId] ?? []).map(withoutMedia) }))
      setSimulatedEvents((current) => {
        const next: Record<string, ShareEvent[]> = {}
        for (const [key, events] of Object.entries(current)) {
          next[key] = events.map((event) => event.listingSnapshot && key === `${officeId}:${listingId}`
            ? { ...event, listingSnapshot: { ...event.listingSnapshot, media: (event.listingSnapshot.media ?? []).filter((item) => item.id !== mediaId) } }
            : event)
        }
        return next
      })
      setNotice('İlan medyası silindi')
      reloadWorkspace()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Medya silinemedi.') }
  }
  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    endSession()
  }

  function endSession(message = '') {
    setView('portfolio')
    clearFilters()
    setSelectedId(null)
    setWhatsappOpen(false)
    setBatchImportOpen(false)
    setIntakeOpen(false)
    setIntakePrefill(null)
    setOfficeOpen(false)
    setNotice('')
    setBridgeHealth(null)
    setManualListings({})
    setSimulatedEvents({})
    setServerGroups({})
    setPageState({ key: '', items: [], total: 0, nextCursor: null })
    setSavedIds([])
    setSavedSearches([])
    setSessionNotice(message)
    setSession(null)
  }

  const applySession = (next: AuthState) => {
    setSession(next)
    if (!next.workspaces.length) setView(next.user.platformAdmin ? 'platform' : 'settings')
    if (!next.workspaces.some((workspace) => workspace.id === officeId)) {
      setOfficeId(next.workspaces.find((workspace) => workspace.id === defaultOffice.id)?.id ?? next.workspaces[0]?.id ?? defaultOffice.id)
    }
  }

  function changeOffice(id: string) {
    setOfficeId(id)
    setOfficeOpen(false)
    clearFilters()
    setSelectedId(null)
    setWhatsappOpen(false)
    setBatchImportOpen(false)
    setIntakeOpen(false)
    setIntakePrefill(null)
    setView('portfolio')
  }

  if (authLoading) return <div className="auth-loading"><BrandMark /><span>Çalışma alanınız açılıyor…</span></div>
  if (inviteToken) return <InvitationAcceptance token={inviteToken} session={session} onComplete={(next) => { window.history.replaceState({}, '', window.location.pathname); applySession(next) }} />
  if (!session) return <LoginScreen onLogin={applySession} notice={sessionNotice} />
  const platformView = view === 'platform' && session.user.platformAdmin

  return (
    <div className={`app-shell${platformView ? ' platform-shell' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => { setSavedOnly(false); setView(workspaceAccess ? 'portfolio' : session.user.platformAdmin ? 'platform' : 'settings') }} aria-label="Bürküt GYO ana sayfa">
            <BrandMark />
            <span className="brand-copy"><strong>Bürküt<span> GYO</span></strong></span>
          </button>
          <div className="topbar-actions">
            {hasWorkspace && !platformView && <><button className="quick-intake-button" aria-label="WhatsApp kaynak akışı" title="WhatsApp kaynak akışı" onClick={() => setWhatsappOpen(true)}><MessageCircle size={16} /> <span>WhatsApp kaynak akışı</span></button>
            <button className="export-import-button" aria-label="WhatsApp sohbet dışa aktarımını tara" title="WhatsApp sohbet dışa aktarımını tara" onClick={() => setBatchImportOpen(true)}><Layers2 size={15} /> <span>Sohbet dışa aktarımı</span></button></>}
            <button className="profile-button" aria-label="Profil ve ayarlar" title="Profil ve ayarlar" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => setView('settings')}><span aria-hidden="true">{session.user.name.slice(0, 2).toLocaleUpperCase('tr-TR')}</span></button>
          </div>
        </div>
      </header>

      <div className={`app-body${platformView ? ' platform-body' : hasWorkspace ? '' : ' account-only'}`}>
        {hasWorkspace && !platformView && <aside className="sidebar">
          <button onClick={() => { setSavedOnly(false); setView('portfolio') }} className={`nav-link ${view === 'portfolio' && !savedOnly ? 'selected' : ''}`}><Grid2X2 size={18} /> Portföy <span className="nav-count">{listings.length}</span></button>
          <button onClick={() => setView('groups')} className={`nav-link ${view === 'groups' ? 'selected' : ''}`}><MessageCircle size={18} /> Kaynak gruplar <span className="nav-count">{office.groupCount}</span></button>
          <button onClick={() => setView('team')} className={`nav-link ${view === 'team' ? 'selected' : ''}`}><Users size={18} /> Ekip ve erişim</button>
          <button onClick={() => { setView('portfolio'); setSavedOnly(true); setSelectedGroup('') }} className={`nav-link ${savedOnly ? 'selected' : ''}`}><Heart size={18} /> Kaydedilenler <span className="nav-count">{savedIds.length}</span></button>

          <button onClick={() => setView('settings')} className={`nav-link ${view === 'settings' ? 'selected' : ''}`} aria-current={view === 'settings' ? 'page' : undefined}><Settings2 size={18} /> Ayarlar</button>

          {view === 'portfolio' && !savedOnly && <>
          <div className="sidebar-rule" />
          <div className="filter-heading"><div><span className="sidebar-label">FİLTRELER</span><Filter size={16} /></div><button className="text-button" onClick={clearFilters}>Temizle</button></div>
          <label className="filter-label">İlan türü<select value={type} onChange={(e) => setType(e.target.value)}><option>Tümü</option><option>Satılık</option><option>Kiralık</option></select></label>
          <label className="filter-label">Emlak türü<select value={propertyType} onChange={(e) => setPropertyType(e.target.value)}><option>Tümü</option><option>Daire</option><option>Villa</option></select></label>
          <label className="filter-label">İlçe<select value={district} onChange={(e) => { setDistrict(e.target.value); setNeighborhood('Tümü') }}><option>Tümü</option>{districts.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="filter-label">Mahalle<select value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}><option>Tümü</option>{neighborhoods.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="filter-label">Oda sayısı<select value={room} onChange={(e) => setRoom(e.target.value)}><option>Tümü</option>{Array.from(new Set(listings.map((item) => item.rooms))).sort().map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="filter-label">Kat<select value={floor} onChange={(e) => setFloor(e.target.value)}><option>Tümü</option>{floors.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="filter-label">Tapu<select value={deed} onChange={(e) => setDeed(e.target.value)}><option>Tümü</option>{deeds.map((item) => <option key={item}>{item}</option>)}</select></label>
          <div className="filter-label">Fiyat aralığı (₺)<div className="range-inputs"><input value={priceMin} onChange={(e) => setPriceMin(e.target.value)} inputMode="numeric" placeholder="En az" aria-label="En düşük fiyat" /><input value={priceMax} onChange={(e) => setPriceMax(e.target.value)} inputMode="numeric" placeholder="En çok" aria-label="En yüksek fiyat" /></div></div>
          <div className="filter-label">Alan aralığı (m²)<div className="range-inputs"><input value={areaMin} onChange={(e) => setAreaMin(e.target.value)} inputMode="numeric" placeholder="En az" aria-label="En düşük metrekare" /><input value={areaMax} onChange={(e) => setAreaMax(e.target.value)} inputMode="numeric" placeholder="En çok" aria-label="En yüksek metrekare" /></div></div>
          <label className="check-filter"><input type="checkbox" checked={loanOnly} onChange={(e) => setLoanOnly(e.target.checked)} /><span>Krediye uygun</span></label>

          </>}
        </aside>}

        <main className={`main-content${platformView ? ' platform-main' : ''}`}>
          {platformView ? <>
            <h1>Platform yönetimi</h1>
            <PlatformAdmin />
          </> : workspaceExpired && view !== 'settings' ? <section className="team-panel renewal-panel">
            <div role="status"><p>{workspaceAccess?.display_name}</p><h1>Üyeliğinizi yenileyin</h1>
            {workspaceAccess?.subscriptionEndDate && <p>Firma üyeliğiniz {formatSubscriptionDate(workspaceAccess.subscriptionEndDate)} tarihinde sona erdi.</p>}</div>
            <p>Portföye yeniden erişmek için Bürküt GYO yöneticinizle iletişime geçin.</p>
            <div className="renewal-actions">
              {session.workspaces.some((item) => !item.subscriptionExpired) && <label className="platform-field">Başka bir ofise geç<select value="" onChange={(event) => changeOffice(event.target.value)}>
                <option value="" disabled>Ofis seçin</option>{session.workspaces.filter((item) => !item.subscriptionExpired).map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}
              </select></label>}
              {session.user.platformAdmin && <button className="secondary-button" onClick={() => setView('platform')}>Platform yönetimi</button>}
              <button className="secondary-button" onClick={() => void logout()}>Çıkış yap</button>
            </div>
          </section> : <>
          <div className="page-heading-row">
            <div><div className="eyebrow"><span className="eyebrow-line" /> {view === 'portfolio' ? 'EMLAK PORTFÖYÜ' : view === 'groups' ? 'KAYNAK GRUPLAR' : view === 'settings' ? 'HESABIM' : 'EKİP YÖNETİMİ'}</div><h1>{view === 'portfolio' ? 'İlan portföyü' : view === 'groups' ? 'Takip edilen gruplar' : view === 'settings' ? 'Profil ve ayarlar' : 'Ekip ve erişim'}</h1>{view !== 'settings' && <p>{view === 'portfolio' ? 'Farklı gruplardan gelen ilanlar tek yerde, tekrarlar ayıklanmış halde.' : view === 'groups' ? 'İlanların geldiği kaynak gruplar.' : 'Ofis erişimini, ekip davetlerini ve kaynak grupları yönetin.'}</p>}</div>
            {view === 'team' && <div className="office-menu-wrap team-office-menu" ref={officeMenuRef}>
              <button className="office-switch" aria-label={`Ofis değiştir · ${office.name}`} aria-expanded={officeOpen} onClick={() => setOfficeOpen((open) => !open)}>
                <span className="office-avatar">{office.initials}</span><strong>{office.name}</strong><ChevronDown size={15} />
              </button>
              {officeOpen && <div className="office-dropdown">
                {session.workspaces.map((item) => <button key={item.id} className={item.id === officeId ? 'office-option active' : 'office-option'} onClick={() => changeOffice(item.id)}><span className="office-avatar">{item.display_name.slice(0, 2).toLocaleUpperCase('tr-TR')}</span><span><strong>{item.display_name}</strong>{item.subscriptionExpired && <small>Üyelik süresi doldu</small>}</span>{item.id === officeId && <Check size={16} />}</button>)}
              </div>}
            </div>}
          </div>

          {view === 'portfolio' ? <>
            <section className="search-panel">
              <div className="search-intro"><span className="ai-icon"><Sparkles size={17} /></span><div><strong>Portföyde ara</strong><small>İhtiyacınızı yazın, ilanlar içinde anında bulalım.</small></div><span className="search-hint"><Command size={13} /> K</span></div>
              <div className="search-control"><Search className="search-lens" size={19} /><input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submitSearch()} placeholder="Örn. Kağıthane’de 5 milyon altı, krediye uygun 2+1" /><button className="search-button" onClick={submitSearch}><Sparkles size={16} /> Akıllı ara <ArrowRight size={15} /></button></div>
              <div className="suggestion-row"><span>Popüler aramalar</span><button onClick={() => { setQuery('deniz manzarası'); setSubmittedQuery('deniz manzarası') }}>Deniz manzaralı</button><button onClick={() => { setQuery('krediye uygun'); setSubmittedQuery('krediye uygun') }}>Krediye uygun</button><button onClick={() => { setQuery('bahçe'); setSubmittedQuery('bahçe') }}>Bahçeli</button><button onClick={() => { setQuery('2+1'); setSubmittedQuery('2+1') }}>2+1</button></div>
              <div className="saved-search-actions"><button onClick={() => { setSavedSearchesOpen((open) => !open); setSearchNameOpen(false) }}><Clock3 size={13} /> Aramalarım ve alarmlar <span>{workspaceSearches.length}</span></button><button onClick={() => { setSearchNameOpen((open) => !open); setSavedSearchesOpen(false); setSearchName(submittedQuery || query || '') }}><Check size={13} /> Arama kuralı kaydet</button></div>
              {searchNameOpen && <form className="save-search-form" onSubmit={saveCurrentSearch}><label>Arama adı<input autoFocus maxLength={60} required value={searchName} onChange={(event) => setSearchName(event.target.value)} placeholder="Örn. Kağıthane 2+1 krediye uygun" /></label><button type="submit">Kaydet</button><button type="button" aria-label="Vazgeç" onClick={() => setSearchNameOpen(false)}><X size={15} /></button></form>}
              {savedSearchesOpen && <div className="saved-search-list">{workspaceSearches.length ? <><p>Arama adına basarak filtreleri geri yükleyin. Yeni aktarılan ilanlar eşleşirse burada uygulama içi uyarı gösterilir.</p>{workspaceSearches.map((preset) => <div className="saved-search-row" key={preset.id}><button className="saved-search-apply" onClick={() => applySavedSearch(preset)}><strong>{preset.name}</strong><small>{[preset.query, preset.district !== 'Tümü' ? preset.district : '', preset.room !== 'Tümü' ? preset.room : '', preset.loanOnly ? 'Krediye uygun' : ''].filter(Boolean).join(' · ') || 'Filtre yok'}</small></button><button className="saved-search-delete" aria-label={`${preset.name} aramasını sil`} onClick={() => deleteSavedSearch(preset.id)}><X size={14} /></button></div>)}</> : <p>Bu çalışma alanında kayıtlı arama yok. Filtrelerinizi seçip kaydedin.</p>}</div>}
            </section>

            <section className="results-toolbar"><div className="results-title"><div><h2>{savedOnly ? 'Kaydedilen ilanlar' : selectedGroup ? `${selectedGroup} ilanları` : statusFilter === 'sold' ? 'Satılan ilanlar' : statusFilter === 'archived' ? 'Arşivdeki ilanlar' : statusFilter === 'all' ? 'Tüm ilanlar' : 'Portföy ilanları'} <span>{savedOnly ? visibleListings.length : pageState.total}</span></h2><p>{submittedQuery ? `“${submittedQuery}” araması için sonuçlar` : statusFilter === 'live' ? 'Gruplardan bulunan, tekrarları birleştirilmiş ilanlar' : 'Seçili durumdaki ilanlar; portföye dönmek için durum filtresini değiştirin'}</p></div></div><div className="toolbar-actions"><button className={`mobile-filter ${filterOpen ? 'active' : ''}`} onClick={() => setFilterOpen(!filterOpen)}><SlidersHorizontal size={16} /> Filtreler</button><label className="status-scope-control">Durum<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusScope)} aria-label="İlan durumu filtresi"><option value="live">Canlı portföy</option><option value="sold">Satılanlar</option><option value="archived">Arşiv</option><option value="all">Tümü</option></select><ChevronDown size={13} /></label><div className="dedupe-badge"><Layers2 size={14} /><span>Tekrarlar ayıklandı</span></div><label className="sort-control"><ArrowDownUp size={15} /><select value={sort} onChange={(e) => setSort(e.target.value)}><option>En yeni</option><option>Fiyat: artan</option><option>Fiyat: azalan</option></select><ChevronDown size={14} /></label></div></section>
            {(selectedGroup || savedOnly) && <div className="active-context"><span>{savedOnly ? 'Sadece kaydettiklerim' : `Kaynak grup: ${selectedGroup}`}</span><button onClick={() => { setSelectedGroup(''); setSavedOnly(false) }}>Kaldır <X size={12} /></button></div>}
            {filterOpen && <section className="mobile-filter-panel"><label className="filter-label">İlan türü<select value={type} onChange={(e) => setType(e.target.value)}><option>Tümü</option><option>Satılık</option><option>Kiralık</option></select></label><label className="filter-label">Emlak türü<select value={propertyType} onChange={(e) => setPropertyType(e.target.value)}><option>Tümü</option><option>Daire</option><option>Villa</option></select></label><label className="filter-label">İlçe<select value={district} onChange={(e) => { setDistrict(e.target.value); setNeighborhood('Tümü') }}><option>Tümü</option>{districts.map((item) => <option key={item}>{item}</option>)}</select></label><label className="filter-label">Mahalle<select value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}><option>Tümü</option>{neighborhoods.map((item) => <option key={item}>{item}</option>)}</select></label><label className="filter-label">Oda sayısı<select value={room} onChange={(e) => setRoom(e.target.value)}><option>Tümü</option>{Array.from(new Set(listings.map((item) => item.rooms))).sort().map((item) => <option key={item}>{item}</option>)}</select></label><label className="filter-label">Kat<select value={floor} onChange={(e) => setFloor(e.target.value)}><option>Tümü</option>{floors.map((item) => <option key={item}>{item}</option>)}</select></label><label className="filter-label">Tapu<select value={deed} onChange={(e) => setDeed(e.target.value)}><option>Tümü</option>{deeds.map((item) => <option key={item}>{item}</option>)}</select></label><div className="filter-label">Fiyat (₺)<div className="range-inputs"><input value={priceMin} onChange={(e) => setPriceMin(e.target.value)} inputMode="numeric" placeholder="En az" aria-label="En düşük fiyat" /><input value={priceMax} onChange={(e) => setPriceMax(e.target.value)} inputMode="numeric" placeholder="En çok" aria-label="En yüksek fiyat" /></div></div><div className="filter-label">Alan (m²)<div className="range-inputs"><input value={areaMin} onChange={(e) => setAreaMin(e.target.value)} inputMode="numeric" placeholder="En az" aria-label="En düşük metrekare" /><input value={areaMax} onChange={(e) => setAreaMax(e.target.value)} inputMode="numeric" placeholder="En çok" aria-label="En yüksek metrekare" /></div></div><label className="check-filter"><input type="checkbox" checked={loanOnly} onChange={(e) => setLoanOnly(e.target.checked)} /><span>Krediye uygun</span></label></section>}

            {pageLoading && !savedOnly ? <p className="results-loading" role="status">İlanlar yükleniyor…</p> : null}
            {visibleListings.length ? <section className="listing-grid">{visibleListings.map((listing, index) => {
              const cover = listing.media?.find((item) => item.type === 'image')?.url || listing.image || ''
              return <article className="listing-card" key={listing.id} style={{ animationDelay: `${index * 55}ms` }}>
              <div className="card-image">
                <ListingCover key={cover} src={cover} />
                <button className="card-image-open" onClick={() => setSelectedId(listing.id)} aria-label={`${listing.title} ilanını aç`} /><span className={`type-pill ${listing.type === 'Kiralık' ? 'rent' : ''}`}>{listing.type}</span><button className={`save-button ${savedIds.includes(listing.id) ? 'saved' : ''}`} onClick={(e) => { e.stopPropagation(); toggleSaved(listing.id) }} aria-label="İlanı kaydet"><Heart size={17} fill={savedIds.includes(listing.id) ? 'currentColor' : 'none'} /></button>
                {listing.posts > 1 && <span className="repeat-pill"><Layers2 size={12} /> {listing.posts} paylaşım · tek ilan</span>}
                {listing.media?.length ? <span className="card-media-count">{listing.media.length} {listing.media.every((item) => item.type === 'image') ? 'fotoğraf' : listing.media.every((item) => item.type === 'video') ? 'video' : 'medya'}</span> : null}
              </div>
              <button className="card-body" onClick={() => setSelectedId(listing.id)}><div className="card-location"><MapPin size={13} /> {listing.neighborhood}, {listing.district}</div><h3>{listing.title}</h3><div className="card-specs"><span><Home size={14} /> {listing.rooms}</span><i /><span>{listing.area > 0 ? `${listing.area} m²` : 'Belirtilmemiş'}</span><i /><span>{listing.floor || 'Belirtilmemiş'}</span></div><div className="card-bottom"><strong>{formatPrice(listing.price, listing.type)}</strong><span className="card-time"><Clock3 size={12} /> {listing.updated}</span></div><div className="card-sources"><span className="avatar-stack"><i>{listing.posterInitials}</i><i><MessageCircle size={10} /></i></span><span>{listing.groups.length} grupta bulundu</span><span className="card-arrow"><ArrowRight size={15} /></span></div></button>
            </article>
            })}</section> : <div className="empty-state"><span className="empty-icon"><Search size={21} /></span><h3>{selectedGroup ? 'Bu gruptan henüz eşleşen ilan yok' : savedOnly ? 'Henüz kaydedilmiş ilan yok' : statusFilter === 'sold' ? 'Satılan ilan yok' : statusFilter === 'archived' ? 'Arşivde ilan yok' : 'Bu aramayla eşleşen ilan yok'}</h3><p>{selectedGroup ? 'Grup akışı izleniyor; yeni bir ilan eşleştiğinde bu portföyde görünecek.' : savedOnly ? 'İlan kartlarındaki kalp simgesiyle portföyünüze kaydedin.' : statusFilter === 'sold' || statusFilter === 'archived' ? 'Bir ilanı satıldı ya da arşivde olarak işaretlediğinizde burada listelenir.' : 'Arama kelimesini veya filtreleri değiştirip tekrar deneyin.'}</p><button className="secondary-button" onClick={clearFilters}>Filtreleri temizle</button></div>}

            {!savedOnly && pageState.nextCursor !== null && <div className="load-more-row"><button className="secondary-button load-more" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore ? 'Yükleniyor…' : `Daha fazla ilan yükle (${pageState.total - visibleListings.length} kaldı)`}</button></div>}
            <div className="bottom-summary"><span><span className="summary-check"><Check size={12} /></span> Tekrarlanan paylaşımlar otomatik birleştirilir</span><span>{savedOnly ? `${visibleListings.length} kaydedilmiş ilan` : `${visibleListings.length} / ${pageState.total} ilan gösteriliyor`}</span></div>
          </> : view === 'groups' ? <GroupsView bridgeOnline={bridgeOnline} officeName={office.name} groupCount={office.groupCount} sourceGroups={office.groups} listings={listings} onSelectGroup={(group) => { setView('portfolio'); setSavedOnly(false); setQuery(''); setSubmittedQuery(''); setSelectedGroup(group) }} /> : view === 'settings' ? <div className="settings-grid">
            <section className="settings-card">
              <h2>{session.user.name}</h2>
              <p>{session.user.email}</p>
              {workspaceExpired && <p role="status">Firma üyeliğinizin süresi doldu. Lütfen üyeliğinizi yenileyin.</p>}
              {!session.workspaces.length && !session.user.platformAdmin && <p>Bu hesaba atanmış bir firma yok.</p>}
              <button className="secondary-button profile-logout" onClick={() => void logout()}>Çıkış yap</button>
            </section>
            {session.user.platformAdmin && <section className="settings-card">
              <h2>Platform yöneticisi</h2>
              <p>Firma ve kullanıcı yönetimi</p>
              <button className="secondary-button" onClick={() => setView('platform')}>Platform yönetimi</button>
            </section>}
            {hasWorkspace && <section className="settings-card">
              <h2>WhatsApp bağlantısı</h2>
              <p>QR eşleştirmesini ve grup mesajlarının aktarımını yönetin.</p>
              <button className="secondary-button" onClick={() => setWhatsappOpen(true)}>WhatsApp bağlantısını aç</button>
            </section>}
          </div> : <TeamView workspaceId={officeId} workspaceName={office.name} role={workspaceAccess?.role ?? 'member'} groups={office.groups} onGroupsChange={(groups) => setSession((current) => current ? { ...current, workspaces: current.workspaces.map((item) => item.id === officeId ? { ...item, groups } : item) } : current)} />}
          </>}
          {!platformView && <footer className="footer"><span>© 2026 Bürküt GYO</span><span>Portföyünüz için daha akıllı bir yol.</span><span>Güvenli alan <ShieldCheck size={13} /></span></footer>}
        </main>
      </div>

      {hasWorkspace && notice && <div className="toast"><span className="toast-check"><Check size={14} /></span>{notice}<button onClick={() => setNotice('')} aria-label="Bildirimi kapat"><X size={15} /></button></div>}
      {hasWorkspace && whatsappOpen && <WhatsAppConnectModal key={officeId} workspaceId={officeId} workspaceName={office.name} onClose={() => setWhatsappOpen(false)} />}
      {hasWorkspace && batchImportOpen && <WhatsAppExportReview groups={office.groups} listings={listings} messages={batchMessages} onMessagesChange={setBatchMessages} onClose={() => setBatchImportOpen(false)} onPasteMessage={() => { setBatchImportOpen(false); setIntakePrefill(null); setIntakeOpen(true) }} onChoose={(message, group, suggestedListingId) => { setIntakePrefill({ ...message, group, suggestedListingId }); setIntakeOpen(true) }} onViewListing={(listing) => { setBatchImportOpen(false); setSelectedId(listing.id) }} />}
      {hasWorkspace && intakeOpen && <ListingIntake groups={office.groups} listings={listings} prefill={intakePrefill} onClose={() => { setIntakeOpen(false); setIntakePrefill(null) }} onSave={saveImportedListing} />}
      {hasWorkspace && selectedListing && <ListingDetail listing={selectedListing} onClose={() => setSelectedId(null)} saved={savedIds.includes(selectedListing.id)} onSave={() => toggleSaved(selectedListing.id)} onAddMedia={async (file) => { const media = await apiUploadMedia(officeId, selectedListing.id, file); reloadWorkspace(); return media }} onDeleteMedia={(mediaId) => void deleteListingMedia(selectedListing.id, mediaId)} onUpdate={(patch, status) => updateListing(selectedListing.id, patch, status)} onStatusChange={(status) => changeListingStatus(selectedListing.id, status)} onDelete={() => deleteListing(selectedListing.id)} />}
    </div>
  )
}

type TeamMember = { id: string; email: string; name: string; role: string }
type TeamInvitation = { email: string; role: string; expiresAt: number }

function TeamView({ workspaceId, workspaceName, role, groups, onGroupsChange }: { workspaceId: string; workspaceName: string; role: string; groups: string[]; onGroupsChange: (groups: string[]) => void }) {
  const [members, setMembers] = useState<TeamMember[]>([])
  const [userLimit, setUserLimit] = useState<number | null>(null)
  const [invitations, setInvitations] = useState<TeamInvitation[]>([])
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('member')
  const [groupName, setGroupName] = useState('')
  const [inviteLink, setInviteLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const canManage = ['owner', 'admin'].includes(role)
  const refresh = async () => {
    const [memberResponse, inviteResponse] = await Promise.all([fetch(`/api/workspaces/${workspaceId}/members`), fetch(`/api/workspaces/${workspaceId}/invitations`)] )
    if (!memberResponse.ok || !inviteResponse.ok) throw new Error('Ekip bilgileri yüklenemedi.')
    const memberData = await memberResponse.json() as { members: TeamMember[]; userLimit: number | null }
    const inviteData = await inviteResponse.json() as { invitations: TeamInvitation[] }
    setMembers(memberData.members); setUserLimit(memberData.userLimit); setInvitations(inviteData.invitations)
  }
  useEffect(() => { void refresh().catch((error) => setMessage(error.message)) }, [workspaceId])
  const createInvite = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(''); setInviteLink('')
    try {
      const result = await apiPost(`/api/workspaces/${workspaceId}/invitations`, { email, role: inviteRole }) as { invitation: { token: string } }
      setInviteLink(`${window.location.origin}/?invite=${result.invitation.token}`); setEmail(''); await refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Davet oluşturulamadı.') } finally { setBusy(false) }
  }
  const addGroup = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage('')
    try { const result = await apiPost(`/api/workspaces/${workspaceId}/groups`, { name: groupName }) as { groups: string[] }; onGroupsChange(result.groups); setGroupName(''); setMessage('Kaynak grup eklendi.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Grup eklenemedi.') } finally { setBusy(false) }
  }
  return <section className="team-view">
    <header className="team-heading"><div><span className="eyebrow">OFİS YÖNETİMİ</span><h1>Ekip ve kaynaklar</h1><p>{workspaceName} çalışma alanına kimlerin eriştiğini ve hangi grupların izlendiğini yönetin.</p></div><span className="role-badge">{role === 'owner' ? 'Ofis sahibi' : role === 'admin' ? 'Yönetici' : 'Üye'}</span></header>
    {message && <p className="team-message">{message}</p>}
    <div className="team-columns"><div className="team-main">
      <section className="team-panel"><div className="team-panel-heading"><div><h2>Ekip üyeleri</h2><p>{userLimit === null ? 'Bu çalışma alanına erişimi olan kullanıcılar' : `Kullanıcı limiti ${userLimit} · ${members.length} hesap kullanımda`}</p></div><span>{members.length}</span></div>{members.map((member) => <div className="team-row" key={member.id}><span className="member-avatar">{member.name.slice(0, 2).toLocaleUpperCase('tr-TR')}</span><span className="team-person"><strong>{member.name}</strong><small>{member.email}</small></span><span className="role-badge">{member.role === 'owner' ? 'Sahip' : member.role === 'admin' ? 'Yönetici' : 'Üye'}</span></div>)}</section>
      {canManage && <section className="team-panel"><div className="team-panel-heading"><div><h2>Danışman davet et</h2><p>Davet bağlantısı bu ekranda oluşturulur; bağlantıyı kişiye siz iletin.</p></div><Users size={18} /></div><form className="team-form" onSubmit={(event) => void createInvite(event)}><label>E-posta adresi<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="danisman@ofis.com" /></label><label>Yetki<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="member">Danışman</option><option value="admin">Yönetici</option></select></label><button disabled={busy}>{busy ? 'Oluşturuluyor…' : 'Davet bağlantısı oluştur'} <ArrowRight size={15} /></button></form>{inviteLink && <div className="invite-link"><span>{inviteLink}</span><button type="button" onClick={() => void navigator.clipboard.writeText(inviteLink).then(() => setMessage('Davet bağlantısı panoya kopyalandı.')).catch(() => setMessage('Bağlantı kopyalanamadı; bağlantıyı seçip kopyalayın.'))}>Bağlantıyı kopyala</button></div>}{invitations.length > 0 && <div className="pending-invites"><strong>Bekleyen davetler</strong>{invitations.map((invite) => <div key={invite.email} className="pending-row"><span>{invite.email}<small>{invite.role === 'admin' ? 'Yönetici' : 'Danışman'}</small></span><small>{new Date(invite.expiresAt).toLocaleDateString('tr-TR')} tarihinde sona erer</small></div>)}</div>}</section>}
    </div><div className="team-side"><section className="team-panel"><div className="team-panel-heading"><div><h2>Kaynak gruplar</h2><p>Ofisin izlediği WhatsApp grupları</p></div><MessageCircle size={18} /></div><div className="team-group-list">{groups.length ? groups.map((group) => <span key={group}>{group}</span>) : <p>Henüz kaynak grup eklenmemiş.</p>}</div>{canManage && <form className="team-group-form" onSubmit={(event) => void addGroup(event)}><label>Yeni grup adı<input required minLength={2} maxLength={100} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Örn. İstanbul Avrupa Yakası" /></label><button disabled={busy}>Grubu ekle</button></form>}</section></div></div>
  </section>
}

function InvitationAcceptance({ token, session, onComplete }: { token: string; session: AuthState | null; onComplete: (session: AuthState) => void }) {
  const [invite, setInvite] = useState<{ email: string; role: string; workspace: string } | null>(null); const [name, setName] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [existing, setExisting] = useState(false)
  useEffect(() => { fetch(`/api/invitations/${encodeURIComponent(token)}`).then(async (response) => { const data = await response.json() as { email?: string; role?: string; workspace?: string; error?: string }; if (!response.ok) throw new Error(data.error); setInvite(data as { email: string; role: string; workspace: string }) }).catch((cause) => setError(cause instanceof Error ? cause.message : 'Davet yüklenemedi.')) }, [token])
  const accept = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { const result = await apiPost('/api/auth/accept-invitation', { token, ...(session || existing ? {} : { name, password }) }) as AuthState; onComplete(result) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Davet kabul edilemedi.') } finally { setBusy(false) } }
  const loginThenAccept = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: invite?.email, password }) }); const data = await response.json() as AuthState & { error?: string }; if (!response.ok) throw new Error(data.error); const result = await apiPost('/api/auth/accept-invitation', { token }) as AuthState; onComplete(result) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Giriş yapılamadı.') } finally { setBusy(false) } }
  if (error && !invite) return <main className="auth-page"><section className="auth-card">
    <div className="auth-title"><h1>Davet kullanılamıyor</h1><p role="alert">{error}</p></div>
    <a className="secondary-button" href="/">Ana sayfaya dön</a>
  </section></main>
  return <main className="auth-page"><section className="auth-card"><div className="auth-brand"><BrandMark /><span><strong>Bürküt<span>GYO</span></strong><small>Portföy zekâsı</small></span></div><div className="auth-title"><span>EKİP DAVETİ</span><h1>{invite ? `${invite.workspace} çalışma alanına katılın` : 'Davet kontrol ediliyor'}</h1><p>{invite ? `${invite.email} adresi için ${invite.role === 'admin' ? 'yönetici' : 'danışman'} erişimi` : 'Bağlantı doğrulanıyor…'}</p></div>{invite && (session ? <form className="auth-form" onSubmit={(event) => void accept(event)}><button disabled={busy}>{busy ? 'Katılınıyor…' : 'Davet edilen hesaba katıl'}</button></form> : <><div className="invite-mode"><button className={!existing ? 'active' : ''} onClick={() => setExisting(false)}>Yeni hesap</button><button className={existing ? 'active' : ''} onClick={() => setExisting(true)}>Hesabım var</button></div><form className="auth-form" onSubmit={(event) => void (existing ? loginThenAccept(event) : accept(event))}>{!existing && <label>Ad soyad<input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} /></label>}<label>{existing ? 'Parola' : 'Yeni parola'}<input type="password" required minLength={existing ? 1 : 12} autoComplete={existing ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} /></label>{!existing && <small className="field-hint">En az 12 karakter</small>}<button disabled={busy}>{busy ? 'Davet kabul ediliyor…' : existing ? 'Giriş yap ve katıl' : 'Hesap oluştur ve katıl'}</button></form></>)}{error && <p className="auth-error">{error}</p>}<p className="auth-disclaimer">Davet bağlantısı tek kullanımlıktır ve 7 gün geçerlidir.</p></section></main>
}

function LoginScreen({ onLogin, notice }: { onLogin: (session: AuthState) => void; notice: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
      const data = await response.json() as AuthState & { error?: string }
      if (!response.ok) throw new Error(data.error ?? 'Giriş yapılamadı.')
      onLogin(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Giriş yapılamadı.')
    } finally { setSubmitting(false) }
  }
  return <main className="auth-page"><section className="auth-card">
    <div className="auth-brand"><BrandMark /><span><strong>Bürküt<span>GYO</span></strong><small>Portföy zekâsı</small></span></div>
    <div className="auth-title"><h1>Portföye giriş</h1></div>
    <form className="auth-form" onSubmit={(event) => void submit(event)}>
      {notice && !error && <p className="auth-error" role="status">{notice}</p>}
      <label>E-posta<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Parola<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="auth-error">{error}</p>}
      <button type="submit" disabled={submitting}>{submitting ? 'Giriş yapılıyor…' : 'Giriş yap'} <ArrowRight size={15} /></button>
    </form>
  </section></main>
}

function WhatsAppExportReview({ groups, listings, messages, onMessagesChange, onClose, onPasteMessage, onChoose, onViewListing }: { groups: string[]; listings: Listing[]; messages: ExportMessage[]; onMessagesChange: (messages: ExportMessage[]) => void; onClose: () => void; onPasteMessage: () => void; onChoose: (message: ExportMessage, group: string, suggestedListingId?: string) => void; onViewListing: (listing: Listing) => void }) {
  const [group, setGroup] = useState(groups[0] ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'pending' | 'duplicates' | 'all' | 'imported' | 'skipped'>('pending')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(0)
  const pageSize = 25
  useEffect(() => { setPage(0) }, [statusFilter, searchText, group])
  const readFile = async (file?: File) => {
    if (!file) return
    setError('')
    setPage(0)
    if (file.size > 10 * 1024 * 1024) { setError('Dışa aktarım dosyası en fazla 10 MB olabilir.'); return }
    setBusy(true)
    try {
      const parsed = parseWhatsAppExport(await file.text(), 500, String(Date.now()))
      onMessagesChange(parsed)
      if (!parsed.length) setError('İlan adayı bulunamadı. WhatsApp sohbetini .txt olarak dışa aktardığınızı kontrol edin.')
      else if (parsed.length === 500) setError('İlk 500 ilan adayı kuyruğa alındı. Kalan mesajlar için dışa aktarımın başka bir bölümünü seçin.')
    } catch { setError('Dosya okunamadı. UTF-8 metin dışa aktarımını seçin.') }
    finally { setBusy(false) }
  }
  const pending = messages.filter((message) => message.status === 'pending')
  const imported = messages.filter((message) => message.status === 'imported').length
  const skipped = messages.filter((message) => message.status === 'skipped').length
  const duplicateMessageInfo = possibleDuplicateMessageInfo(messages, listings)
  const duplicatePending = messages.filter((message) => message.status === 'pending' && duplicateMessageInfo.has(message.id)).length
  const importedByCluster = new Map<string, ExportMessage>()
  for (const message of messages) {
    const cluster = duplicateMessageInfo.get(message.id)?.clusterId
    if (message.status === 'imported' && message.linkedListingId && cluster && !importedByCluster.has(cluster)) importedByCluster.set(cluster, message)
  }
  const linkedListingsByMessage = new Map<string, Listing>()
  for (const message of pending) {
    const cluster = duplicateMessageInfo.get(message.id)?.clusterId
    const importedMessage = cluster ? importedByCluster.get(cluster) : undefined
    const listing = importedMessage?.linkedListingId ? listings.find((item) => item.id === importedMessage.linkedListingId) : undefined
    if (listing) linkedListingsByMessage.set(message.id, listing)
  }
  const normalizedSearch = searchText.trim().toLocaleLowerCase('tr-TR')
  const filteredMessages = messages.filter((message) => (statusFilter === 'duplicates' ? message.status === 'pending' && duplicateMessageInfo.has(message.id) : statusFilter === 'all' || message.status === statusFilter) && (!normalizedSearch || `${message.sender} ${message.date} ${message.text}`.toLocaleLowerCase('tr-TR').includes(normalizedSearch)))
  const pageCount = Math.max(1, Math.ceil(filteredMessages.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const pageMessages = filteredMessages.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const updateStatus = (id: string, status: 'pending' | 'imported' | 'skipped') => {
    onMessagesChange(messages.map((item) => item.id === id ? { ...item, status } : item))
    setPage(0)
  }
  return <div className="batch-backdrop"><section className="batch-modal">
    <header className="intake-heading"><div><span className="intake-icon"><Layers2 size={18} /></span><span><strong>WhatsApp sohbetini toplu incele</strong><small>Dışa aktarılan metin dosyasındaki ilan adaylarını sıraya al.</small></span></div><button className="close-button" onClick={onClose} aria-label="Kapat"><X size={18} /></button></header>
    <div className="batch-content"><div className="batch-instructions"><strong>Nasıl kullanılır?</strong><p>WhatsApp grubunda sohbet menüsü → Sohbeti dışa aktar ile `.txt` dosyasını alın, burada açın ve ilan adaylarını sırayla inceleyin. Medya içeren ZIP'i ayrıca açıp fotoğraf/video dosyasını ilanın kontrol formunda seçebilirsiniz.</p><small>Ham sohbet bu tarayıcıdaki çalışma alanı kuyruğunda kalır. Portföye aktarırken tam mesajı açıklamada saklamak isteğe bağlıdır; seçerseniz ofis üyeleri görebilir. ZIP ve medya dosyaları otomatik ayrıştırılmaz. İşiniz bitince kuyruğu silebilirsiniz.</small></div>
      <div className="batch-controls"><label className="batch-file">{busy ? 'Dosya okunuyor…' : 'WhatsApp .txt dosyası seç'}<input type="file" accept=".txt,text/plain" disabled={busy} onChange={(event) => void readFile(event.currentTarget.files?.[0])} /></label><label>Kaynak grup<select value={group} onChange={(event) => setGroup(event.target.value)}><option value="">Grup seçin</option>{groups.map((name) => <option key={name}>{name}</option>)}</select></label><button className="secondary-button" type="button" onClick={onPasteMessage}>Tek mesaj incele</button></div>
      {error && <p className="batch-error">{error}</p>}
      {messages.length > 0 && <>
        <div className="batch-summary"><strong>{messages.length} ilan adayı</strong><span>{pending.length} incelenmedi · {imported} eklendi · {skipped} atlandı</span></div>
        <div className="batch-queue-tools"><label className="batch-search"><Search size={14} /><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Mesaj, paylaşan kişi veya tarih ara" aria-label="Kuyrukta mesaj, kişi veya tarih ara" /></label><div className="batch-status-filters" aria-label="Kuyruk durum filtresi">{([['pending', `Bekleyen ${pending.length}`], ['duplicates', `Olası tekrar ${duplicatePending}`], ['all', `Tümü ${messages.length}`], ['imported', `Eklenen ${imported}`], ['skipped', `Atlanan ${skipped}`]] as const).map(([value, label]) => <button key={value} className={statusFilter === value ? 'active' : ''} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>)}</div></div>
        {pageMessages.length ? <div className="batch-list">{pageMessages.map((message) => { const duplicate = duplicateMessageInfo.get(message.id); const linkedListing = linkedListingsByMessage.get(message.id) ?? (message.linkedListingId ? listings.find((listing) => listing.id === message.linkedListingId) : undefined); return <article className={`batch-message ${message.status}`} key={message.id}><div className="batch-message-meta"><strong>{message.sender}</strong><time>{message.date}</time><span>{message.status === 'pending' ? 'İncelenecek' : message.status === 'imported' ? 'Portföye alındı' : 'Atlandı'}</span></div>{duplicate && <div className="batch-duplicate-details"><span className="batch-duplicate-badge">Olası tekrar · {duplicate.count} mesaj</span>{duplicate.hasPriceDifference && duplicate.minPrice !== undefined && duplicate.maxPrice !== undefined && <strong>Fiyat farkı: {formatPrice(duplicate.minPrice, duplicate.type)} ↔ {formatPrice(duplicate.maxPrice, duplicate.type)}</strong>}</div>}{linkedListing && <div className="batch-linked-listing"><strong>{message.status === 'imported' ? 'Portföye kaydedilen ilan: ' : 'Portföydeki eşleşme adayı: '}{linkedListing.title}</strong><span>{formatPrice(linkedListing.price, linkedListing.type)} · {linkedListing.neighborhood}, {linkedListing.district}</span></div>}<p>{message.text}</p><div className="batch-message-actions">{message.status === 'pending' && <><button disabled={!group} onClick={() => onChoose(message, group, linkedListing?.id)}><ClipboardPaste size={13} /> {linkedListing ? 'Bu ilanla eşleşmeyi incele' : 'İlan alanlarını kontrol et'}</button><button onClick={() => updateStatus(message.id, 'skipped')}>Atla</button></>}{message.status === 'skipped' && <button onClick={() => updateStatus(message.id, 'pending')}>Yeniden sıraya al</button>}{message.status === 'imported' && linkedListing && <button onClick={() => onViewListing(linkedListing)}>İlanı görüntüle</button>}</div></article> })}</div> : <div className="batch-empty">Bu filtrede eşleşen mesaj yok.</div>}
        <div className="batch-pagination"><span>{filteredMessages.length ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, filteredMessages.length)} / ${filteredMessages.length}` : '0 sonuç'}</span><div><button disabled={currentPage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>Önceki</button><button disabled={currentPage >= pageCount - 1} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}>Sonraki</button></div></div>
        <div className="batch-footer"><span>{pending.length === 0 ? 'Tüm adaylar incelendi.' : 'Her mesajı ayrı doğrulayın; tekrarlar mevcut ilana eşleşir.'}</span><div><button className="batch-clear" onClick={() => onMessagesChange([])}>Kuyruğu sil</button><button onClick={onClose}>İncelemeyi bitir</button></div></div>
      </>}
    </div>
  </section></div>
}

type ListingDraft = { message: string; title: string; description: string; keepSourceMessage: boolean; type: 'Satılık' | 'Kiralık'; property: string; district: string; neighborhood: string; price: number; rooms: string; area: number; netArea?: number; floor: string; features: string[]; deed: string; loan: string; assessed: string; group: string; poster: string }

function ListingIntake({ groups, listings, prefill, onClose, onSave }: { groups: string[]; listings: Listing[]; prefill: (ExportMessage & { group: string }) | null; onClose: () => void; onSave: (draft: ListingDraft, mediaFiles: File[], separateFromMatch: boolean) => Promise<string | false> }) {
  const [message, setMessage] = useState('')
  const [group, setGroup] = useState(groups[0] ?? '')
  // Kaynak grup listesi boş bir ofiste danışman grup adını elle yazabilir.
  const [customGroup, setCustomGroup] = useState('')
  const effectiveGroup = groups.length ? group : customGroup.trim()
  const [poster, setPoster] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [keepSourceMessage, setKeepSourceMessage] = useState(false)
  const [type, setType] = useState<'Satılık' | 'Kiralık'>('Satılık')
  const [property, setProperty] = useState('Daire')
  const [district, setDistrict] = useState('')
  const [neighborhood, setNeighborhood] = useState('')
  const [price, setPrice] = useState('')
  const [rooms, setRooms] = useState('')
  const [area, setArea] = useState('')
  const [netArea, setNetArea] = useState('')
  const [floor, setFloor] = useState('')
  const [features, setFeatures] = useState('')
  const [deed, setDeed] = useState('')
  const [loan, setLoan] = useState('')
  const [assessed, setAssessed] = useState('')
  const [mediaFiles, setMediaFiles] = useState<File[]>([])
  const [separateFromMatch, setSeparateFromMatch] = useState(false)
  const [saving, setSaving] = useState(false)
  const [parsed, setParsed] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setSeparateFromMatch(false) }, [type, property, district, neighborhood, rooms, area])
  useEffect(() => {
    if (!prefill) return
    setMessage(prefill.text); setPoster(prefill.sender); setGroup(prefill.group); setParsed(false); setError(''); setDescription(''); setKeepSourceMessage(false); setMediaFiles([]); setSeparateFromMatch(false)
  }, [prefill?.id])
  const normalizeIdentity = (value: string) => value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').replace(/[^a-z0-9]/gu, '')
  const importedArea = Number(area)
  const possibleDuplicate = Number.isFinite(importedArea) && importedArea > 0
    ? listings.find((listing) => listing.type === type && normalizeIdentity(listing.property) === normalizeIdentity(property) && normalizeIdentity(listing.district) === normalizeIdentity(district) && normalizeIdentity(listing.neighborhood) === normalizeIdentity(neighborhood) && normalizeIdentity(listing.rooms) === normalizeIdentity(rooms) && Math.abs(listing.area - importedArea) / Math.max(listing.area, importedArea) <= 0.15)
    : undefined
  const suggestedDuplicate = prefill?.suggestedListingId ? listings.find((listing) => listing.id === prefill.suggestedListingId) : undefined
  const duplicateCandidate = suggestedDuplicate ?? possibleDuplicate
  const extract = () => {
    setError('')
    const text = message.trim()
    if (!text) { setError('Önce WhatsApp ilan mesajını yapıştırın.'); return }
    const priceMatch = text.match(/(?:fiyat|\btl\b|₺)?\s*[:\-]?\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(?:tl|₺|\btl\b)/iu) ?? text.match(/(?:fiyat)\s*[:\-]?\s*(\d[\d.\s,]*)/iu)
    const areaMatch = text.match(/(\d{2,4})\s*(?:m²|m2|metrekare)/iu)
    const grossAreaMatch = text.match(/(?:brüt|brut)\s*[:\-]?\s*(\d{2,4})\s*(?:m²|m2)?/iu)
    const netAreaMatch = text.match(/net\s*[:\-]?\s*(\d{2,4})\s*(?:m²|m2)?/iu)
    const roomMatch = text.match(/\b(\d+\s*\+\s*\d+)\b/u)
    const floorMatch = text.match(/(?:\b(\d{1,2})\s*\.\s*kat\b|\bzemin kat\b|\bbahçe katı\b|\b(?:yüksek )?giriş kat\b)/iu)
    const normalizedPrice = priceMatch?.[1]?.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')
    const numericPrice = normalizedPrice ? Number(normalizedPrice) : NaN
    if (Number.isFinite(numericPrice) && numericPrice > 0) setPrice(String(numericPrice))
    if (grossAreaMatch || areaMatch) setArea(grossAreaMatch?.[1] ?? areaMatch?.[1] ?? '')
    if (netAreaMatch) setNetArea(netAreaMatch[1])
    if (roomMatch) setRooms(roomMatch[1].replace(/\s/g, ''))
    if (floorMatch) setFloor(floorMatch[0].replace(/^\s+|\s+$/g, ''))
    const normalizedText = text.toLocaleLowerCase('tr-TR')
    const featureRules: Array<[RegExp, string]> = [[/deniz\s+manzara/iu, 'Deniz manzarası'], [/bahçe|bahceli/iu, 'Bahçeli'], [/otopark/iu, 'Otopark'], [/güvenlik|guvenlik/iu, 'Güvenlik'], [/eşyalı|esyali/iu, 'Eşyalı'], [/site\s+içinde|site\s+icerisinde/iu, 'Site içinde'], [/metroya?\s+(?:yakın|yakin|\d+\s*dk)/iu, 'Metroya yakın'], [/asansör|asansor/iu, 'Asansör'], [/havuz/iu, 'Havuz'], [/teras/iu, 'Teras']]
    setFeatures(Array.from(new Set(featureRules.filter(([pattern]) => pattern.test(normalizedText)).map(([, feature]) => feature))).join(', '))
    const deedMatch = text.match(/kat\s+mülkiyetli|kat\s+irtifaklı|hisseli\s+tapu|arsa\s+tapulu/iu)
    if (deedMatch) setDeed(deedMatch[0])
    if (/krediye\s+uygun\s+değil|kredi\s+çıkmaz|krediye\s+uygun\s+değildir/iu.test(normalizedText)) setLoan('Krediye uygun değil')
    else if (/krediye\s+uygun|kredi\s+çıkar|kredi\s+çıkar/iu.test(normalizedText)) setLoan('Krediye uygun')
    const assessedMatch = text.match(/(?:rayiç|rayic|emsal)\s*(?:bedeli?)?\s*[:\-]?\s*(\d[\d.\s,]*)/iu)
    if (assessedMatch) {
      const amount = Number(assessedMatch[1].trim().replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'))
      if (Number.isFinite(amount) && amount > 0) setAssessed(formatPrice(amount, 'Satılık'))
    }
    const rental = /kiralık|kiraya/u.test(text.toLocaleLowerCase('tr-TR'))
    setType(rental ? 'Kiralık' : 'Satılık')
    // İlçe ve mahalle tek aramada eşleşmeli: "Kağıthane Çağlayan" gibi bir
    // metinde ilçeyi bulan kısa ad, mahalleyi bulmayı engellememeli.
    const textLower = text.toLocaleLowerCase('tr-TR')
    const contains = (name: string) => name.length > 2 && textLower.includes(name.toLocaleLowerCase('tr-TR'))
    const neighborhoodMatch = [...listings.map((item) => item.neighborhood)].filter(Boolean).sort((a, b) => b.length - a.length).find(contains)
    const districtMatch = [...listings.map((item) => item.district)].filter(Boolean).sort((a, b) => b.length - a.length).find(contains)
    if (neighborhoodMatch) setNeighborhood(neighborhoodMatch)
    if (districtMatch) setDistrict(districtMatch)
    else if (neighborhoodMatch) {
      const owner = listings.find((item) => item.neighborhood === neighborhoodMatch)
      if (owner) setDistrict(owner.district)
    }
    const firstLine = text.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.length > 4 && !/\b(?:fiyat|tl|m²|m2|satılık|kiralık)\b/iu.test(line))
    if (firstLine) setTitle(firstLine.slice(0, 80))
    setParsed(true)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const amount = Number(price.replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'))
    const sqm = Number(area)
    if (!message.trim() || !district.trim() || !neighborhood.trim() || !rooms.trim() || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(sqm) || sqm <= 0 || !effectiveGroup || !poster.trim()) {
      setError('Mesaj, ilçe, mahalle, fiyat, oda, m², kaynak grup ve paylaşan kişi alanları gerekli.'); return
    }
    const net = Number(netArea)
    setSaving(true)
    try {
      const saved = await onSave({ message: message.trim(), title: title.trim(), description: description.trim(), keepSourceMessage, type, property, district: district.trim(), neighborhood: neighborhood.trim(), price: amount, rooms: rooms.trim(), area: sqm, netArea: Number.isFinite(net) && net > 0 ? net : undefined, floor: floor.trim(), features: features.split(',').map((item) => item.trim()).filter(Boolean), deed: deed.trim(), loan: loan.trim(), assessed: assessed.trim(), group: effectiveGroup, poster: poster.trim() }, mediaFiles, separateFromMatch)
      if (!saved) setError('Kayıt tamamlanmadı. Alanlarınızı korudum; bağlantıyı kontrol edip yeniden deneyin.')
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'İlan kaydedilemedi.') }
    finally { setSaving(false) }
  }
  return <div className="intake-backdrop" onClick={onClose}><section className="intake-modal" onClick={(event) => event.stopPropagation()}>
    <header className="intake-heading"><div><span className="intake-icon"><ClipboardPaste size={18} /></span><span><strong>WhatsApp mesajından ilan al</strong><small>Bir mesajı seçip yapıştırın; alanları kontrol edip portföye ekleyin.</small></span></div><button className="close-button" onClick={onClose} aria-label="Kapat"><X size={18} /></button></header>
    <form onSubmit={submit}>
      <label className="intake-field intake-message">İlan mesajı<textarea rows={5} value={message} onChange={(event) => { setMessage(event.target.value); setParsed(false) }} placeholder={'Örn. SATILIK 2+1\nKağıthane Çağlayan, 105 m², 5. kat\nFiyat: 4.850.000 TL'} /></label>
      <div className="intake-extract-row"><span>{parsed ? 'Metinden bulunan alanları kontrol edin; gerekirse düzeltin.' : 'İlçe, mahalle ve metrekare gibi alanlar mesajdan yakalanır.'}</span><button type="button" className="extract-button" onClick={extract}><Sparkles size={14} /> Alanları bul</button></div>
      <div className="intake-fields-grid">
        <label className="intake-field">İlan başlığı<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Başlık (isteğe bağlı)" /></label>
        <label className="intake-field">İlan türü<select value={type} onChange={(e) => setType(e.target.value as 'Satılık' | 'Kiralık')}><option>Satılık</option><option>Kiralık</option></select></label>
        <label className="intake-field">İlçe<input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="Örn. Kağıthane" /></label>
        <label className="intake-field">Mahalle<input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Örn. Çağlayan" /></label>
        <label className="intake-field">Fiyat (TL)<input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="4.850.000" /></label>
        <label className="intake-field">Oda<input value={rooms} onChange={(e) => setRooms(e.target.value)} placeholder="2+1" /></label>
        <label className="intake-field">Brüt alan (m²)<input inputMode="numeric" value={area} onChange={(e) => setArea(e.target.value)} placeholder="105" /></label>
        <label className="intake-field">Net alan (m²)<input inputMode="numeric" value={netArea} onChange={(e) => setNetArea(e.target.value)} placeholder="İsteğe bağlı" /></label>
        <label className="intake-field">Kat<input value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="Belirtilmemiş" /></label>
        <label className="intake-field">Tapu durumu<select value={deed} onChange={(e) => setDeed(e.target.value)}><option value="">Belirtilmemiş</option><option>Kat mülkiyetli</option><option>Kat irtifaklı</option><option>Hisseli tapu</option><option>Arsa tapulu</option></select></label>
        <label className="intake-field">Kredi durumu<select value={loan} onChange={(e) => setLoan(e.target.value)}><option value="">Belirtilmemiş</option><option>Krediye uygun</option><option>Krediye uygun değil</option></select></label>
        <label className="intake-field">Rayiç bedel<input value={assessed} onChange={(e) => setAssessed(e.target.value)} placeholder="İsteğe bağlı" /></label>
        <label className="intake-field">Özellikler<input value={features} onChange={(e) => setFeatures(e.target.value)} placeholder="Virgülle ayırın" /></label>
        <label className="intake-field intake-description">İlan açıklaması<input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="İsterseniz temizleyip özetleyin" /></label>
        <label className="intake-field">Kaynak grup{groups.length
          ? <select value={group} onChange={(e) => setGroup(e.target.value)}>{groups.map((name) => <option key={name}>{name}</option>)}</select>
          : <input value={customGroup} onChange={(e) => setCustomGroup(e.target.value)} placeholder="Örn. Bornova Emlak Ağı" />}</label>
        <label className="intake-field">Paylaşan kişi<input value={poster} onChange={(e) => setPoster(e.target.value)} placeholder="Örn. Ece Y." /></label>
      </div>
      {duplicateCandidate && <div className="duplicate-review"><div><strong>Benzer ilan bulundu: {duplicateCandidate.title}</strong><span>{duplicateCandidate.neighborhood}, {duplicateCandidate.district} · {duplicateCandidate.rooms} · {duplicateCandidate.area} m² · {formatPrice(duplicateCandidate.price, duplicateCandidate.type)}</span><small>{duplicateCandidate.groups.join(' · ')} kaynaklarında {duplicateCandidate.posts} paylaşım. Kaydetmeden önce mesajdaki fiyat ve özellikleri karşılaştırın.</small></div><div className="duplicate-review-actions"><button type="button" className={!separateFromMatch ? 'selected' : ''} onClick={() => setSeparateFromMatch(false)}>Mevcut ilana bağla</button><button type="button" className={separateFromMatch ? 'selected separate' : ''} onClick={() => setSeparateFromMatch(true)}>Ayrı ilan aç</button></div></div>}
      <label className="source-retention"><input type="checkbox" checked={keepSourceMessage} onChange={(event) => setKeepSourceMessage(event.target.checked)} /><span><strong>Tam kaynak mesajı ilan açıklamasında sakla</strong><small>İşaretlerseniz ofis üyeleri bu ham mesajı görebilir. Varsayılan olarak kaydedilmez.</small></span></label>
      <label className="intake-field intake-property">Emlak türü<select value={property} onChange={(e) => setProperty(e.target.value)}><option>Daire</option><option>Villa</option><option>Arsa</option><option>İşyeri</option></select></label>
      <div className="intake-media-field"><label className="intake-field">İlan fotoğrafı veya videosu<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" multiple onChange={(event) => { const selected = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; const next = [...mediaFiles, ...selected]; if (selected.some((file) => file.size > 20 * 1024 * 1024)) { setError('Her fotoğraf/video dosyası en fazla 20 MB olabilir.'); return } if (next.length > 8) { setError('Bir ilana en fazla 8 medya dosyası ekleyebilirsiniz.'); return } if (next.reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) { setError('Seçilen dosyaların toplamı 40 MB sınırını aşıyor.'); return } setError(''); setMediaFiles(next) }} /></label><small>JPG, PNG, WebP, MP4, MOV veya WebM · dosya başı en fazla 20 MB, toplam 40 MB</small>{mediaFiles.map((file, index) => <div className="selected-media-file" key={`${file.name}-${index}`}><span>{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" onClick={() => setMediaFiles((items) => items.filter((_, itemIndex) => itemIndex !== index))} aria-label={`${file.name} dosyasını çıkar`}><X size={13} /></button></div>)}</div>
      {error && <p className="intake-error">{error}</p>}
      <footer className="intake-footer"><span>İlan bu çalışma alanının portföyüne kaydedilir.</span><button className="intake-submit" type="submit" disabled={saving}><Check size={15} /> {saving ? 'Kaydediliyor…' : 'Portföye ekle'}</button></footer>
    </form>
  </section></div>
}

function GroupsView({ bridgeOnline, officeName, groupCount, sourceGroups, listings, onSelectGroup }: { bridgeOnline: boolean; officeName: string; groupCount: number; sourceGroups: string[]; listings: Listing[]; onSelectGroup: (group: string) => void }) {
  const [groupQuery, setGroupQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('Tümü')
  const listingCountByGroup = new Map(sourceGroups.map((name) => [name, listings.filter((listing) => listing.groups.includes(name)).length]))
  const groupsWithListings = sourceGroups.filter((name) => (listingCountByGroup.get(name) ?? 0) > 0).length
  const filteredGroups = sourceGroups.filter((name) => {
    const count = listingCountByGroup.get(name) ?? 0
    return name.toLocaleLowerCase('tr-TR').includes(groupQuery.toLocaleLowerCase('tr-TR')) &&
      (activeFilter === 'Tümü' || (activeFilter === 'Yeni ilan var' ? count > 0 : count === 0))
  })
  return <section className="groups-view">
    <div className="groups-summary"><div><span className="summary-icon"><MessageCircle size={19} /></span><div><strong>{groupCount} kaynak grup</strong><small>{officeName} çalışma alanının kaynakları</small></div></div><div className="groups-live"><span className="status-pulse" /> {bridgeOnline ? 'WhatsApp bağlı' : 'WhatsApp çevrimdışı'}</div></div>
    <div className="groups-toolbar"><div className="group-tabs">{['Tümü', 'Yeni ilan var', 'Sakin'].map((item) => <button key={item} className={activeFilter === item ? 'active' : ''} onClick={() => setActiveFilter(item)}>{item}{item === 'Yeni ilan var' && <span>{groupsWithListings}</span>}</button>)}</div><div className="group-search"><Search size={15} /><input value={groupQuery} onChange={(e) => setGroupQuery(e.target.value)} placeholder="Grup ara" /></div></div>
    <div className="group-list">{filteredGroups.map((name, index) => { const count = listingCountByGroup.get(name) ?? 0; const hasListings = count > 0; return <div className="group-row" key={name}><div className={`group-avatar group-color-${index % 5}`}><MessageCircle size={17} /></div><div className="group-name"><strong>{name}</strong></div><div className="group-activity"><span className={hasListings ? 'activity-dot new' : 'activity-dot'} />{hasListings ? 'Portföyde ilan var' : 'Henüz eşleşme yok'}</div><div className="group-listings"><strong>{count}</strong><small>ilan</small></div><button className="row-chevron" onClick={() => onSelectGroup(name)} aria-label={`${name} grubundaki ilanları gör`}><ChevronRight size={17} /></button></div> })}</div>
  </section>
}

const STATUS_LABELS: Record<NonNullable<Listing['status']>, string> = {
  active: 'Aktif',
  reserved: 'Rezerve',
  sold: 'Satıldı',
  rented: 'Kiralandı',
  withdrawn: 'Çekildi',
  archived: 'Arşivde',
}

function ListingDetail({ listing, onClose, saved, onSave, onAddMedia, onDeleteMedia, onUpdate, onStatusChange, onDelete }: {
  listing: Listing; onClose: () => void; saved: boolean; onSave: () => void
  onDeleteMedia: (mediaId: string) => void
  onAddMedia: (file: File) => Promise<ListingMedia>
  onUpdate: (patch: Partial<Listing>, status?: Listing['status']) => Promise<Listing>
  onStatusChange: (status: Listing['status']) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [tab, setTab] = useState<'detay' | 'gecmis'>('detay')
  const [activeMediaId, setActiveMediaId] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [mediaUploading, setMediaUploading] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [draft, setDraft] = useState({ title: listing.title, price: String(listing.price), rooms: listing.rooms, area: String(listing.area), netArea: listing.netArea ? String(listing.netArea) : '', floor: listing.floor ?? '', features: listing.features.join(', '), description: listing.description, deed: listing.deed ?? '', loan: listing.loan ?? '', assessed: listing.assessed ?? '' })
  const mediaItems = listing.media ?? []
  const activeMediaIndex = Math.max(0, mediaItems.findIndex((item) => item.id === activeMediaId))
  const activeMedia = mediaItems[activeMediaIndex]
  const status = listing.status ?? 'active'
  const addMedia = async (file: File) => {
    setMediaError('')
    setMediaUploading(true)
    try {
      const item = await onAddMedia(file)
      setActiveMediaId(item.id)
    } catch (cause) { setMediaError(cause instanceof Error ? cause.message : 'Medya eklenemedi.') }
    finally { setMediaUploading(false) }
  }
  const beginEdit = () => {
    setDraft({ title: listing.title, price: String(listing.price), rooms: listing.rooms, area: String(listing.area), netArea: listing.netArea ? String(listing.netArea) : '', floor: listing.floor ?? '', features: listing.features.join(', '), description: listing.description, deed: listing.deed ?? '', loan: listing.loan ?? '', assessed: listing.assessed ?? '' })
    setError(''); setEditing(true)
  }
  const saveEdit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await onUpdate({
        title: draft.title, price: Number(draft.price), rooms: draft.rooms, area: Number(draft.area),
        netArea: draft.netArea ? Number(draft.netArea) : undefined, floor: draft.floor,
        features: draft.features.split(',').map((item) => item.trim()).filter(Boolean),
        description: draft.description, deed: draft.deed, loan: draft.loan, assessed: draft.assessed,
      }, status)
      setEditing(false)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'İlan güncellenemedi.') }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop" onClick={onClose}><section className="detail-modal" onClick={(e) => e.stopPropagation()}>
    <div className="detail-topbar"><button className="back-button" onClick={onClose}><ArrowLeft size={16} /> Portföye dön</button><div><span className="listing-id">İLAN {listing.id}</span><span className={`status-pill status-${status}`}>{STATUS_LABELS[status]}</span><button className={`detail-save ${saved ? 'saved' : ''}`} onClick={onSave}><Heart size={15} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Kaydedildi' : 'Kaydet'}</button><button className="close-button" onClick={onClose} aria-label="Kapat"><X size={19} /></button></div></div>
    <div className="detail-layout"><div className="detail-main"><div className="detail-hero" style={{ backgroundImage: `url("${activeMedia?.type === 'image' ? activeMedia.url : listing.image}")` }}>{activeMedia?.type === 'video' ? <video className="detail-video" src={activeMedia.url} controls preload="metadata" /> : <div className="hero-shade" />}<span className="media-indicator"><span /> {activeMedia ? `${activeMedia.type === 'video' ? 'Video' : 'Fotoğraf'} · ${activeMediaIndex + 1} / ${mediaItems.length}` : listing.image ? 'Örnek görsel' : 'Medya belirtilmemiş'}</span>{!activeMedia && <div className="hero-play"><span><Home size={18} /></span><small>Portföy görseli</small></div>}<div className="hero-caption"><span>{listing.type}</span><span>{listing.property}</span></div></div>{mediaItems.length > 0 && <div className="media-gallery">{mediaItems.map((item) => <div className={`media-gallery-item ${item.id === activeMedia?.id ? 'active' : ''}`} key={item.id}><button className="media-gallery-select" onClick={() => setActiveMediaId(item.id)} aria-label={`${item.type === 'video' ? 'Videoyu' : 'Fotoğrafı'} göster: ${item.name}`}>{item.type === 'image' ? <img src={item.url} alt="İlan medyası" /> : <span className="media-video-label">▶ Video</span>}<small>{item.name}</small></button><button className="media-gallery-delete" onClick={() => onDeleteMedia(item.id)} aria-label={`${item.name} medyasını sil`}><X size={13} /></button></div>)}</div>}{editing && <form className="listing-edit-form" onSubmit={(event) => void saveEdit(event)}>
      <h3>İlanı düzenle</h3>
      <label className="intake-field">{mediaUploading ? 'Dosya yükleniyor…' : 'Fotoğraf veya video ekle'}<input type="file" disabled={mediaUploading || mediaItems.length >= 8} accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void addMedia(file) }} /></label>
      {mediaError && <p role="alert">{mediaError}</p>}
      <div className="intake-fields-grid">
        <label className="intake-field">Başlık<input required maxLength={400} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="intake-field">Fiyat (TL)<input required inputMode="numeric" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></label>
        <label className="intake-field">Oda<input required value={draft.rooms} onChange={(e) => setDraft({ ...draft, rooms: e.target.value })} /></label>
        <label className="intake-field">Brüt alan (m²)<input required inputMode="numeric" value={draft.area} onChange={(e) => setDraft({ ...draft, area: e.target.value })} /></label>
        <label className="intake-field">Net alan (m²)<input inputMode="numeric" value={draft.netArea} onChange={(e) => setDraft({ ...draft, netArea: e.target.value })} /></label>
        <label className="intake-field">Kat<input value={draft.floor} onChange={(e) => setDraft({ ...draft, floor: e.target.value })} /></label>
        <label className="intake-field">Tapu<select value={draft.deed} onChange={(e) => setDraft({ ...draft, deed: e.target.value })}><option value="">Belirtilmemiş</option><option>Kat mülkiyetli</option><option>Kat irtifaklı</option><option>Hisseli tapu</option><option>Arsa tapulu</option></select></label>
        <label className="intake-field">Kredi<select value={draft.loan} onChange={(e) => setDraft({ ...draft, loan: e.target.value })}><option value="">Belirtilmemiş</option><option>Krediye uygun</option><option>Krediye uygun değil</option></select></label>
        <label className="intake-field">Raiç bedeli<input value={draft.assessed} onChange={(e) => setDraft({ ...draft, assessed: e.target.value })} /></label>
        <label className="intake-field intake-description">Özellikler<input value={draft.features} onChange={(e) => setDraft({ ...draft, features: e.target.value })} placeholder="Virgülle ayırın" /></label>
        <label className="intake-field intake-description">Açıklama<textarea rows={3} maxLength={4000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
      </div>
      <p className="edit-hint">Emlak türü, konum ve ilan türü kimliğin parçasıdır; değiştirmek için yeni ilan açın.</p>
      {error && <p className="intake-error">{error}</p>}
      <div className="listing-edit-actions"><button type="button" onClick={() => setEditing(false)}>Vazgeç</button><button type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}</button></div>
    </form>}<div className="detail-content"><div className="detail-location"><MapPin size={14} /> {[listing.neighborhood, listing.district, listing.city].filter((value) => value && value !== 'Belirtilmemiş').join(', ') || 'Belirtilmemiş'}</div><h2>{listing.title}</h2><div className="detail-price-row"><strong>{formatPrice(listing.price, listing.type)}</strong><span><Clock3 size={13} /> Son görülme {listing.updated}</span></div><div className="detail-actions"><button onClick={beginEdit} disabled={editing}><Settings2 size={14} /> Düzenle</button><label className="status-control">Durum<select value={status} onChange={(event) => { setBusy(true); void onStatusChange(event.target.value as Listing['status']).then(() => setError('İlan durumu güncellendi')).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Durum değiştirilemedi.')).finally(() => setBusy(false)) }} disabled={busy}>{(Object.keys(STATUS_LABELS) as Array<NonNullable<Listing['status']>>).map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}</select></label>{confirmDelete ? <span className="delete-confirm"><span>İlan silinsin mi?</span><button className="danger" onClick={() => { setBusy(true); void onDelete().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'İlan silinemedi.')).finally(() => setBusy(false)) }} disabled={busy}>Evet, sil</button><button onClick={() => setConfirmDelete(false)}>Vazgeç</button></span> : <button className="danger-ghost" onClick={() => setConfirmDelete(true)} disabled={busy}><X size={14} /> İlanı sil</button>}</div><div className="detail-tabs"><button className={tab === 'detay' ? 'active' : ''} onClick={() => setTab('detay')}>İlan detayları</button><button className={tab === 'gecmis' ? 'active' : ''} onClick={() => setTab('gecmis')}>Paylaşım geçmişi <span>{listing.posts}</span></button></div>
      {tab === 'detay' ? <><div className="spec-grid"><Spec label="Oda sayısı" value={listing.rooms} /><Spec label="Brüt alan" value={listing.area > 0 ? `${listing.area} m²` : 'Belirtilmemiş'} /><Spec label="Net alan" value={listing.netArea ? `${listing.netArea} m²` : 'Belirtilmemiş'} /><Spec label="Bulunduğu kat" value={listing.floor ?? 'Belirtilmemiş'} /><Spec label="Bina yaşı" value={listing.buildingAge ?? 'Belirtilmemiş'} /><Spec label="Emlak türü" value={listing.property} /></div><div className="detail-section"><h3>İlan özellikleri</h3><div className="feature-list">{!listing.features.length && <span>Belirtilmemiş</span>}{listing.features.map((item) => <span key={item}><Check size={13} /> {item}</span>)}</div></div><div className="detail-section finance-grid"><div><span>Tapu durumu</span><strong>{listing.deed ?? 'Belirtilmemiş'}</strong></div><div><span>Kredi durumu</span><strong className={listing.loan === 'Krediye uygun' ? 'eligible' : ''}>{listing.loan ?? 'Belirtilmemiş'}</strong></div><div><span>Raiç bedeli</span><strong>{listing.assessed ?? 'Belirtilmemiş'}</strong></div></div><div className="detail-section"><h3>İlan açıklaması</h3><p className="description">{listing.description}</p></div></> : <div className="timeline">{listing.history.map((event, index) => <div className="timeline-item" key={`${event.date}-${event.group}`}><div className="timeline-marker">{index === 0 ? <Sparkles size={13} /> : <MessageCircle size={13} />}</div><div className="timeline-main"><div className="timeline-heading"><strong>{event.label}</strong><span>{event.date}</span></div><div className="timeline-meta"><span><MessageCircle size={12} /> {event.group}</span><span><Users size={12} /> {event.person}</span></div></div><strong className="timeline-price">{event.value}</strong></div>)}</div>}</div></div>
      <aside className="detail-side"><div className="side-card source-card"><div className="side-card-heading"><div><span className="side-icon"><Layers2 size={16} /></span><span><strong>Kaynak bilgisi</strong><small>Birleştirilen paylaşımlar</small></span></div><span className="source-count">{listing.posts}</span></div><div className="side-card-body"><div className="poster-row"><span className="poster-avatar">{listing.posterInitials}</span><span><small>Son paylaşan</small><strong>{listing.poster}</strong></span><span className="poster-online" /></div><div className="source-separator" /><small className="source-list-label">İLANIN PAYLAŞILDIĞI GRUPLAR</small>{listing.groups.map((group) => <div className="source-group-row" key={group}><span className="source-group-icon"><MessageCircle size={13} /></span><span><strong>{group}</strong><small>{listing.history.find((event) => event.group === group)?.date || 'Belirtilmemiş'}</small></span><Check size={14} className="source-check" /></div>)}</div><div className="merged-note"><Layers2 size={14} /><span>Tekrarlanan {listing.posts} paylaşım bu ilanda birleşti</span></div></div><div className="side-card quick-card"><span className="quick-label">GÜNCEL FİYAT</span><strong>{formatPrice(listing.price, listing.type)}</strong><span>Portföyde kayıtlı fiyat</span><button className="contact-button" onClick={() => navigator.clipboard?.writeText(`${listing.poster} · ${listing.groups[0]}`)}><MessageCircle size={15} /> Kaynağı kopyala</button></div><div className="side-tip"><Sparkles size={15} /><span>İlan bilgileri kaynak mesajlardan otomatik olarak derlenmiştir.</span></div></aside>
    </div>
  </section></div>
}

function Spec({ label, value }: { label: string; value: string }) { return <div className="spec-cell"><span>{label}</span><strong>{value}</strong></div> }

export default App
