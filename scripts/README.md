# RainSure Scripts

Utility scripts for repository workflows:
- local setup
- lint/test/build helpers
- deployment helpers

Keep scripts idempotent and CI-safe where possible.

## Testnet Operations

Use [testnet.ps1](D:/Repository/RainSure/scripts/testnet.ps1) for real testnet calls.

Examples:

```powershell
.\scripts\testnet.ps1 -Action build
```

```powershell
.\scripts\testnet.ps1 -Action deploy -SourceAccount deployer
```

```powershell
.\scripts\testnet.ps1 -Action init `
  -ContractId <CONTRACT_ID> `
  -SourceAccount admin `
  -TokenAddress <USDC_TOKEN_CONTRACT_ID>
```
