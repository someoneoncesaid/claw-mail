const first = (...values) => values.find(v => v !== undefined && v !== null);
const string = value => value == null ? '' : String(value);
function list(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    for (const key of ['items', 'messages', 'mails', 'folders', 'list', 'results']) {
      if (Array.isArray(value[key])) return value[key];
    }
  }
  throw new Error('mail-cli 返回了无法识别的列表格式，请检查 CLI 版本。');
}
function address(value) {
  if (Array.isArray(value)) return value.map(address).filter(Boolean).join(', ');
  if (value && typeof value === 'object') {
    const email = first(value.address, value.email, '');
    return value.name ? `${value.name} <${email}>` : string(email);
  }
  return string(value);
}
function partContent(value) {
  if (typeof value === 'string') return value;
  return string(value?.content ?? value?.text ?? '');
}
function message(value) {
  const rawRead = first(value.read, value.isRead, value.seen);
  return {
    id: string(first(value.id, value.mid, value.messageId)),
    subject: string(value.subject) || '（无主题）',
    from: address(first(value.from, value.sender)),
    to: address(value.to), cc: address(value.cc),
    date: string(first(value.date, value.sentDate, value.receivedAt)),
    headerRaw: string(value.headerRaw),
    read: rawRead !== undefined ? [true, 1, '1', 'true'].includes(rawRead) : Array.isArray(value.flags) ? value.flags.includes('\\Seen') : !value.unread,
    text: partContent(value.text), html: partContent(value.html),
    preview: string(first(value.preview, value.snippet, value.summary)),
    size: Number(value.size) || 0,
    attachments: attachments(value),
  };
}
function attachments(value) {
  const result = [];
  const seen = new Set();
  function visit(part) {
    if (!part || typeof part !== 'object') return;
    if (Array.isArray(part)) { part.forEach(visit); return; }
    const name = first(part.filename, part.fileName, part.name);
    const id = first(part.partId, part.partID, part.id);
    if (name && id != null && !seen.has(string(id))) {
      seen.add(string(id));
      result.push({ id: string(id), name: string(name), size: Number(part.size) || 0 });
    }
    for (const key of ['attachments', 'parts', 'children', 'structure', 'bodyStructure']) visit(part[key]);
  }
  visit(value);
  return result;
}
function folder(value) {
  return { id: string(first(value.id, value.fid, value.path)), name: string(first(value.name, value.displayName, value.path)), unread: Number(first(value.unreadCount, value.unread, 0)) || 0 };
}
module.exports = { list, message, folder, attachments, partContent };
