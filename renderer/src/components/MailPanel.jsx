import {
  Alert,
  Button,
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  ScrollArea,
  SegmentedControl,
} from '@oncesaid/ui'
import { EmptyState, Text } from './layout.jsx'
import { formatDate, sender } from '../mail-html.js'

const PAGE_SIZE = 30

export function MailPanel({
  messages, selectedId, unreadOnly, keyword, truncated,
  loading, error, offset, hasMore, onFilter, onSelect, onRetry, onPage,
}) {
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, currentPage + (hasMore ? 1 : 0))
  const range = messages.length ? `第 ${offset + 1}–${offset + messages.length} 封` : '0 封邮件'

  return (
    <section className="list-pane" aria-label="邮件列表">
      <div className="list-head">
        <SegmentedControl
          aria-label="筛选邮件"
          options={[
            { value: 'all', label: '全部' },
            { value: 'unread', label: '未读' },
          ]}
          value={unreadOnly ? 'unread' : 'all'}
          onValueChange={value => onFilter(value === 'unread')}
        />
      </div>

      {truncated ? (
        <Alert tone="warning" className="list-alert" title="仅显示前 500 条匹配结果">
          请缩小关键词范围。
        </Alert>
      ) : null}

      <ScrollArea className="mail-scroll" viewportLabel="邮件列表">
        {error ? (
          <div className="list-state">
            <Alert
              tone="danger"
              title="无法读取邮件"
              actions={<Button variant="secondary" size="sm" onClick={onRetry}>重试</Button>}
            >
              {error}
            </Alert>
          </div>
        ) : loading ? (
          <div className="list-state" role="status">
            <Text size="sm" tone="muted">正在加载…</Text>
          </div>
        ) : messages.length ? (
          <ul className="mail-list">
            {messages.map((message, index) => {
              const preview = message.preview || (message.to ? `收件人：${message.to}` : '')
              return (
                <li key={message.id} style={{ '--row-index': Math.min(index, 12) }}>
                  <Button
                    variant="ghost"
                    className={`mail-item${message.read ? '' : ' unread'}`}
                    aria-current={message.id === selectedId ? 'true' : undefined}
                    onClick={() => onSelect(message.id)}
                  >
                    <span className="mail-top">
                      {message.read ? null : <span className="unread-dot" aria-hidden="true" />}
                      <span className="mail-sender">{sender(message.from)}</span>
                      <time className="mail-date">{formatDate(message.date)}</time>
                    </span>
                    <span className="mail-subject">{message.subject}</span>
                    {preview ? <span className="mail-preview">{preview}</span> : null}
                  </Button>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            title={keyword ? '没有找到匹配的邮件' : unreadOnly ? '没有未读邮件' : '这里暂时没有邮件'}
          />
        )}
      </ScrollArea>

      <div className="list-footer">
        <Text size="sm" tone="muted">{range}</Text>
        {pageCount > 1 ? (
          <Pagination label="邮件分页" pageCount={pageCount} onPageChange={onPage}>
            <PaginationList>
              {({ items }) => (
                <>
                  <PaginationItem><PaginationPrevious aria-label="上一页" /></PaginationItem>
                  {items.map(item => (
                    <PaginationItem key={item}>
                      {typeof item === 'number'
                        ? <PaginationLink page={item} />
                        : <PaginationEllipsis />}
                    </PaginationItem>
                  ))}
                  <PaginationItem><PaginationNext aria-label="下一页" /></PaginationItem>
                </>
              )}
            </PaginationList>
          </Pagination>
        ) : null}
      </div>
    </section>
  )
}
