import {
  Button,
  EmptyState,
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  Panel,
  ScrollArea,
  SegmentedControl,
  Text,
} from '@oncesaid/ui'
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
    <Panel
      className="list-panel"
      footer={
        <div className="list-footer">
          <Text size="sm" tone="muted">{range}</Text>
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
        </div>
      }
    >
      <div className="list-head">
        <SegmentedControl
          aria-label="筛选邮件"
          options={[
            { value: 'all', label: '全部邮件' },
            { value: 'unread', label: '未读' },
          ]}
          value={unreadOnly ? 'unread' : 'all'}
          onValueChange={value => onFilter(value === 'unread')}
        />
        <Text size="sm" tone="muted">最新优先</Text>
      </div>

      {keyword || truncated ? (
        <div className="search-summary">
          {keyword ? `搜索「${keyword}」 · 主题 / 发件人 / 收件人` : ''}
          {truncated ? ' · 最多显示 500 条匹配结果，请缩小关键词范围。' : ''}
        </div>
      ) : null}

      <ScrollArea className="mail-scroll" viewportLabel="邮件列表">
        {error ? (
          <div className="list-state">
            <strong>暂时无法读取邮件</strong>
            <p>{error}</p>
            <Button variant="secondary" size="sm" onClick={onRetry}>重新加载</Button>
          </div>
        ) : loading ? (
          <div className="list-state">
            <strong>正在整理你的邮件…</strong>
            <p>稍等片刻</p>
          </div>
        ) : messages.length ? (
          <ul className="mail-list">
            {messages.map((message, index) => (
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
                  <span className="mail-preview">{message.preview || (message.to && `收件人：${message.to}`) || '打开阅读这封邮件'}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={keyword ? '没有找到匹配的邮件' : unreadOnly ? '未读邮件已清空' : '这里暂时没有邮件'}
            description={keyword ? '换个关键词试试，或清空搜索。' : '留一点空白，也很好。'}
          />
        )}
      </ScrollArea>
    </Panel>
  )
}
