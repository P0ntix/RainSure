param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("build", "deploy", "init", "state", "farmers", "enroll", "trigger", "asset-id")]
  [string]$Action,

  [string]$Network = "testnet",
  [string]$ContractId = "",
  [string]$TokenAddress = "",
  [string]$SourceAccount = "",
  [string]$OracleAddress = "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5",
  [string]$AdminAddress = "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5",
  [string]$PlatformFeeWallet = "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5",
  [string]$FarmerAddress = "",
  [string]$Asset = "",
  [string]$Alias = "rain_sure",
  [int64]$PremiumAmount = 50000000,
  [int64]$FeeRateBps = 300,
  [int64]$SeasonStart = 1700000000,
  [int64]$SeasonEnd = 1700086400
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $RepoRoot "contracts\Cargo.toml"
$WasmPath = Join-Path $RepoRoot "contracts\target\wasm32v1-none\release\rain_sure.wasm"
$DefaultBin = "C:\Program Files (x86)\Stellar CLI\stellar.exe"
$StellarBin = if ($env:RAINSURE_STELLAR_BIN) { $env:RAINSURE_STELLAR_BIN } elseif (Test-Path $DefaultBin) { $DefaultBin } else { "stellar" }

function Run-Stellar {
  param([string[]]$CliArgs)
  Write-Host ">> $StellarBin $($CliArgs -join ' ')" -ForegroundColor Cyan
  & $StellarBin @CliArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Stellar CLI command failed."
  }
}

switch ($Action) {
  "build" {
    Run-Stellar -CliArgs @(
      "contract", "build",
      "--manifest-path", $ManifestPath,
      "--package", "rain_sure",
      "--profile", "release"
    )
  }

  "deploy" {
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) {
      throw "deploy requires -SourceAccount (identity alias or secret)."
    }
    if (-not (Test-Path $WasmPath)) {
      throw "WASM not found at $WasmPath. Run build first."
    }
    Run-Stellar -CliArgs @(
      "contract", "deploy",
      "--wasm", $WasmPath,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--alias", $Alias,
      "--optimize"
    )
  }

  "init" {
    if ([string]::IsNullOrWhiteSpace($ContractId)) { throw "init requires -ContractId." }
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) { throw "init requires -SourceAccount (admin signer)." }
    if ([string]::IsNullOrWhiteSpace($TokenAddress)) { throw "init requires -TokenAddress." }

    Run-Stellar -CliArgs @(
      "contract", "invoke",
      "--id", $ContractId,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--send", "yes",
      "--",
      "init",
      "--admin", $AdminAddress,
      "--oracle", $OracleAddress,
      "--platform_fee_wallet", $PlatformFeeWallet,
      "--token", $TokenAddress,
      "--premium_amount", "$PremiumAmount",
      "--fee_rate_bps", "$FeeRateBps",
      "--season_start", "$SeasonStart",
      "--season_end", "$SeasonEnd"
    )
  }

  "state" {
    if ([string]::IsNullOrWhiteSpace($ContractId)) { throw "state requires -ContractId." }
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) { throw "state requires -SourceAccount." }
    Run-Stellar -CliArgs @(
      "contract", "invoke",
      "--id", $ContractId,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--send", "no",
      "--",
      "get_pool_state"
    )
  }

  "farmers" {
    if ([string]::IsNullOrWhiteSpace($ContractId)) { throw "farmers requires -ContractId." }
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) { throw "farmers requires -SourceAccount." }
    Run-Stellar -CliArgs @(
      "contract", "invoke",
      "--id", $ContractId,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--send", "no",
      "--",
      "get_farmers"
    )
  }

  "enroll" {
    if ([string]::IsNullOrWhiteSpace($ContractId)) { throw "enroll requires -ContractId." }
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) { throw "enroll requires -SourceAccount (farmer signer)." }
    if ([string]::IsNullOrWhiteSpace($FarmerAddress)) { throw "enroll requires -FarmerAddress." }
    Run-Stellar -CliArgs @(
      "contract", "invoke",
      "--id", $ContractId,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--send", "yes",
      "--",
      "enroll",
      "--farmer", $FarmerAddress
    )
  }

  "trigger" {
    if ([string]::IsNullOrWhiteSpace($ContractId)) { throw "trigger requires -ContractId." }
    if ([string]::IsNullOrWhiteSpace($SourceAccount)) { throw "trigger requires -SourceAccount (oracle signer)." }
    Run-Stellar -CliArgs @(
      "contract", "invoke",
      "--id", $ContractId,
      "--source-account", $SourceAccount,
      "--network", $Network,
      "--send", "yes",
      "--",
      "trigger_drought",
      "--caller", $OracleAddress
    )
  }

  "asset-id" {
    if ([string]::IsNullOrWhiteSpace($Asset)) {
      throw "asset-id requires -Asset (e.g. USDC:G...)."
    }
    Run-Stellar -CliArgs @(
      "contract", "id", "asset",
      "--asset", $Asset,
      "--network", $Network
    )
  }
}
