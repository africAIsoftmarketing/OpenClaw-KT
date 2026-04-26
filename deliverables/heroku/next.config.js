/** @type {import('next').NextConfig} */
// IMPORTANT: do NOT add an `env` key here. The `env` block is inlined at build
// time by webpack DefinePlugin, which means any value Heroku sets AFTER the
// build is ignored. Server-side routes already read `process.env.X` at runtime
// natively — they do not need this block. Keeping it empty guarantees that
// `heroku config:set DROPLET_SECRET=...` takes effect immediately on dyno
// restart, without a rebuild.
const nextConfig = {
  output: "standalone",
};

module.exports = nextConfig;
