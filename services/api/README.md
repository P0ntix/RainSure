# RainSure API Service

Testnet gateway service for RainSure.

This service:
1. Runs real `stellar` CLI commands (no mock state).
2. Builds/deploys/invokes the RainSure Soroban contract on Stellar testnet.
3. Serves the operations frontend from `apps/web/`.

## Environment

Copy [`.env.example`](D:/Repository/RainSure/services/api/.env.example) values into your shell environment.

Important values:
- `RAINSURE_CONTRACT_ID`
- `RAINSURE_TOKEN_ADDRESS`
- `RAINSURE_ADMIN_SOURCE`
- `RAINSURE_ORACLE_SOURCE`
- `RAINSURE_DEPLOY_SOURCE`
- `RAINSURE_RPC_URL` (optional provider override)
- `RAINSURE_NETWORK_PASSPHRASE` (optional provider override)

## Run

```bash
npm run dev
```

Open:
`http://localhost:4300`

If health checks fail due TLS/certificate issues from default network config, set:
- `RAINSURE_RPC_URL`
- `RAINSURE_NETWORK_PASSPHRASE`

## API Endpoints

- `GET /api/health`
- `GET /api/config`
- `POST /api/config`
- `POST /api/contract/build`
- `POST /api/contract/deploy`
- `POST /api/contract/init`
- `POST /api/contract/enroll`
- `POST /api/contract/trigger-drought`
- `GET /api/contract/state`
- `GET /api/contract/farmers`
- `GET /api/contract/farmer-status?farmer=G...`
- `GET /api/token/asset-id?asset=USDC:G...`
