# RainSure Oracle Service

Oracle trigger helper for testnet operations.

Script:
- [simulated-oracle.mjs](D:/Repository/RainSure/services/oracle/simulated-oracle.mjs)

Required env vars:
- `RAINSURE_CONTRACT_ID`
- `RAINSURE_ORACLE_SOURCE`
- `RAINSURE_ORACLE_ADDRESS` (optional, defaults to project wallet)

Run:

```bash
node services/oracle/simulated-oracle.mjs
```

This sends a real `trigger_drought` invocation via the API gateway.
