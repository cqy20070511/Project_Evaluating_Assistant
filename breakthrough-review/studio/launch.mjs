import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
const url = 'http://127.0.0.1:18746'
async function probe(path) {
  try {
    return await (await fetch(path, { signal: AbortSignal.timeout(3600) })).json()
  } catch {
    return null
  }
}
if (!(await probe('http://127.0.0.1:11434/api/tags'))) {
  const service = spawn('ollama', ['serve'], { windowsHide: true, stdio: 'ignore' })
  service.on('error', () => console.error('请安装 Ollama 并启动服务'))
  for (let n = 0; n < 15; n++) {
    await wait(800)
    if (await probe('http://127.0.0.1:11434/api/tags')) break
  }
}
const health = await probe(url + '/api/health')
if (!health) {
  await import('./server.mjs')
  await wait(600)
  console.log('评测期间请保持此窗口开启。按 Ctrl+C 关闭本地服务。')
} else if (health.app !== 'proposal-studio') throw Error('端口 18746 已被其他服务占用')
if (process.argv.includes('--open')) {
  const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
    stdio: 'ignore',
    windowsHide: true,
  })
  browser.on('error', () => console.error('请在浏览器打开 ' + url))
}
