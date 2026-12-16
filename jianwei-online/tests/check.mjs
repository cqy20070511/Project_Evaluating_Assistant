import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import api from '../netlify/functions/api.mjs'
import worker from '../netlify/functions/review-background.mjs'
assert.equal(typeof api, 'function')
assert.equal(typeof worker, 'function')
for (const f of readdirSync('public')) {
  assert(['app.js', 'index.html', 'style.css', 'sample.json'].includes(f))
  assert(
    !/127\.0\.0\.1|localhost|sb_secret_|sk-[a-zA-Z0-9]{20,}|SUPABASE_SECRET_KEY/.test(
      readFileSync('public/' + f, 'utf8'),
    ),
  )
}
console.log('Frontend allowlist and both function imports passed.')
