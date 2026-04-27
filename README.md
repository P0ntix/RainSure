# RainSure

RainSure is a mutual drought insurance platform for smallholder banana farmers in Barangay Tamayong, Calinan, Davao City.  
This repository is organized as a product monorepo with Soroban smart contracts, oracle services, API services, and app clients.

Testnet wallet used in this project:
`GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5`

## Run Testnet Console

1. Prepare Stellar identities (example):
   ```bash
   stellar keys add deployer
   stellar keys add admin
   stellar keys add oracle
   stellar keys add farmer1
   ```
2. Fund testnet identities (example):
   ```bash
   stellar keys fund deployer --network testnet
   stellar keys fund admin --network testnet
   stellar keys fund oracle --network testnet
   stellar keys fund farmer1 --network testnet
   ```
3. Set environment values (see [`.env.example`](D:/Repository/RainSure/services/api/.env.example)).
   - Set `RAINSURE_TOKEN_ADDRESS` to your testnet USDC token contract id.
   - Set signer env vars (`RAINSURE_DEPLOY_SOURCE`, `RAINSURE_ADMIN_SOURCE`, `RAINSURE_ORACLE_SOURCE`).
4. Start the API + UI console:
   ```bash
   npm run dev
   ```
5. Open:
   `http://localhost:4300`

All operations in the console are real Stellar testnet commands via `stellar` CLI.

If network health shows red, set `RAINSURE_RPC_URL` and `RAINSURE_NETWORK_PASSPHRASE`
in your environment to point at your preferred testnet RPC provider.

## Repository Guide

1. Smart contract code lives in [`contracts/`](D:/Repository/RainSure/contracts/README.md).
2. System design lives in [`docs/ARCHITECTURE.md`](D:/Repository/RainSure/docs/ARCHITECTURE.md).
3. Repository layout and ownership live in [`docs/PROJECT_STRUCTURE.md`](D:/Repository/RainSure/docs/PROJECT_STRUCTURE.md).
