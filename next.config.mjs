/** @type {import('next').NextConfig} */
const nextConfig = {
  // The game has no server-rendered routes, so publish a portable static site.
  output: 'export',
  reactStrictMode: false, // the 3D world is expensive to build; avoid the dev double-mount
  poweredByHeader: false,
};
export default nextConfig;
