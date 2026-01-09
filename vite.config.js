import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'remove-crossorigin',
      transformIndexHtml(html) {
        // 移除所有script和link标签中的crossorigin属性
        // 对于直接从文件系统打开的情况，将type="module"改为普通脚本
        return html
          .replace(/crossorigin/g, '')
          .replace(/type="module"/g, '');
      }
    }
  ],
  base: './',
  build: {
    // 生成兼容file://协议的输出
    target: 'es2015',
    rollupOptions: {
      output: {
        // 将所有代码打包成一个文件，避免模块加载
        manualChunks: undefined,
        // 使用iife格式而不是es模块
        format: 'iife'
      }
    }
  }
})