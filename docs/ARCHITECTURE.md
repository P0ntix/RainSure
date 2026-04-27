# RainSure Architecture

## 1) High-Level Components

1. **Soroban Contract Layer (`contracts/`)**
   - Owns pool state, enrollments, fee routing, and drought payouts.
   - Enforces role checks (`Admin`, `Oracle`) and one-season pool lifecycle.

2. **Oracle Service (`services/oracle/`)**
   - Pulls climate signals (e.g., PAGASA drought threshold inputs).
   - Signs and submits `trigger_drought` transactions when trigger conditions are met.

3. **API Service (`services/api/`)**
   - Handles app-facing APIs for cooperative dashboards and farmer views.
   - Executes real `stellar` CLI commands for build/deploy/invoke/read.
   - Does not hold contract balances; keys remain in local Stellar CLI identities.

4. **Web Client (`apps/web/`)**
   - Farmer enrollment UI and cooperative operator interface.
   - Calls Soroban contract methods via wallet-enabled transactions.
   - Displays live pool state, farmer count, and payout status.

5. **Shared Package (`packages/shared/`)**
   - Shared types, constants (stroop units, fee bps), and validation helpers.
   - Reused by API, oracle, and frontend for consistent business rules.

## 2) Core On-Chain Flow

1. Admin initializes pool via `init`.
2. Farmers enroll via `enroll`:
   - Farmer pays premium.
   - Contract forwards platform fee.
   - Remaining funds stay in pool.
3. Oracle triggers drought via `trigger_drought`.
4. Contract computes current pool balance and pays equal share to enrolled farmers.
5. Pool is closed (`is_active = false`, `is_triggered = true`).

## 3) Security Boundaries

1. **Contract is source of truth for money movement.**
2. **Oracle key is high-risk and must be isolated** (dedicated signer, key rotation policy).
3. **Admin key scope is limited to initialization/governance actions.**
4. **Off-chain services are advisory, not custodial** (cannot move pooled funds directly).

## 4) Data Model Ownership

- On-chain:
  - Pool configuration
  - Enrollment set/list
  - Trigger status
  - Pool balance (token contract balance of contract address)
- Off-chain:
  - Analytics and reporting
  - Notification history
  - Climate data ingestion logs

## 5) Deployment Topology (Recommended)

1. Soroban contract deployed to Stellar testnet/mainnet.
2. Oracle service runs as a scheduled worker (with observability and alerting).
3. API service runs as stateless service behind HTTPS.
4. Web app deployed as static+SSR frontend connected to wallet providers.
