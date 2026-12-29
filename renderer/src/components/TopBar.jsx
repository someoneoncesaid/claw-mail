import { Button, Search } from '@oncesaid/ui'
import { Icon } from '../icons.jsx'

export function TopBar({ searchText, onSearchText, onSearch, onClearSearch, onRefresh, busy }) {
  return (
    <form
      className="search-form"
      role="search"
      onSubmit={event => {
        event.preventDefault()
        onSearch()
      }}
    >
      <Search
        id="search"
        size="sm"
        aria-label="搜索当前文件夹"
        placeholder="搜索当前文件夹"
        value={searchText}
        onValueChange={value => {
          onSearchText(value)
          if (!value && searchText) onClearSearch()
        }}
        maxLength={300}
      />
      <Button
        variant="secondary"
        size="sm"
        aria-label="刷新邮件"
        title="刷新邮件"
        onClick={onRefresh}
        disabled={busy}
      >
        <Icon name="refresh" className={busy ? 'spinning' : ''} />
      </Button>
    </form>
  )
}
