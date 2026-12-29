const DEFAULT_SUBJECT = '已收到你的邮件';
const DEFAULT_BODY = '你好，\n\n你的邮件已收到，我会尽快回复。\n\n谢谢。';
const DEFAULT_TEMPLATE = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body style="margin:0;padding:24px;background:#ffffff;color:#222222;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;line-height:1.8">
{{body}}
</body>
</html>`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
function renderBody(body) {
  return String(body).split(/\n\s*\n/).map(p => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
function renderTemplate({ subject = DEFAULT_SUBJECT, body = DEFAULT_BODY, template = DEFAULT_TEMPLATE } = {}) {
  const values = { subject: esc(subject), body: renderBody(body) };
  return String(template ?? DEFAULT_TEMPLATE).replace(/\{\{\s*(subject|body)\s*\}\}/gi, (_, key) => values[key.toLowerCase()]);
}
module.exports = { DEFAULT_SUBJECT, DEFAULT_BODY, DEFAULT_TEMPLATE, renderTemplate };
