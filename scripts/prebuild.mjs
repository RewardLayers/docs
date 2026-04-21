import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

const isDev =
  process.argv.includes('--dev') ||
  (!process.argv.includes('--prod') && process.env.NODE_ENV !== 'production')
const envFile = resolve(root, isDev ? '.env.development' : '.env.production')

const env = Object.fromEntries(
  readFileSync(envFile, 'utf-8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split('=').map((s) => s.trim())),
)

const SITE_URL = env.SITE_URL
const API_URL = env.API_URL
const STATUS_URL = env.STATUS_URL || 'https://rewardlayers.instatus.com'

// SSOT: these must match rewardlayers-api/shared/constants.ts
const PROD_SITE = 'https://rewardlayers.com'
const PROD_API = 'https://api.rewardlayers.com'
const PROD_STATUS = 'https://rewardlayers.instatus.com'

const raw = readFileSync(resolve(root, 'docs.template.json'), 'utf-8')
const patched = raw
  .replaceAll(PROD_API, API_URL)
  .replaceAll(PROD_STATUS, STATUS_URL)
  .replaceAll(PROD_SITE, SITE_URL)

const docs = JSON.parse(patched)

// Mintlify validates footer hrefs and rejects http://localhost URLs.
// Revert footer links back to production URLs in dev mode.
for (const col of docs.footer?.links ?? []) {
  for (const item of col.items) {
    if (item.href?.startsWith('http://localhost')) {
      item.href = item.href.replace(SITE_URL, PROD_SITE)
    }
  }
}

// Inject marketing stats from SSOT (rewardlayers-api/shared/marketing.ts)
const marketingPath = resolve(root, '..', 'rewardlayers-api', 'shared', 'marketing.ts')
const marketingSrc = readFileSync(marketingPath, 'utf-8')
function extractConst(name) {
  const m = marketingSrc.match(new RegExp(`export const ${name}\\s*=\\s*'([^']+)'`))
  return m ? m[1] : undefined
}
const ssotVars = {
  storeCount: extractConst('STORE_COUNT'),
  portalCount: extractConst('PORTAL_COUNT'),
  creditCardCount: extractConst('CREDIT_CARD_COUNT'),
  giftCardProviderCount: extractConst('GIFT_CARD_PROVIDER_COUNT'),
  cloNetworkCount: extractConst('CLO_NETWORK_COUNT'),
}
if (Object.values(ssotVars).every(Boolean)) {
  docs.variables = { ...docs.variables, ...ssotVars }
  console.log('  Injected marketing variables from SSOT:', ssotVars)
} else {
  console.warn('  [warn] Could not extract all marketing variables from marketing.ts')
}

writeFileSync(resolve(root, 'docs.json'), JSON.stringify(docs, null, 2) + '\n')

const specPath = resolve(root, 'openapi.json')
try {
  const spec = JSON.parse(readFileSync(specPath, 'utf-8'))
  spec.servers = [{ url: API_URL, description: isDev ? 'development' : 'production' }]
  writeFileSync(specPath, JSON.stringify(spec))
  console.log(`  Patched openapi.json servers → ${API_URL}`)
} catch {
  console.warn('  [warn] Could not patch openapi.json — file missing or invalid')
}

mkdirSync(resolve(root, 'snippets'), { recursive: true })
writeFileSync(
  resolve(root, 'snippets/urls.mdx'),
  [
    `export const SITE_URL = '${SITE_URL}';`,
    `export const API_URL = '${API_URL}';`,
    `export const DASHBOARD_URL = '${SITE_URL}/dashboard';`,
    `export const KEYS_URL = '${SITE_URL}/dashboard/keys';`,
    '',
  ].join('\n'),
)

console.log(`[prebuild] Generated docs.json and snippets/urls.mdx (${isDev ? 'dev' : 'prod'})`)
console.log(`  SITE_URL   = ${SITE_URL}`)
console.log(`  API_URL    = ${API_URL}`)
console.log(`  STATUS_URL = ${STATUS_URL}`)
