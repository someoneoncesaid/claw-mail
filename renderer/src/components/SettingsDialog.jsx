import { useEffect, useState } from 'react'
import { Button, Dialog, Inline, Input, Select, Text } from '@oncesaid/ui'
import { requireApi } from '../api.js'
import { toast } from '../toast.jsx'

export function SettingsDialog({ open, onOpenChange, settings, onConnected }) {
  const [mode, setMode] = useState('live')
  const [profile, setProfile] = useState('')
  const [cliPath, setCliPath] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setMode('live')
    setProfile(settings?.profile || '')
    setCliPath(settings?.cliPath || '')
    setError('')
    setBusy(false)
  }, [open, settings])

  async function pickCli() {
    try {
      const picked = await requireApi().pickCli()
      if (picked) setCliPath(picked)
    } catch (e) {
      toast(e.message)
    }
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await requireApi().saveConnection({ mode, profile: profile.trim(), cliPath: cliPath.trim() })
      onConnected(result)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next && busy) return
        onOpenChange(next)
      }}
      title="连接你的邮件空间"
      description="使用本机已登录的 mail-cli，开始阅读真实邮件。"
      closeLabel="关闭连接设置"
      footer={
        <Inline justify="between" className="dialog-actions">
          <Text size="sm" tone="muted">让重要的消息，找到你。</Text>
          <Button type="submit" form="settings-form" disabled={busy}>
            {busy ? '正在验证连接…' : mode === 'demo' ? '进入演示' : '连接邮箱'}
          </Button>
        </Inline>
      }
    >
      <form id="settings-form" onSubmit={submit}>
        <Select
          label="工作模式"
          options={[
            { value: 'live', label: '真实邮箱 · 本机 mail-cli' },
            { value: 'demo', label: '演示邮箱 · 示例邮件' },
          ]}
          value={mode}
          onValueChange={setMode}
          disabled={busy}
        />

        {mode === 'live' ? (
          <>
            <Input
              label="Profile（可选）"
              placeholder="留空使用 CLI 默认账户"
              maxLength={128}
              value={profile}
              onValueChange={setProfile}
              disabled={busy}
            />
            <div className="path-field">
              <Input
                label="mail-cli 路径（可选）"
                placeholder="自动查找本机安装"
                maxLength={4096}
                value={cliPath}
                onValueChange={setCliPath}
                disabled={busy}
              />
              <Button type="button" variant="secondary" onClick={pickCli} disabled={busy}>
                选择
              </Button>
            </div>
            <div className="setup-note">
              <strong>首次连接前</strong>
              <p>请先在终端配置 API Key 并完成登录：</p>
              <code>mail-cli auth apikey set &lt;你的 Key&gt;<br />mail-cli auth login --user 你的邮箱</code>
              <p>如使用命名 profile，登录时也需加 <code>--profile 名称</code>。应用只保存路径与 profile，凭据由 CLI 管理。</p>
            </div>
          </>
        ) : null}

        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Dialog>
  )
}
