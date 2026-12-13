# LUVZY website

Responsive React + TypeScript implementation of the LUVZY v23 website prototype. Website authentication, inbox, and notification preferences use the Laravel API. Other people and interactions are fictional and local to this browser; no payment processor, live messaging, or remote call service is connected.

## Requirements

- Node.js 22 or a compatible current LTS release
- pnpm 11 (the project lockfile is `pnpm-lock.yaml`)

## Run locally

```bash
pnpm install
pnpm dev
```

Open the URL printed by Vite. Website sign-in and registration use the Laravel Website API and its database-backed session (`http://localhost:8002` by default; override with `VITE_API_BASE_URL`). In `local` and `testing` environments, use demo OTP `123456`; production OTP delivery requires the configured SMS provider. A new verified number continues to profile registration. Use **Profile → Edit profile** to switch the demo account between boy and girl workflows.

`pnpm dev` and `pnpm preview` listen on 127.0.0.1 only. Use `pnpm dev:lan` (or `LUVZY_DEV_HOST=0.0.0.0`) to opt in to LAN access. Never use `vite preview` to host the site.

## Production build and security headers

The repo does not name a host, so the build writes the headers a static host must send next to the bundle:

- `dist/_headers` for Netlify or Cloudflare Pages (served as is).
- `dist/security-headers.nginx.conf` for nginx (`include` it in the `server` block that serves `dist/`).
- Any other host: copy the pairs from either file into its header settings.

The set is a strict CSP (`default-src 'self'`, script only from the site and `checkout.razorpay.com`, `frame-ancestors 'none'`, connect to the API origin, the Reverb `wss://` host, Agora and Razorpay), `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera and microphone for this origin only) and HSTS. `frame-ancestors` only works as an HTTP header, so the host must send these; a `<meta>` tag cannot replace them. The CSP is built from the same `VITE_*` values as the bundle, so build with the real production values.

A production `vite build` refuses to run unless these are set (`LUVZY_ALLOW_INCOMPLETE_BUILD=1` skips the check for a throwaway local build):

- `VITE_API_BASE_URL`: an `https://` URL. The bundle never guesses `http://host:8002` in production, and the realtime socket always uses TLS.
- `VITE_ANDROID_APP_PACKAGE`: the Android application id. The "Open LUVZY app" link then carries `package=<id>`, so another app registering the `luvzy://` scheme cannot receive the tap. `VITE_PLAY_STORE_URL` must use the same id.
- `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT` for realtime (`VITE_REVERB_SCHEME` is ignored in production).

Browsers cannot block screenshots or screen recording of a web page, so the website has no such protection (the Android app can set `FLAG_SECURE`).

## Checks

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test
pnpm build
pnpm test:e2e
```

Playwright uses installed Google Chrome (`channel: chrome`) because the available Playwright Chromium build does not support macOS 13 on this machine.

## Project notes

- [Architecture](ARCHITECTURE.md)
- [Prototype parity and limitations](PROTOTYPE_PARITY.md)
- [Development plan](DEVELOPMENT_PLAN.md)
- [Laravel API integration plan](API_INTEGRATION_PLAN.md)
- [Security and performance review](SECURITY_PERFORMANCE_REVIEW.md)

Local activity is stored in versioned browser storage under `luvzy-react-demo-v1`. Clear the demo data through the account screen or clear this site's browser storage.
