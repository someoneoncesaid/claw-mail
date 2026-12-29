import { useEffect, useState } from 'react'
import { Alert, Button, Dialog, Input, Select, Switch, Textarea } from '@oncesaid/ui'
import { requireApi } from '../api.js'
import { Inline } from './layout.jsx'
import { toast } from '../toast.jsx'

const logLabels = {
  sent: '已回复', failed: '发送失败', skipped: '已跳过',
  uncertain: '结果待确认', sending: '发送中 / 待确认',
}

function checkSummary(run) {
  if (!run) return ''
  const reasons = [
    ['duplicate', '已处理 / 去重'], ['beforeEnable', '启用前'], ['skipped', '规则跳过'],
    ['invalidDate', '时间不明'], ['failed', '发送未完成'],
  ].filter(([key]) => run[key]).map(([key, label]) => `${label} ${run[key]} 封`)
  return `检查 ${run.scanned} 封，已回复 ${run.sent} 封${reasons.length ? `；${reasons.join('，')}` : ''}`
}

const emptyValues = { enabled: false, selfEmail: '', folderId: '', intervalSeconds: 60, subject: '', body: '', template: '' }

const previewCsp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">'

function withPreviewCsp(html) {
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, tag => `${tag}${previewCsp}`)
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, tag => `${tag}<head>${previewCsp}</head>`)
  return `<!doctype html><html><head><meta charset="utf-8">${previewCsp}</head><body>${html}</body></html>`
}

export function AutoReplyDialog({ open, onOpenChange, status, onStatus, onRefreshStatus }) {
  const [values, setValues] = useState(emptyValues)
  const [folderOptions, setFolderOptions] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')

  const set = (key, value) => setValues(current => ({ ...current, [key]: value }))

  useEffect(() => {
    if (!open) return
    let cancelled = false
    ;(async () => {
      try {
        const [statusResult, folderList] = await Promise.all([requireApi().getAutoReply(), requireApi().folders()])
        if (cancelled) return
        onStatus(statusResult)
        const inbox = folderList.filter(folder => /^(?:收件箱|inbox)$/i.test(folder.name))
        const usable = inbox.length ? inbox : folderList
        const config = statusResult.config
        setFolderOptions(usable.map(folder => ({ value: folder.id, label: folder.name })))
        setValues({
          enabled: !!config.enabled,
          selfEmail: config.selfEmail || '',
          folderId: usable.some(folder => folder.id === config.folderId) ? config.folderId : usable[0]?.id || '',
          intervalSeconds: config.intervalSeconds || 60,
          subject: config.subject || '',
          body: config.body || '',
          template: config.template || '',
        })
        setError('')
        setBusy(false)
      } catch (e) {
        if (!cancelled) setError(e.message)
      }
    })()
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const html = await requireApi().previewAutoReply({ subject: values.subject, body: values.body, template: values.template })
        if (cancelled) return
        setPreview(withPreviewCsp(html))
      } catch (e) {
        if (!cancelled) setError(e.message)
      }
    }, 200)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [open, values.subject, values.body, values.template])

  useEffect(() => {
    if (open) onRefreshStatus()
  }, [open])

  async function run(action, message) {
    setBusy(true)
    setError('')
    try {
      const next = await action()
      if (next) onStatus(next)
      const text = typeof message === 'function' ? message(next) : message
      if (text) toast(text)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const running = !!status?.running
  const demo = !!status?.demo
  const runtimeStatus = status?.lastError
    ? `检查失败：${status.lastError}`
    : running
      ? status.busy
        ? '正在处理…'
        : status.lastRun
          ? checkSummary(status.lastRun)
          : `已开启${demo ? ' · 演示模式' : ''}`
      : '未开启'

  async function save(event) {
    event.preventDefault()
    await run(
      () => requireApi().saveAutoReply(values),
      values.enabled
        ? demo ? '演示自动回复已开启，不会发送真实邮件。' : '自动回复已开启，将处理之后收到的新邮件。'
        : '自动回复设置已保存。',
    )
  }

  return (
    <div className="auto-scope">
      <Dialog
        open={open}
        onOpenChange={next => {
          if (!next && busy) return
          onOpenChange(next)
        }}
        title="自动回复"
        closeLabel="关闭自动回复设置"
        footer={
          <Inline>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !running}
              onClick={() => run(async () => {
                const next = await requireApi().stopAutoReply()
                set('enabled', false)
                return next
              }, '自动回复已关闭。')}
            >
              立即关闭
            </Button>
            <Button
              type="submit"
              form="auto-reply-form"
              disabled={busy}
              data-agent-confirm={values.enabled ? '开启后会自动回复之后收到的新邮件' : undefined}
            >
              {busy ? '正在处理…' : values.enabled ? '保存并开启' : '保存设置'}
            </Button>
          </Inline>
        }
      >
        <form id="auto-reply-form" onSubmit={save}>
          <div className="auto-columns">
            <div className="auto-fields">
              <Switch
                label="开启自动回复"
                description={demo ? '演示模式，仅模拟发送' : '开启后自动发送邮件'}
                checked={values.enabled}
                onCheckedChange={checked => set('enabled', checked)}
                disabled={busy}
              />
              <Input
                type="email"
                label="当前邮箱地址"
                placeholder="your-agent@claw.163.com"
                maxLength={254}
                value={values.selfEmail}
                onValueChange={value => set('selfEmail', value)}
                disabled={busy}
              />
              <div className="auto-pair">
                <Select
                  label="监听文件夹"
                  options={folderOptions}
                  value={values.folderId || null}
                  onValueChange={value => set('folderId', value || '')}
                  disabled={busy}
                />
                <Select
                  label="检查间隔"
                  options={[
                    { value: '30', label: '每 30 秒' },
                    { value: '60', label: '每 1 分钟' },
                    { value: '120', label: '每 2 分钟' },
                    { value: '300', label: '每 5 分钟' },
                  ]}
                  value={String(values.intervalSeconds)}
                  onValueChange={value => set('intervalSeconds', Number(value))}
                  disabled={busy}
                />
              </div>
              <Input
                label="回复主题"
                maxLength={200}
                required
                value={values.subject}
                onValueChange={value => set('subject', value)}
                disabled={busy}
              />
              <Textarea
                label="回复正文"
                description="纯文本，按空行分段并自动转义"
                rows={7}
                maxLength={10000}
                required
                value={values.body}
                onValueChange={value => set('body', value)}
                disabled={busy}
              />
              <Textarea
                label="邮件 HTML 模板"
                description="可用占位符：{{subject}} 主题、{{body}} 正文"
                rows={9}
                maxLength={20000}
                required
                value={values.template}
                onValueChange={value => set('template', value)}
                disabled={busy}
              />
              <p className="auto-help">主题前自动加「[自动回复]」。自动邮件、订阅、退信和自己的邮件会跳过；同一发件人或回复地址 24 小时内最多回复一次。</p>
              <p className="auto-help">应用运行时生效，完全退出后停止。每轮最多检查最近 500 封、回复 10 封。</p>
            </div>

            <div className="auto-preview-pane">
              <div className="auto-preview-label">邮件预览</div>
              <iframe
                className="auto-preview"
                sandbox=""
                referrerPolicy="no-referrer"
                title="自动回复模板预览"
                srcDoc={preview}
              />
            </div>
          </div>

          <section className="auto-history" aria-label="自动回复记录">
            <div className="auto-history-heading">
              <span>{runtimeStatus}</span>
              <Inline>
                {demo ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy || !running || status?.busy}
                    onClick={() => run(() => requireApi().simulateIncoming(), '演示来信已处理，可在「已发送」查看确认邮件。')}
                  >
                    模拟一封新来信
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  title="检查新邮件，并重试明确未发出的失败邮件；不会重发已发送或送达结果不明的邮件"
                  disabled={busy || !running || status?.busy}
                  onClick={() => run(() => requireApi().checkAutoReply(), next => checkSummary(next?.lastRun) || '自动回复未开启。')}
                >
                  立即检查
                </Button>
              </Inline>
            </div>
            <div className="auto-logs" aria-live="polite">
              {status?.logs?.length ? status.logs.map(log => (
                <div key={`${log.at}-${log.to}-${log.subject}`} className={`auto-log ${log.status}`}>
                  <strong>{log.status === 'sent' && demo ? '演示已回复' : logLabels[log.status] || log.status}</strong>
                  <span className="log-recipient">{log.to || '未知发件人'}<br />{new Date(log.at).toLocaleTimeString('zh-CN')}</span>
                  <div>{log.subject}<br /><span>{log.reason}</span></div>
                </div>
              )) : (
                <p className="auto-no-logs">暂无记录</p>
              )}
            </div>
          </section>

          {error ? <Alert tone="danger" className="form-error" title={error} /> : null}
        </form>
      </Dialog>
    </div>
  )
}
