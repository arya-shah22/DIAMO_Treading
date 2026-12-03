import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/contracts'

const api: Api = {
  logo: (companyId) => ipcRenderer.invoke('diamo:logo', { companyId }),
  saveRecoveryPdf: () => ipcRenderer.invoke('diamo:saveRecoveryPdf'),
  systemInfo: () => ipcRenderer.invoke('diamo:systemInfo'),
  checkUpdate: () => ipcRenderer.invoke('diamo:checkUpdate'),
  openExternal: (url) => ipcRenderer.invoke('diamo:openExternal', { url }),
  command: (name, input, companyId, operationKey) =>
    ipcRenderer.invoke('diamo:command', { name, input, companyId, operationKey }),
  state: (companyId, query) => ipcRenderer.invoke('diamo:state', { companyId, query }),
  export: (format, title, rows) => ipcRenderer.invoke('diamo:export', { format, title, rows }),
  exportInvoice: (mode, title, payload) =>
    ipcRenderer.invoke('diamo:exportInvoice', { mode, title, payload }),
  shareInvoiceWhatsApp: (input) => ipcRenderer.invoke('diamo:shareInvoiceWhatsApp', input),
  backup: (action, options) => ipcRenderer.invoke('diamo:backup', { action, options }),
}

contextBridge.exposeInMainWorld('diamo', Object.freeze(api))
