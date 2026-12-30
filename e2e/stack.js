import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const COMPOSE_FILE = path.join(ROOT, 'infra', 'docker', 'docker-compose.e2e.yml')
export const PROJECT = process.env.LEAN_E2E_PROJECT || 'lean-erp-e2e'
export const PORT = process.env.LEAN_E2E_PORT || '5274'
export const URL = `http://localhost:${PORT}`
export const compose = (...args) => ['compose', '-p', PROJECT, '-f', COMPOSE_FILE, ...args]
