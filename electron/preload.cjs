const { contextBridge, ipcRenderer } = require('electron');
const invoke = async (channel, payload) => {
  const result = await ipcRenderer.invoke(channel, payload);
  if (!result.ok) throw new Error(result.error);
  return result.data;
};
contextBridge.exposeInMainWorld('clawMail', Object.freeze({
  getConnection: () => invoke('connection:get'),
  pickCli: () => invoke('connection:pick'),
  saveConnection: payload => invoke('connection:save', payload),
  folders: () => invoke('folders:list'),
  messages: payload => invoke('messages:list', payload),
  detail: payload => invoke('message:get', payload),
  mark: payload => invoke('message:mark', payload),
  saveAttachment: payload => invoke('attachment:save', payload),
  getAutoReply: () => invoke('auto-reply:get'),
  saveAutoReply: payload => invoke('auto-reply:save', payload),
  stopAutoReply: () => invoke('auto-reply:stop'),
  checkAutoReply: () => invoke('auto-reply:check'),
  previewAutoReply: payload => invoke('auto-reply:preview', payload),
  simulateIncoming: () => invoke('auto-reply:demo'),
}));
