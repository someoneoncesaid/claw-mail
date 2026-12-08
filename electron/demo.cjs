const folders = [
  { id: '1', name: '收件箱', unread: 3 }, { id: '2', name: '草稿箱', unread: 0 },
  { id: '3', name: '已发送', unread: 0 }, { id: '4', name: '已删除', unread: 0 },
  { id: '5', name: '垃圾邮件', unread: 0 },
];
const messages = [
  { id: 'welcome', from: 'Claw 团队 <hello@claw.163.com>', to: 'you@claw.163.com', subject: '欢迎来到你的新收件箱', preview: '留一点空间，给真正重要的消息。', date: '2026-10-27 09:41:00', read: false, html: '<div style="padding:12px 6px"><p style="font-size:12px;letter-spacing:3px;color:#888">A LITTLE LESS NOISE</p><h1 style="font-size:32px;line-height:1.4;font-weight:600">邮件，也可以轻一点。</h1><p>你好，欢迎使用 Claw Mail。</p><p>我们把邮件放回一个简单、安静的地方。在这里，你可以浏览文件夹、搜索消息，或留出一点时间，认真读完一封信。</p><div style="border-left:3px solid #e27654;padding:4px 20px;margin:30px 0;color:#636b66">留一点空间，给真正重要的消息。</div><h3>从这里开始</h3><p>左侧切换文件夹，中间浏览邮件，右侧阅读正文。你也可以用顶部的搜索框，找到那封等你回复的邮件。</p><p>准备好后，点击左下角「连接邮箱」，使用已经登录的本机 mail-cli 接入真实账户。</p><p style="margin-top:34px">祝你拥有清爽的一天。<br>Claw 团队</p><hr style="border:0;border-top:1px solid #e5e7e2;margin-top:36px"><p style="font-size:12px;color:#969c97">这是一封演示邮件。演示操作只影响本次会话。</p></div>' },
  { id: 'design', from: '林小满 <xiaoman@example.com>', to: 'you@claw.163.com', subject: '周五一起聊聊新的设计方向？', preview: '整理了一些想法，想听听你的看法。', date: '2026-10-27 08:30:00', read: false, text: '嗨，\n\n我整理了一些关于新版产品的想法，想约你周五下午一起讨论。\n\n这次希望让界面更安静一些，把更多空间留给内容。你觉得下午三点怎么样？\n\n小满' },
  { id: 'weekly', from: '周刊编辑部 <weekly@example.com>', to: 'you@claw.163.com', subject: '本周值得读的 5 件小事', preview: '关于工具、创造力，以及慢下来的理由。', date: '2026-10-26 17:20:00', read: false, text: '本周的阅读清单\n\n01. 做一个真正帮得上忙的小工具\n02. 为日常工作留一点空白\n03. 从一封邮件开始整理思绪\n04. 记录一个新的想法\n05. 和朋友认真聊一会儿\n\n愿你享受阅读。' },
  { id: 'project', from: '陈一舟 <yizhou@example.com>', to: 'you@claw.163.com', subject: '项目进展 · 十月最后一周', preview: '本周的进展已经整理好了，请查收。', date: '2026-10-26 14:05:00', read: true, text: '大家好，\n\n本周已经完成邮件列表与阅读面板的设计。接下来会继续完善搜索与键盘操作。\n\n有任何想法，欢迎随时交流。' },
  { id: 'coffee', from: 'Mia <mia@example.com>', to: 'you@claw.163.com', subject: '下次见面，还是那家咖啡店', preview: '上次说的那本书，我已经看完了。', date: '2026-10-25 11:42:00', read: true, text: '上次说的那本书，我已经看完了。\n\n有几段很想和你分享。下次见面，还是那家咖啡店吧。\n\nMia' },
  { id: 'notes', from: '读书小组 <reading@example.com>', to: 'you@claw.163.com', subject: '十月读书笔记与下一次聚会', preview: '把读到的好句子，留给下一次相见。', date: '2026-10-24 20:10:00', read: true, text: '十月读书笔记已整理。\n\n下次聚会我们各自带一本喜欢的书，聊聊最近的收获。' },
  { id: 'sent', folderId: '3', from: 'You <you@claw.163.com>', to: 'hello@example.com', subject: '很高兴认识你', preview: '期待下次交流。', date: '2026-10-23 10:00:00', read: true, text: '你好，\n\n很高兴认识你，期待下次交流。' },
].map(m => ({ folderId: '1', attachments: [], html: '', text: '', cc: '', ...m }));
function createDemo() {
  const data = structuredClone(messages);
  if (process.env.CLAW_MAIL_TEST === '1') {
    data.push({
      id: 'attack', folderId: '1', read: true,
      from: 'Test <test@example.com>', to: 'you@claw.163.com', cc: '',
      subject: '<img src=x onerror=alert(1)>', date: '2026-10-20 09:00:00', preview: '安全边界测试邮件',
      html: '<script>parent.__pwned=1</script><img src="https://example.com/pixel"><iframe src="https://example.com"></iframe><a href="https://example.com">link</a><form action="https://example.com"><input></form><p>safe body</p>',
      text: '', attachments: [],
    });
  }
  let sequence = 0;
  return {
    async folders() { return folders.map(f => ({ ...f, unread: data.filter(m => m.folderId === f.id && !m.read).length })); },
    async messages({ folderId, keyword = '', unread = false, offset = 0, limit = 30 }) {
      const found = data.filter(m => m.folderId === folderId && (!unread || !m.read) && `${m.subject} ${m.from} ${m.to}`.toLowerCase().includes(keyword.toLowerCase()));
      return { items: found.slice(offset, offset + limit), hasMore: found.length > offset + limit, truncated: false };
    },
    async detail({ id, folderId }) {
      const result = data.find(m => m.id === id && m.folderId === folderId);
      if (!result) throw new Error('邮件不存在。');
      return structuredClone(result);
    },
    async mark({ id, folderId, read }) { const m = data.find(m => m.id === id && m.folderId === folderId); if (m) m.read = read; },
    inject(selfEmail = 'you@claw.163.com') {
      const id = `demo-incoming-${Date.now()}-${++sequence}`;
      data.unshift({ id, folderId: '1', from: '演示访客 <visitor@example.com>', to: selfEmail, cc: '', subject: '你好，想和你分享一个想法', date: new Date(Date.now() + 1000).toISOString(), read: false, text: '你好，我想分享一个新的想法，期待你的回复。', html: '', attachments: [], headerRaw: `From: visitor@example.com\r\nTo: ${selfEmail}\r\nAuto-Submitted: no\r\n` });
      return id;
    },
    async sendReply({ to, subject, html }) {
      data.unshift({ id: `demo-sent-${Date.now()}-${++sequence}`, folderId: '3', from: 'Someone Once Said <you@claw.163.com>', to, cc: '', subject, html, text: '', date: new Date().toISOString(), read: true, attachments: [] });
      return { simulated: true };
    },
  };
}
module.exports = { createDemo };
