// Keeps the Mac from idle sleep while a job is in hand, with the system's own `caffeinate` (worker/README.md, "Sleep").
import { spawn as nodeSpawn } from 'node:child_process'
import { LEASE_MS } from './config.mjs'

const CAFFEINATE = '/usr/bin/caffeinate'

/**
 * Starts keeping the Mac awake; returns what stops it. Never throws: without it, the job is drawn all the same.
 * It ends by itself with this process (`-w`), however that ends, and after a lease's time (`-t`).
 * @param {{ log: ReturnType<import('./log.mjs').createLog>, platform?: string, pid?: number, spawn?: typeof nodeSpawn }} opts
 * @returns {() => void}
 */
export function keepAwake({ log, platform = process.platform, pid = process.pid, spawn = nodeSpawn }) {
  if (platform !== 'darwin') return () => {}
  const failed = (e) => log.warn('caffeinate did not start: the Mac may sleep during the job', { error: e.message })
  try {
    // An empty environment: the worker's own holds its token.
    const child = spawn(CAFFEINATE, ['-i', '-t', String(LEASE_MS / 1000), '-w', String(pid)], { stdio: 'ignore', env: {} })
    child.on('error', failed)
    child.unref()
    return () => { child.kill() }
  } catch (e) {
    failed(e)
    return () => {}
  }
}
