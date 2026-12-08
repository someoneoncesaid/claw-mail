import { Button, EmptyState, Panel, SegmentedControl, Text } from '@oncesaid/ui'
import { Icon } from '../icons.jsx'
import { emailAddress, formatDate, plainText, safeEmailHtml, sender } from '../mail-html.js'

export function Reader({
  detail, detailLoading, detailError, folderName, format, onFormat,
  onMarkRead, marking, onSaveAttachment,
}) {
  if (!detail) {
    return (
      <Panel className="reader-panel">
        <div className="reader-empty-wrap">
          <EmptyState
            title={detailError ? '这封邮件暂时无法打开' : detailLoading ? '正在打开邮件' : '给阅读留一点空间'}
            description={detailError || (detailLoading ? '稍等，正在读取正文…' : '选择一封邮件，从这里开始。')}
          />
        </div>
      </Panel>
    )
  }

  const text = detail.text || (detail.html ? plainText(detail.html) : '') || '这封邮件没有可显示的正文。'
  const showHtml = format === 'html' && detail.html

  return (
    <Panel className="reader-panel">
      <div className="reader-layout">
        <div className="reader-toolbar">
          <div className="reader-breadcrumb">
            <Text size="sm" tone="muted">{folderName}</Text>
            <Icon name="chevron" size={12} />
            <Text size="sm">邮件详情</Text>
          </div>
          <Button variant="secondary" size="sm" onClick={onMarkRead} disabled={marking}>
            <Icon name={detail.read ? 'mail' : 'check'} size={16} />
            标为{detail.read ? '未读' : '已读'}
          </Button>
        </div>

        <div className="reader-header">
          <h2 className="reader-subject">{detail.subject}</h2>
          <div className="sender-row">
            <span className="sender-avatar" aria-hidden="true">
              {sender(detail.from).slice(0, 1).toUpperCase()}
            </span>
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
        </div>

        <div className="reader-options">
          <Text size="sm" tone="muted" title="远程图片与脚本已屏蔽">安全阅读模式</Text>
          {detail.html ? (
            <SegmentedControl
              aria-label="正文格式"
              options={[{ value: 'html', label: '排版' }, { value: 'text', label: '纯文本' }]}
              value={format}
              onValueChange={onFormat}
            />
          ) : null}
        </div>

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
    </Panel>
  )
}
