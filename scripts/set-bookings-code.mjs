import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { hiddenQuestion, runWrangler } from './adminSetupTools.mjs'

async function main() {
  if (process.argv.slice(2).some((argument) => argument !== '--cloudflare')) throw new Error('Only --cloudflare is supported. Never pass a code as a command argument.')
  console.log('Choose a bookings code that is different from your owner password. Input is hidden.')
  const code = await hiddenQuestion('New bookings code (hidden): ')
  if (code.trim().length < 14 || code.length > 128) throw new Error('Use a code with 14 to 128 characters.')
  const confirmation = await hiddenQuestion('Confirm bookings code (hidden): ')
  if (code !== confirmation) throw new Error('Codes do not match. Nothing was changed.')
  const salt = randomBytes(16)
  const hash = pbkdf2Sync(code, salt, 100000, 32, 'sha256').toString('hex')
  const encoded = `pbkdf2_sha256$100000$${salt.toString('hex')}$${hash}`
  runWrangler(['pages', 'secret', 'bulk', '--project-name', 'avelof'], JSON.stringify({ ENQUIRY_BOOKINGS_CODE_HASH: encoded }))
  console.log('Bookings code saved to Cloudflare. Deploy the site so the new code takes effect. Old bookings unlocks stop working.')
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
