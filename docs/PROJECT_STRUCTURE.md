# RainSure Project Structure

```text
RainSure/
|- README.md
|- package.json
|- contracts/
|  |- Cargo.toml
|  |- README.md
|  `- src/
|     |- lib.rs
|     `- test.rs
|- apps/
|  `- web/
|     |- README.md
|     |- index.html
|     |- app.js
|     `- styles.css
|- services/
|  |- api/
|  |  |- README.md
|  |  |- .env.example
|  |  `- server.mjs
|  `- oracle/
|     |- README.md
|     `- simulated-oracle.mjs
|- packages/
|  `- shared/
|     |- README.md
|     `- constants.mjs
|- infra/
|  `- README.md
|- scripts/
|  |- README.md
|  |- demo-run.mjs
|  `- testnet.ps1
`- docs/
   |- ARCHITECTURE.md
   `- PROJECT_STRUCTURE.md
```

## Folder Responsibilities

- `contracts/`: Soroban smart contract source, tests, and contract docs.
- `apps/web/`: Testnet operations frontend.
- `services/api/`: Stellar CLI gateway API for real testnet commands.
- `services/oracle/`: Oracle helper scripts.
- `packages/shared/`: Shared constants and common modules.
- `infra/`: Environment and infrastructure notes.
- `scripts/`: Helper scripts for build, deploy, and testnet operations.
- `docs/`: Architecture and project documentation.
