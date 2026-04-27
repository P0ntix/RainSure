# RainSure - Mutual Drought Insurance Pool

Testnet wallet used for this project:
`GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5`

## Problem
Dodong, a 47-year-old banana grower in Barangay Tamayong, Calinan, Davao City, loses 60% of his harvest when a prolonged dry spell sweeps the district; his government crop insurance (PCIC) claim takes 10 months, requiring three notarized forms and a face-to-face visit to the regional office, pushing him to sell a carabao at a distress price just to cover the next cycle's fertiliser.

## Solution
Dodong pays a 5 USDC premium into a fully farmer-owned mutual drought pool via a cooperative web app; a Soroban contract holds all premiums, and when a PAGASA oracle confirms the dry-spell threshold, the contract instantly pays every affected farmer up to 50 USDC - or a proportional share otherwise - while the app earns a 3% fee on each premium and each payout, turning every season's premiums into a self-sustaining, trustless safety net that requires zero outside capital.

## Stellar Features Used
- USDC transfers
- Soroban smart contracts (mutual pool, parametric trigger, batch distribution, fee collection)

## Vision and Purpose
Replace slow, paper-heavy government crop insurance with a trustless, instant, farmer-owned parametric pool where every premium and payout is transparent on-chain.

## Prerequisites
- Rust (latest stable)
- Stellar CLI (includes Soroban commands)
- Stellar testnet account funded via Friendbot

## Build
```bash
stellar contract build --manifest-path contracts/Cargo.toml --package rain_sure --profile release
```

## Test
```bash
cargo test
```

## Deploy to Testnet
```bash
stellar contract deploy \
  --wasm contracts/target/wasm32-unknown-unknown/release/rain_sure.wasm \
  --source-account deployer \
  --network testnet
```

## Sample CLI Invocations

### 1. Init pool
```bash
stellar contract invoke \
  --id <CONTRACT_ID> \
  --source-account admin \
  --network testnet \
  --send yes \
  -- init \
  --admin GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5 \
  --oracle <ORACLE_ADDRESS> \
  --platform_fee_wallet GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5 \
  --token <USDC_TOKEN_ADDRESS> \
  --premium_amount 50000000 \
  --fee_rate_bps 300 \
  --season_start 1700000000 \
  --season_end 1700086400
```

### 2. Enroll farmer
```bash
stellar contract invoke \
  --id <CONTRACT_ID> \
  --source-account farmer \
  --network testnet \
  --send yes \
  -- enroll \
  --farmer <FARMER_ADDRESS>
```

### 3. Trigger drought (oracle only)
```bash
stellar contract invoke \
  --id <CONTRACT_ID> \
  --source-account oracle \
  --network testnet \
  --send yes \
  -- trigger_drought \
  --caller <ORACLE_ADDRESS>
```

### 4. Check pool state
```bash
stellar contract invoke \
  --id <CONTRACT_ID> \
  --source-account <READ_SOURCE> \
  --network testnet \
  --send no \
  -- get_pool_state
```

## License
MIT
