# GlobalBet

A deployable Node.js/Express website starter for an international sports platform. The current build includes a responsive public website, customer registration/login, secure password hashing, server-side sessions, account profile, basic KYC submission workflow, SQLite persistence, role-protected administration API routes, audit logging, and explicit server-side locks for betting and payment functions.

## Important launch restrictions

This repository does **not** contain a working bookmaker, Binance Pay integration, custody/wallet provider, identity-document verification provider, live odds feed, or production payout rail. Those services require contracts, credentials, provider approval, security review, and jurisdiction-specific gambling licences. The API intentionally rejects deposits, withdrawals and bets until those integrations are implemented. Do not enable the environment flags merely to bypass the checks.

The KYC form in this starter collects basic identity details only. It is not a full KYC solution and does not verify an identity document or independently establish age. Integrate a reputable KYC provider before any regulated service is offered.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```bash
cp .env.example .env
npm install
```

Set a strong random `SESSION_SECRET` in `.env` (at least 32 characters), then:

```bash
npm start
```

Open http://localhost:3000.

## Create the first administrator

Before the first start, set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in `.env`. The password must be at least 14 characters. The administrator is created only if that email does not already exist. Remove `INITIAL_ADMIN_PASSWORD` from the environment after initial setup. There is no public administrator registration.

The protected admin API routes are:
- `GET /api/admin/users`
- `GET /api/admin/withdrawals`
- `GET /api/admin/audit`
- `POST /api/admin/kyc/:id/review`

A complete administrator user interface and full withdrawal workflow still need to be built before production use.

## Implement before production

1. Obtain bookmaker licences and legal advice in every intended operating jurisdiction; configure geolocation and country restrictions.
2. Complete a security architecture review, penetration test, incident response plan, backups, monitoring and disaster recovery.
3. Add email verification, password reset, MFA, CSRF/origin protections, device/session management and customer support workflows.
4. Integrate a certified KYC/age-verification provider and document retention controls.
5. Obtain written Binance Pay merchant approval for the exact business model. Implement the official merchant API, signed callback verification, idempotency, reconciliation and refunds. Never store provider secrets in frontend code.
6. Integrate a licensed sports data provider and a compliant sportsbook/betting engine, including settlement, voids, limits, exposure controls and audit trails.
7. Integrate a regulated custody/payout provider and implement the full manual withdrawal review, approval, rejection, reserve/release and reconciliation lifecycle.
8. Add responsible gambling controls: deposit/loss/time limits, cooling-off, self-exclusion, risk monitoring and support escalation.
9. Replace local SQLite with a managed production database, add migrations, encrypted backups, secrets management, TLS, WAF and production logging.
10. Conduct independent compliance and security testing before enabling any real-money service.

## Environment variables

See `.env.example`. Keep `BETTING_ENABLED`, `DEPOSITS_ENABLED` and `WITHDRAWALS_ENABLED` set to `false` until the respective complete integration and legal approvals have been verified. In this starter, the corresponding endpoints remain fail-closed even if the flags are changed; the actual service adapters still need implementation.

## Notes

- The wallet API currently returns persisted wallet/ledger records; no public route can credit a wallet.
- Amounts are represented in minor units in the database schema.
- Sessions are stored as SHA-256 hashes and cookies are HttpOnly, SameSite=Lax, and Secure in production.
- This is a foundation for further engineering, not a certified or production-ready gambling system.
