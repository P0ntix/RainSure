# RainSure Shared Package

Shared code for cross-service consistency:
- domain types (`PoolState`, enrollment status, payout summaries)
- constants (stroop conversions, basis points, fee defaults)
- validation and serialization helpers

Current module:
- [`constants.mjs`](D:/Repository/RainSure/packages/shared/constants.mjs)

This package should be imported by web, API, and oracle modules.
