# COMPOUND

Personal finance and capital-management app focused on cash-flow control, deliberate saving, and long-term asset tracking.

## Stack
- React + TypeScript + Vite
- Capacitor Android shell (application ID: `com.compound.finance`)
- Installable PWA for iPhone Safari
- IndexedDB local persistence (repository abstraction)
- Vitest for financial-domain tests

## Development
- `npm install`
- `npm run dev`
- `npm test`
- `npm run build`

The first implementation milestone is a local-only app shell and currency-safe domain foundation. There is no sign-in, Supabase integration, or cloud sync in v0.1. Records are designed for future sync using UUIDs and canonical timestamps.

## Android
After dependencies are installed:
- `npm run build`
- `npx cap add android` (one-time platform generation)
- `npx cap sync android`
- `npx cap open android`

Release signing must use a private keystore that is never committed to this repository. Keep the application ID stable for in-place upgrades.
