import { Avatar, Button, ThemeSwitch } from '@oncesaid/ui'
import { ClawMark, Icon } from '../icons.jsx'
import { Badge, NavigationItem, Text } from './layout.jsx'

const folderIcons = {
  收件箱: 'inbox', inbox: 'inbox', 草稿箱: 'fileText', drafts: 'fileText',
  已发送: 'send', sent: 'send', 已删除: 'trash', trash: 'trash', 垃圾邮件: 'shieldX',
}

export function Sidebar({ settings, folders, folderId, onFolder, autoStatus, onAutoReply, onSettings, themeMode, onThemeMode }) {
  const demo = settings?.mode !== 'live'
  const accountName = demo ? '演示邮箱' : settings?.profile || '默认账户'
  const accountMeta = demo ? '演示模式' : 'mail-cli'

  return (
    <div className="claw-sidebar">
      <div className="brand">
        <span className="brand-mark"><ClawMark size={22} /></span>
        <span className="brand-word" data-theme-part="text">
          clawmail<span className="brand-dot">.</span>
        </span>
      </div>

      <Button
        variant="secondary"
        className="account-card"
        onClick={onSettings}
        aria-label={`连接设置：${accountName}`}
      >
        <Avatar aria-hidden="true" fallback={demo ? 'C' : accountName.slice(0, 1).toUpperCase()} />
        <span className="account-copy" data-theme-part="text">
          <strong>{accountName}</strong>
          <small>{accountMeta}</small>
        </span>
        <Icon name="chevron" size={16} />
      </Button>

      <nav className="folder-nav" aria-label="邮件文件夹">
        {folders.map(folder => (
          <NavigationItem
            key={folder.id}
            active={folder.id === folderId}
            aria-label={folder.name}
            icon={<Icon name={folderIcons[folder.name.toLowerCase()] || 'folder'} />}
            onClick={() => onFolder(folder.id)}
          >
            <span className="folder-name" data-theme-part="text">{folder.name}</span>
            {folder.unread ? <Badge tone="info" className="folder-count">{folder.unread}</Badge> : null}
          </NavigationItem>
        ))}
      </nav>

      <footer className="sidebar-footer">
        <NavigationItem aria-label="自动回复" icon={<Icon name="reply" />} onClick={onAutoReply}>
          <span data-theme-part="text">自动回复</span>
          <Badge tone={autoStatus?.running ? 'success' : 'neutral'}>
            {autoStatus?.running ? '已开启' : '关闭'}
          </Badge>
        </NavigationItem>
        <NavigationItem aria-label="邮箱连接设置" icon={<Icon name="settings" />} onClick={onSettings}>
          <span data-theme-part="text">邮箱连接设置</span>
        </NavigationItem>
        <div className="theme-row">
          <Text size="sm" tone="muted">外观</Text>
          <ThemeSwitch
            value={themeMode}
            onValueChange={onThemeMode}
            showLabels={false}
            revealOnChange
            aria-label="外观模式"
          />
        </div>
      </footer>
    </div>
  )
}
