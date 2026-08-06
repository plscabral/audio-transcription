import type { NextConfig } from 'next'

const config: NextConfig = {
  output: 'standalone',
  // O proxy de upload repassa o corpo da requisição em streaming para a API,
  // então o Next não precisa bufferizar o arquivo inteiro na memória.
  experimental: {
    proxyTimeout: 30 * 60 * 1000,
  },
}

export default config
