# RainSure - Mutual Drought Insurance Pool
RainSure is a Soroban smart contract that coordinates farmer-funded drought protection with instant USDC payouts.

## Problem
Dodong, a 47-year-old banana grower in Barangay Tamayong, Calinan, Davao City, loses 60% of his harvest when a prolonged dry spell hits. His government crop insurance claim can take around 10 months, requires paper-heavy processing, and forces emergency asset sales just to restart the next planting cycle.

## Solution
RainSure lets cooperative members contribute fixed 5 USDC premiums to a shared drought pool.  
When an oracle confirms drought conditions, the contract distributes the pool back to enrolled farmers using transparent on-chain rules, while collecting a 3% platform fee on premiums and payouts.

## Timeline
1. **Pool setup**: Admin initializes season window, oracle, fee wallet, token, and premium configuration.
2. **Enrollment window**: Farmers enroll once by paying the fixed premium.
3. **Drought confirmation**: Oracle triggers drought payout.
4. **Settlement**: Contract sends net payout shares to all enrolled farmers and closes the season.

## Stellar Features Used
- Soroban smart contracts for pool state and rule enforcement
- Stellar USDC token transfers through Soroban token client
- Low-cost on-chain coordination for micro-premiums and pro-rata payouts

## Vision and Purpose
Replace delayed paper-based crop insurance with a faster, transparent, farmer-owned coordination layer that can settle drought support on-chain in minutes.

## Prerequisites
- Rust (stable)
- Soroban CLI v23+
- Funded Stellar testnet account

## Build
```bash
soroban contract build
```

## Test
```bash
cargo test
```

## Deploy to Testnet
```bash
soroban contract deploy \
  --wasm target/wasm32v1-none/release/rain_sure.wasm \
  --source deployer \
  --network testnet
```

## Sample CLI Invocation (MVP Function: `enroll`)
```bash
soroban contract invoke \
  --id <CONTRACT_ID> \
  --source farmer \
  --network testnet \
  -- enroll \
  --farmer GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF
```

## License
MIT
