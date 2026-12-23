import { isAdmin, privateReply } from '../_lib/enquiryAccess.ts'
import type { AccessEnv } from '../_lib/enquiryAccess.ts'

export const onRequest: PagesFunction<AccessEnv> = async ({ request, env }) => {
  if (request.method !== 'GET') return privateReply({ error: 'Method not allowed.' }, 405)
  if (!await isAdmin(request, env)) return privateReply({ error: 'Please sign in.' }, 401)
  return privateReply({ authorized: true })
}
