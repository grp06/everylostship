# Every Lost Ship deployments

Use Cloudflare only. GitHub runs tests on push. It does not publish the site.

- For production releases and rollbacks, follow [ops/PRODUCTION.md](ops/PRODUCTION.md). One Worker serves the website and API on both public domains. Never deploy `public/` separately or reconnect a static mirror.
- For private staging, follow [ops/README.md](ops/README.md). The root `wrangler.toml` targets production.
