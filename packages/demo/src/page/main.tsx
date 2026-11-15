/**
 * 静态演示页浏览器入口（D13）：将只读宿主包装的演示应用挂载到 `#app` 根节点。
 */
import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('app')
if (root === null) throw new Error('index.html 里没有 #app')
createRoot(root).render(<App />)
