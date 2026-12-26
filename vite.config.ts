import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import dayjs from 'dayjs'
import svgLoader from 'vite-svg-loader'
import { setupVitePlugins } from './build/plugins'
import { createViteProxy } from './build/config'
import { setupMpDeviceBuild } from './build/plugins/mp-device'

export default defineConfig(configEnv => {
  const viteEnv = loadEnv(configEnv.mode, process.cwd()) as unknown as Env.ImportMeta

  const buildTime = dayjs().format('YYYY-MM-DD HH:mm:ss')

  return {
    base: viteEnv.VITE_BASE_URL,
    resolve: {
      alias: {
        '~': fileURLToPath(new URL('./', import.meta.url)),
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        './src/utils/Logger.ts': './src/utils/Logger.ts'
      }
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: `@use "./src/styles/scss/global.scss" as *;`
        }
      }
    },
    plugins: [{
        name:'selected-vicons',
        enforce:'pre',
        transform(source:string,id:string){
          if(id.includes('node_modules')||!source.includes('@vicons/'))return null
          return source.replace(/import\s*\{([\w\s,]+)\}\s*from\s*'@vicons\/(fluent|carbon|tabler|material|ionicons4|ionicons5)'/g,
           (_:string,names:string,family:string)=>names.split(',').map(n=>n.trim()).filter(Boolean).map(n=>{
             const parts=n.split(' as ')
             return "import "+parts[parts.length-1]+" from '@vicons/"+family+"/es/"+parts[0]+".js'"
           }).join('\n'))
        }
      },...setupVitePlugins(viteEnv), svgLoader(), setupMpDeviceBuild()],
    server: {
      host: '0.0.0.0',
      port: 5002,
      open: true,
      proxy: createViteProxy(viteEnv),
      fs: {
        cachedChecks: false
      },
      watch: {
        // macOS/Windows 使用原生文件监听，避免轮询大型工作区持续占用 CPU。
        // 仅在 Docker、网络磁盘等原生事件不可用时，通过环境变量显式开启。
        usePolling: viteEnv.VITE_FILE_WATCH_POLLING === 'Y'
      }
    },
    preview: {
      port: 9725
    },
    build: {
      // 提高块大小警告阈值
      chunkSizeWarningLimit: 4000,
      sourcemap: false,
      reportCompressedSize: false,
      // sourcemap: viteEnv.VITE_SOURCE_MAP === 'Y',
      commonjsOptions: {
        ignoreTryCatch: false
      },
      // 内存优化配置
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url))
        },
        // 使用 Rollup 默认并发，避免多入口构建中插件嵌套 load 等待耗尽名额
        maxParallelFileOps: 1000,
        output: {
          // 手动分包以减少单个包的大小
          manualChunks: {
            // 将大型第三方库分离
            'vendor-vue': ['vue', 'vue-router', 'pinia'],
            'vendor-ui': ['naive-ui'],
            'vendor-utils': ['dayjs', 'lodash-es']
          }
        }
      }
    },
    define: {
      BUILD_TIME: JSON.stringify(buildTime)
    },
    lintOnSave: false
  }
})
