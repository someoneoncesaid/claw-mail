import { Button } from '@oncesaid/ui'

export function Inline({ justify = 'start', ...props }) {
  return <div {...props} data-theme-part="inline" data-justify={justify} />
}

export function NavigationItem({ active = false, icon, children, ...props }) {
  return (
    <Button
      {...props}
      variant="ghost"
      data-theme-part="navigation-item"
      aria-current={active ? 'page' : undefined}
    >
      {(state) => (
        <>
          {icon}
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </Button>
  )
}

export function Badge({ tone = 'neutral', ...props }) {
  return <span {...props} data-theme-part="badge" data-tone={tone} />
}

export function Text({ tone = 'default', size = 'md', ...props }) {
  return <span {...props} data-theme-part="text" data-tone={tone} data-size={size} />
}

export function EmptyState({ title, description, action }) {
  return (
    <div data-theme-part="empty-state">
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  )
}
