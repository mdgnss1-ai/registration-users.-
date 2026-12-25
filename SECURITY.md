# Security

## Protecting local data

Registration records and password hashes are written to `data/shield-store.json`. Keep the entire `data/` directory private, restrict filesystem access on the host, and make encrypted backups if the records must be retained. Do not send user records or passwords through GitHub issues.

## Deploying safely

- Deploy behind HTTPS.
- Set a long, random `SESSION_SECRET` and a strong `ADMIN_PASSCODE` in the hosting provider's secret manager.
- Keep `.env` files, API keys, admin passcodes, session secrets, and database exports out of version control.
- Put the project repository on GitHub in private mode.
- Do not expose the app to real users until the host, persistence, backups, and access controls are configured for the data you collect.

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the repository owner. Do not include live credentials or personal user data in a public issue.
