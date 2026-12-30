import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

interface HeaderRule {
  regex?: string
  headers: { key: string; value: string }[]
}

const { hosting } = JSON.parse(readFileSync('firebase.json', 'utf8')) as { hosting: { headers: HeaderRule[] } }
const isPolicy = (h: { key: string }) => h.key === 'Content-Security-Policy'
const rule = hosting.headers.find((r) => r.headers.some(isPolicy))!
const policy = rule.headers.find(isPolicy)!.value

describe('security headers', () => {
  it('cover the app but not the Firebase sign-in pages, which must open in an iframe', () => {
    const covered = (path: string) => new RegExp(rule.regex!).test(path)
    for (const path of ['/', '/install', '/index.html', '/sw.js', '/assets/index-a_b.js', '/_', '/_a']) expect(covered(path), path).toBe(true)
    for (const path of ['/__/auth/iframe', '/__/auth/handler', '/__/firebase/init.json']) expect(covered(path), path).toBe(false)
  })

  it('allow no inline scripts, and index.html has none', () => {
    expect(policy).not.toContain('unsafe-')
    const scripts = readFileSync('index.html', 'utf8').match(/<script\b[^>]*>/g)!
    // JSON-LD is data, the policy does not apply to it
    expect(scripts.filter((s) => !s.includes('src=') && !s.includes('application/ld+json'))).toEqual([])
  })
})
