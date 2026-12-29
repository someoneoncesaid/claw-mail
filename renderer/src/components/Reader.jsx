import { Alert, Avatar, Button, SegmentedControl } from '@oncesaid/ui'
import { Icon } from '../icons.jsx'
import { EmptyState } from './layout.jsx'
import { emailAddress, formatDate, plainText, safeEmailHtml, sender } from '../mail-html.js'

export function Reader({
  detail, detailLoading, detailError, format, onFormat,
  onMarkRead, marking, onSaveAttachment,
}) {
  if (!detail) {
    return (
      <section className="reader-pane" aria-label="邮件内容">
        <div className="reader-empty-wrap">
          {detailError ? (
            <Alert tone="danger" className="reader-alert" title="无法打开这封邮件">{detailError}</Alert>
          ) : (
            <EmptyState title={detailLoading ? '正在加载…' : '选择一封邮件'} />
          )}
        </div>
      </section>
    )
  }

  const text = detail.text || (detail.html ? plainText(detail.html) : '') || '这封邮件没有可显示的正文。'
  const showHtml = format === 'html' && detail.html

  return (
    <section className="reader-pane" aria-label="邮件内容">
      <div className="reader-layout">
        <div className="reader-toolbar">
          <div className="reader-toolbar-start">
            {detail.html ? (
              <SegmentedControl
                aria-label="正文格式"
                options={[{ value: 'html', label: '排版' }, { value: 'text', label: '纯文本' }]}
                value={format}
                onValueChange={onFormat}
              />
            ) : null}
          </div>
          <Button variant="secondary" onClick={onMarkRead} disabled={marking}>
            <Icon name={detail.read ? 'mail' : 'check'} size={16} />
            {detail.read ? '标为未读' : '标为已读'}
          </Button>
        </div>

        <header className="reader-header">
          <h2 className="reader-subject">{detail.subject}</h2>
          <div className="sender-row">
            <Avatar aria-hidden="true" fallback={sender(detail.from).slice(0, 1).toUpperCase()} />
            <div className="sender-info">
              <div className="sender-line">
                <strong>{sender(detail.from)}</strong>
                <span>&lt;{emailAddress(detail.from)}&gt;</span>
              </div>
              <div className="recipient-line">
                发送至 {detail.to || '未知收件人'}{detail.cc ? ` · 抄送 ${detail.cc}` : ''}
              </div>
            </div>
            <time className="sent-date" title={detail.date}>{formatDate(detail.date, true)}</time>
          </div>
        </header>

        <div className="reader-body">
          {showHtml ? (
            <iframe
              className="message-body"
              title="邮件 HTML 正文"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={safeEmailHtml(detail.html)}
            />
          ) : (
            <pre className="text-body">{text}</pre>
          )}
        </div>

        {detail.attachments?.length ? (
          <div className="attachments" aria-label="附件">
            {detail.attachments.map(attachment => (
              <Button
                key={attachment.id}
                variant="secondary"
                size="sm"
                title="保存附件"
                onClick={() => onSaveAttachment(attachment.id)}
              >
                <Icon name="file" size={16} />
                {attachment.name}
                <Icon name="download" size={16} />
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  )
}
