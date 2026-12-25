# Registration and Shield Dashboard

A React and Express application for user registration, session handling, and an administrator dashboard for reviewing registration activity.

## Requirements

- Node.js 20 or later
- npm

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set the values you need.
3. Start the app with `npm run dev` and open `http://localhost:3000`.

The server stores user records, password hashes, registration events, and dashboard settings in `data/shield-store.json`. The `data/` directory is ignored by Git. Back it up securely if you need to preserve registrations; do not commit or share it.

## Configuration

- `SESSION_SECRET`: set a random value of at least 32 characters in deployed environments. If omitted, sessions become invalid after each server restart.
- `ADMIN_PASSCODE`: optional administrator passcode. Keep it in the deployment provider's secret settings, never in source control.
- `GEMINI_API_KEY`: optional unless the AI features are used. Keep it private.
- `REDIRECT_URL` and `WALL_LINK`: optional deployment destinations.
- `TRUST_PROXY`: enable only when the app runs behind a trusted reverse proxy.

## Security notes

- Use a private GitHub repository for this project.
- Never commit `.env`, `data/`, credentials, or user exports. `.env.example` is only a template.
- Use HTTPS in production and set secrets through your host's secret manager.
- The current JSON file store is intended for a small single-instance deployment. Use a managed database with backups and access controls before handling production user data at scale.
- Review `SECURITY.md` before deploying.
