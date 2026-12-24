import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const contentSecurityPolicy = "default-src 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'none'; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; frame-src blob:; worker-src 'self'; base-uri 'none'; form-action 'none'"
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Permitted-Cross-Domain-Policies': 'none',
}

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'production-content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy }, injectTo: 'head-prepend' }]
    },
  }],
  server: { headers: securityHeaders, proxy: { '/api': 'http://127.0.0.1:8791' } },
  preview: { headers: { ...securityHeaders, 'Content-Security-Policy': `${contentSecurityPolicy}; frame-ancestors 'none'` } },
})
