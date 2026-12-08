import {contextBridge,ipcRenderer} from 'electron';
import type {Bridge} from '../shared/schema';
const bridge:Bridge={listEmployees:()=>ipcRenderer.invoke('employees:list'),addEmployee:input=>ipcRenderer.invoke('employees:add',input),branding:()=>ipcRenderer.invoke('branding:get')};contextBridge.exposeInMainWorld('hr',bridge);
