/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  distDir: process.env.MORROW_STRIPE_SANDBOX === '1' ? '.next-stripe-sandbox' : '.next',
  experimental: {
    serverComponentsExternalPackages: ['sql.js'],
    serverActions: {
      bodySizeLimit: '12mb'
    }
  }
};

export default nextConfig;
