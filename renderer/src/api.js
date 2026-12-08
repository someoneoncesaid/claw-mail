export const api = window.clawMail

export function requireApi() {
  if (!api) throw new Error('请使用 npm start 在 Electron 中打开应用。')
  return api
}
