import { Badge, Button, NavigationItem, Text } from '@oncesaid/ui'
import { ClawMark, Icon } from '../icons.jsx'

const folderIcons = {
  收件箱: 'inbox', inbox: 'inbox', 草稿箱: 'fileText', drafts: 'fileText',
  已发送: 'send', sent: 'send', 已删除: 'trash', trash: 'trash', 垃圾邮件: 'shieldX',
}

export function Sidebar({ settings, folders, folderId, onFolder, autoStatus, onAutoReply, onSettings }) {
  const demo = settings?.mode !== 'live'
  const accountName = demo ? '演示邮箱' : settings?.profile || '默认账户'
  const accountDescription = demo ? '先看看，再连接' : '本机 mail-cli 已连接'

  return (
    <div className="claw-sidebar">
      <div className="sidebar-drag" aria-hidden="true" />
      <div className="brand">
        <span className="brand-mark"><ClawMark size={28} /></span>
        <span className="brand-word">claw<span className="brand-light">mail</span><span className="brand-dot">.</span></span>
      </div>

      <Button
        variant="secondary"
        className="account-card"
        onClick={onSettings}
        aria-label={`连接设置：${accountName}`}
      >
        <span className="account-avatar" aria-hidden="true">{demo ? 'C' : accountName.slice(0, 1).toUpperCase()}</span>
        <span className="account-copy">
          <strong>{accountName}</strong>
          <small>{accountDescription}</small>
        </span>
        <Icon name="chevron" size={16} />
      </Button>

      <div className="nav-label">
        <span>邮箱</span>
        <Badge tone={demo ? 'neutral' : 'info'}>{demo ? 'DEMO' : 'LOCAL'}</Badge>
      </div>

      <nav className="folder-nav" aria-label="邮件文件夹">
        {folders.map(folder => (
          <NavigationItem
            key={folder.id}
            active={folder.id === folderId}
            icon={<Icon name={folderIcons[folder.name.toLowerCase()] || 'folder'} />}
            onClick={() => onFolder(folder.id)}
          >
            <span className="folder-name">{folder.name}</span>
            {folder.unread ? <Badge tone="info">{folder.unread}</Badge> : null}
          </NavigationItem>
        ))}
      </nav>

      <div className="sidebar-note" aria-hidden="true">
        <span className="note-decoration">✳</span>
        <p>少一点纷扰，<br />多一点专注。</p>
        <span>MAKE ROOM FOR WHAT MATTERS</span>
      </div>

      <div className="sidebar-footer">
        <NavigationItem icon={<Icon name="reply" />} onClick={onAutoReply}>
          <span>自动回复</span>
          <Badge tone={autoStatus?.running ? 'success' : 'neutral'}>{autoStatus?.running ? '已开启' : '关闭'}</Badge>
        </NavigationItem>
        <NavigationItem icon={<Icon name="settings" />} onClick={onSettings}>
          <span>邮箱连接设置</span>
        </NavigationItem>
        <div className="local-status">
          <span className={`status-dot ${demo ? '' : 'live'}`} aria-hidden="true" />
          <Text size="sm" tone="muted">{demo ? '本地演示模式' : '通过 mail-cli 连接'}</Text>
          <Text size="sm" tone="muted">v0.2</Text>
        </div>
      </div>
    </div>
  )
}
