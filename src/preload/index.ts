import {contextBridge,ipcRenderer} from 'electron';
import type {Bridge} from '../shared/schema';
const bridge:Bridge={
  personnel:{
    employmentDetails:input=>ipcRenderer.invoke('personnel:employmentDetails',input),
    register:input=>ipcRenderer.invoke('personnel:register',input),
    search:input=>ipcRenderer.invoke('personnel:search',input),
    profile:input=>ipcRenderer.invoke('personnel:profile',input),
    masters:input=>ipcRenderer.invoke('personnel:masters',input),
    saveMaster:input=>ipcRenderer.invoke('personnel:saveMaster',input),
    numbering:input=>ipcRenderer.invoke('personnel:numbering',input),
    personal:input=>ipcRenderer.invoke('personnel:personal',input),
    contact:input=>ipcRenderer.invoke('personnel:contact',input),
    archive:input=>ipcRenderer.invoke('personnel:archive',input),
    lifecycle:input=>ipcRenderer.invoke('personnel:lifecycle',input),
    compensation:input=>ipcRenderer.invoke('personnel:compensation',input),
    asOf:input=>ipcRenderer.invoke('personnel:asOf',input),
    dashboard:input=>ipcRenderer.invoke('personnel:dashboard',input),
    attach:input=>ipcRenderer.invoke('personnel:attach',input),
    exportDocument:input=>ipcRenderer.invoke('personnel:exportDocument',input),
    archiveDocument:input=>ipcRenderer.invoke('personnel:archiveDocument',input),
    template:input=>ipcRenderer.invoke('personnel:template',input),
    openSheet:input=>ipcRenderer.invoke('personnel:openSheet',input),
    preview:input=>ipcRenderer.invoke('personnel:preview',input),
    commit:input=>ipcRenderer.invoke('personnel:commit',input),
    cancel:input=>ipcRenderer.invoke('personnel:cancel',input),
    exportSheet:input=>ipcRenderer.invoke('personnel:exportSheet',input),
  },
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
