import { Button, Inline, Input, PageHeader } from '@oncesaid/ui'
import { Icon } from '../icons.jsx'

export function TopBar({ title, unread, syncedAt, searchText, onSearchText, onSearch, onClearSearch, onRefresh, busy }) {
  return (
    <PageHeader
      title={title}
      description={`${unread} 封未读${syncedAt ? ` · 更新于 ${syncedAt}` : ''}`}
      actions={
        <Inline className="top-actions">
          <form
            className="search-form"
            role="search"
            onSubmit={event => {
              event.preventDefault()
              onSearch()
            }}
          >
            <Input
              id="search"
              type="search"
              aria-label="搜索当前文件夹"
              placeholder="搜索当前文件夹"
              value={searchText}
              onValueChange={value => {
                onSearchText(value)
                if (!value && searchText) onClearSearch()
              }}
              prefix={<Icon name="search" size={16} />}
              clearable
              maxLength={300}
            />
          </form>
          <Button variant="secondary" aria-label="刷新邮件" onClick={onRefresh} disabled={busy}>
            <Icon name="refresh" className={busy ? 'spinning' : ''} />
          </Button>
        </Inline>
      }
    />
  )
}
