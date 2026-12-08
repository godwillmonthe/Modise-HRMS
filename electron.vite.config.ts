import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig(({mode})=>({main:{plugins:[externalizeDepsPlugin()]},preload:{plugins:[externalizeDepsPlugin()]},renderer:{root:'src/renderer',plugins:[react(),{name:'dev-csp',transformIndexHtml(html){return mode==='development'?html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"):html;}}],build:{rollupOptions:{input:resolve('src/renderer/index.html')}}}}));
