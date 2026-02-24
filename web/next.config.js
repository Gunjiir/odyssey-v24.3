/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracing: process.env.UI_CHECK === "1" ? false : true
};

module.exports = nextConfig;
