import DOMPurify from 'dompurify'

export const sender = value => {
  const raw = value || '未知发件人'
  return raw.replace(/\s*<[^>]+>/g, '').replace(/^"|"$/g, '').trim() || raw
}

export const emailAddress = value => value?.match(/<([^>]+)>/)?.[1] || value || ''

export function formatDate(value, full = false) {
  if (!value) return '时间未知'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  if (full) return date.toLocaleString('zh-CN', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const today = new Date()
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

export function plainText(html) {
  const doc = new DOMParser().parseFromString(DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'script'] }), 'text/html')
  doc.querySelectorAll('br').forEach(el => el.replaceWith('\n'))
  doc.querySelectorAll('p,div,h1,h2,h3,li,tr').forEach(el => el.append('\n'))
  return doc.body.textContent
}

// Email HTML is untrusted: strip active content, keep inline images, and
// confine the result to a sandboxed frame whose CSP allows no network.
export function safeEmailHtml(html) {
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: false,
    FORBID_TAGS: ['script', 'style', 'link', 'meta', 'base', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'svg', 'math', 'video', 'audio', 'source'],
    FORBID_ATTR: ['href', 'srcset', 'action', 'formaction', 'target', 'background', 'poster', 'ping'],
  })
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  doc.querySelectorAll('img').forEach(img => {
    if (!/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(img.getAttribute('src') || '')) img.remove()
  })
  return `<!doctype html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; form-action 'none'; base-uri 'none'"><style>html{color-scheme:light}*{box-sizing:border-box}body{margin:0;padding:12px 38px 40px;font:13px/1.95 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;color:#3f4a44;overflow-wrap:anywhere;background:#ffffff}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}td,th{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#2563eb;text-decoration:none}h1,h2,h3{color:#111827;line-height:1.5}blockquote{border-left:3px solid #e5e7eb;margin-left:0;padding-left:18px}body>div{max-width:100%}@media(max-width:500px){body{padding:12px 25px 35px}}</style></head><body>${doc.body.innerHTML}</body></html>`
}
