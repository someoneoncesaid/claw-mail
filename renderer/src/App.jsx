import { useEffect, useRef, useState } from 'react'
import { ThemeRoot } from '@oncesaid/ui'
import { ScreenShell } from '@oncesaid/filter-bar'
import { requireApi } from './api.js'
import { Sidebar } from './components/Sidebar.jsx'
import { TopBar } from './components/TopBar.jsx'
import { MailPanel } from './components/MailPanel.jsx'
import { Reader } from './components/Reader.jsx'
import { SettingsDialog } from './components/SettingsDialog.jsx'
import { AutoReplyDialog } from './components/AutoReplyDialog.jsx'
import { Toasts, toast } from './toast.jsx'

const PAGE_SIZE = 30
const THEME_KEY = 'claw-mail-theme'
const SIDEBAR_KEY = 'claw-mail-sidebar'

function readStored(key) {
  try { return localStorage.getItem(key) } catch { return null }
}

function writeStored(key, value) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage is best-effort; the current session still keeps its state.
  }
}

export function App() {
  const [settings, setSettings] = useState(null)
  const [folders, setFolders] = useState([])
  const [folderId, setFolderId] = useState('')
  const [messages, setMessages] = useState([])
  const [detail, setDetail] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [searchText, setSearchText] = useState('')
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [syncedAt, setSyncedAt] = useState('')
  const [listError, setListError] = useState('')
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [format, setFormat] = useState('html')
  const [marking, setMarking] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [autoOpen, setAutoOpen] = useState(false)
  const [autoStatus, setAutoStatus] = useState(null)
  const [collapsed, setCollapsed] = useState(() => readStored(SIDEBAR_KEY) === '1')
  const [themeMode, setThemeMode] = useState(() => {
    const stored = readStored(THEME_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  })
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)

  const listVersion = useRef(0)
  const detailVersion = useRef(0)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = event => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  function toggleSidebar() {
    setCollapsed(current => {
      const next = !current
      writeStored(SIDEBAR_KEY, next ? '1' : '0')
      return next
    })
  }

  function changeTheme(next) {
    setThemeMode(next)
    writeStored(THEME_KEY, next === 'system' ? null : next)
  }

  async function openMessage(id, folder = folderId) {
    const version = ++detailVersion.current
    setSelectedId(id)
    setDetail(null)
    setDetailError('')
    setDetailLoading(true)
    try {
      const result = await requireApi().detail({ id, folderId: folder })
      if (version !== detailVersion.current) return
      setDetail(result)
      setFormat(result.html ? 'html' : 'text')
      setDetailLoading(false)
    } catch (e) {
      if (version !== detailVersion.current) return
      setDetailError(e.message)
      setDetailLoading(false)
    }
  }

  async function loadMessages({ folder = folderId, keyword: query = keyword, unread = unreadOnly, offset: nextOffset = offset, preserve = false } = {}) {
    const version = ++listVersion.current
    ++detailVersion.current
    const previousId = preserve ? selectedId : ''
    setBusy(true)
    setListError('')
    setDetail(null)
    setSelectedId('')
    setMessages([])
    setHasMore(false)
    setTruncated(false)
    if (!folder) {
      setBusy(false)
      return
    }
    try {
      const result = await requireApi().messages({ folderId: folder, keyword: query, unread, offset: nextOffset })
      if (version !== listVersion.current) return
      setMessages(result.items)
      setHasMore(result.hasMore)
      setTruncated(result.truncated)
      setSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))
      setBusy(false)
      const selected = result.items.find(message => message.id === previousId) || result.items[0]
      if (selected) await openMessage(selected.id, folder)
    } catch (e) {
      if (version !== listVersion.current) return
      setListError(e.message)
      setBusy(false)
    }
  }

  async function refresh() {
    if (busy) return
    try {
      const nextFolders = await requireApi().folders()
      let active = folderId
      if (!nextFolders.some(folder => folder.id === active)) {
        active = nextFolders[0]?.id || ''
        setFolderId(active)
        setOffset(0)
      }
      setFolders(nextFolders)
      await loadMessages({ folder: active, preserve: true })
    } catch (e) {
      toast(e.message)
    }
  }

  function chooseFolder(id) {
    if (id === folderId) return
    setFolderId(id)
    setOffset(0)
    setKeyword('')
    setSearchText('')
    loadMessages({ folder: id, keyword: '', offset: 0 })
  }

  function changeFilter(unread) {
    if (unread === unreadOnly) return
    setUnreadOnly(unread)
    setOffset(0)
    loadMessages({ unread, offset: 0 })
  }

  function submitSearch() {
    const query = searchText.trim()
    setKeyword(query)
    setOffset(0)
    loadMessages({ keyword: query, offset: 0 })
  }

  function clearSearch() {
    setSearchText('')
    setKeyword('')
    setOffset(0)
    loadMessages({ keyword: '', offset: 0 })
  }

  function openPage(page) {
    const nextOffset = Math.max(0, (page - 1) * PAGE_SIZE)
    setOffset(nextOffset)
    loadMessages({ offset: nextOffset })
  }

  async function markRead() {
    if (!detail || marking) return
    const target = detail
    const read = !target.read
    setMarking(true)
    try {
      await requireApi().mark({ id: target.id, folderId, read })
      setDetail(current => current && current.id === target.id ? { ...current, read } : current)
      setMessages(current => current.map(message => message.id === target.id ? { ...message, read } : message))
      setFolders(current => current.map(folder => folder.id === folderId
        ? { ...folder, unread: Math.max(0, folder.unread + (read ? -1 : 1)) }
        : folder))
      toast(settings?.mode === 'demo' ? '演示状态已更新，仅在本次会话生效。' : `已标记为${read ? '已读' : '未读'}`)
      if (unreadOnly && read) await loadMessages({ unread: true })
    } catch (e) {
      toast(e.message)
    } finally {
      setMarking(false)
    }
  }

  async function saveAttachment(partId) {
    if (!detail) return
    try {
      const saved = await requireApi().saveAttachment({ id: detail.id, folderId, partId })
      if (saved) toast('附件已保存。')
    } catch (e) {
      toast(e.message)
    }
  }

  async function refreshAutoStatus() {
    try {
      const next = await requireApi().getAutoReply()
      setAutoStatus(next)
      return next
    } catch {
      return null
    }
  }

  function handleConnected(result) {
    setSettings(result.settings)
    setFolders(result.folders)
    const first = result.folders[0]?.id || ''
    setFolderId(first)
    setOffset(0)
    setKeyword('')
    setSearchText('')
    setUnreadOnly(false)
    setSettingsOpen(false)
    loadMessages({ folder: first, keyword: '', unread: false, offset: 0 })
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [connection, folderList] = await Promise.all([
          requireApi().getConnection(),
          requireApi().folders(),
        ])
        if (cancelled) return
        setSettings(connection)
        setFolders(folderList)
        const first = folderList[0]?.id || ''
        setFolderId(first)
        await loadMessages({ folder: first })
      } catch (e) {
        if (!cancelled) setListError(e.message)
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    refreshAutoStatus()
    const timer = setInterval(refreshAutoStatus, 5000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    function onKeyDown(event) {
      if (settingsOpen || autoOpen) return
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        document.getElementById('search')?.focus()
      }
      if (mod && event.key.toLowerCase() === 'r') {
        event.preventDefault()
        if (!busy) refresh()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [settingsOpen, autoOpen, busy, folderId, keyword, unreadOnly, offset, syncedAt])

  const activeFolder = folders.find(folder => folder.id === folderId)
  const unreadCount = activeFolder?.unread || 0
  const appearance = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode

  return (
    <ThemeRoot tone="white" appearance={appearance} className="claw-app">
      <ScreenShell
        title={activeFolder?.name || '邮箱'}
        description={`${unreadCount} 封未读${syncedAt ? ` · 更新于 ${syncedAt}` : ''}`}
        collapsed={collapsed}
        onToggle={toggleSidebar}
        navigation={
          <Sidebar
            settings={settings}
            folders={folders}
            folderId={folderId}
            onFolder={chooseFolder}
            autoStatus={autoStatus}
            onAutoReply={() => setAutoOpen(true)}
            onSettings={() => setSettingsOpen(true)}
            themeMode={themeMode}
            onThemeMode={changeTheme}
          />
        }
        actions={
          <TopBar
            searchText={searchText}
            onSearchText={setSearchText}
            onSearch={submitSearch}
            onClearSearch={clearSearch}
            onRefresh={refresh}
            busy={busy}
          />
        }
      >
        <div className="mail-split">
          <MailPanel
            messages={messages}
            selectedId={selectedId}
            unreadOnly={unreadOnly}
            keyword={keyword}
            truncated={truncated}
            loading={busy}
            error={listError}
            offset={offset}
            hasMore={hasMore}
            onFilter={changeFilter}
            onSelect={id => openMessage(id)}
            onRetry={refresh}
            onPage={openPage}
          />
          <Reader
            detail={detail}
            detailLoading={detailLoading}
            detailError={detailError}
            format={format}
            onFormat={setFormat}
            onMarkRead={markRead}
            marking={marking}
            onSaveAttachment={saveAttachment}
          />
        </div>
      </ScreenShell>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onConnected={handleConnected}
      />
      <AutoReplyDialog
        open={autoOpen}
        onOpenChange={setAutoOpen}
        status={autoStatus}
        onStatus={setAutoStatus}
        onRefreshStatus={refreshAutoStatus}
      />
      <Toasts />
    </ThemeRoot>
  )
}
