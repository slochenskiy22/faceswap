# FaceSwap

Static Next.js frontend (GitHub Pages) + Cloudflare Worker proxy -> Replicate.

## Setup
1. Pages: Settings -> Pages -> Source: GitHub Actions.
2. Worker: `cd worker && npm i && npx wrangler login`. Set `REPLICATE_MODEL_VERSION` (and input keys if needed) in `wrangler.toml`, then `npx wrangler secret put REPLICATE_API_TOKEN` and `npx wrangler deploy`.
3. Repo Settings -> Secrets and variables -> Actions -> Variables: `API_URL` = your Worker URL (https://faceswap-proxy.<account>.workers.dev). Re-run the workflow.
4. Site: https://slochenskiy22.github.io/faceswap/

## Notes
- No files are stored by the proxy; Replicate removes API prediction files after about an hour (check their docs).
- The result gets a visible 'AI-generated' watermark in the browser.
- Moderation relies on the safety checks of the selected Replicate model and on user reports (Issues). Choose a model that has them.
- Best-effort rate limit is in-memory per Worker instance; add Cloudflare rate-limiting rules in the dashboard for real protection.
