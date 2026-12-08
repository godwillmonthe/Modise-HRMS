import {contextBridge,ipcRenderer} from 'electron';
import type {Bridge} from '../shared/schema';
const bridge:Bridge={
  listEmployees:()=>ipcRenderer.invoke('employees:list'),addEmployee:input=>ipcRenderer.invoke('employees:add',input),
  branding:()=>ipcRenderer.invoke('branding:get'),state:()=>ipcRenderer.invoke('auth:state'),
  setup:input=>ipcRenderer.invoke('auth:setup',input),login:input=>ipcRenderer.invoke('auth:login',input),
  acknowledge:()=>ipcRenderer.invoke('auth:ack'),logout:()=>ipcRenderer.invoke('auth:logout'),
  lock:()=>ipcRenderer.invoke('auth:lock'),unlock:password=>ipcRenderer.invoke('auth:unlock',password),
  recover:input=>ipcRenderer.invoke('auth:recover',input),change:input=>ipcRenderer.invoke('auth:change',input),
  settings:()=>ipcRenderer.invoke('settings:get'),saveSettings:value=>ipcRenderer.invoke('settings:save',value),
  audit:input=>ipcRenderer.invoke('audit:list',input),backup:input=>ipcRenderer.invoke('backup:create',input),
  restore:input=>ipcRenderer.invoke('backup:restore',input),backupDue:()=>ipcRenderer.invoke('backup:due'),
  onState:listener=>{const update=()=>listener();ipcRenderer.on('session:changed',update);return ()=>{ipcRenderer.removeListener('session:changed',update);};}
};
contextBridge.exposeInMainWorld('hr',bridge);
