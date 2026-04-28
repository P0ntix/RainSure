import http from "node:http";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const webRoot = path.join(repoRoot, "apps", "web");
const manifestPath = path.join(repoRoot, "contracts", "Cargo.toml");
const wasmPath = path.join(
  repoRoot,
  "contracts",
  "target",
  "wasm32v1-none",
  "release",
  "rain_sure.wasm",
);

const PORT = Number.parseInt(process.env.PORT || "4300", 10);
const DEFAULT_WALLET =
  "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5";

const nowTs = () => Math.floor(Date.now() / 1000);
const maybeJson = (text) => {
  try {
    return JSON.parse(text);
  } catch (_err) {
    return null;
  }
};

const resolveStellarBinary = () => {
  const envBin = process.env.RAINSURE_STELLAR_BIN;
  if (envBin?.trim()) {
    return envBin.trim();
  }
  const windowsDefault = "C:\\Program Files (x86)\\Stellar CLI\\stellar.exe";
  if (fs.existsSync(windowsDefault)) {
    return windowsDefault;
  }
  return "stellar";
};

const runtime = {
  adminAddress: process.env.RAINSURE_ADMIN_ADDRESS || DEFAULT_WALLET,
  adminSource: process.env.RAINSURE_ADMIN_SOURCE || "",
  contractId: process.env.RAINSURE_CONTRACT_ID || "",
  deploySource: process.env.RAINSURE_DEPLOY_SOURCE || "",
  feeRateBps: Number.parseInt(process.env.RAINSURE_FEE_BPS || "300", 10),
  network: process.env.RAINSURE_NETWORK || "testnet",
  networkPassphrase: process.env.RAINSURE_NETWORK_PASSPHRASE || "",
  oracleAddress: process.env.RAINSURE_ORACLE_ADDRESS || DEFAULT_WALLET,
  oracleSource: process.env.RAINSURE_ORACLE_SOURCE || "",
  platformFeeWallet: process.env.RAINSURE_PLATFORM_WALLET || DEFAULT_WALLET,
  premiumAmount: Number.parseInt(process.env.RAINSURE_PREMIUM || "50000000", 10),
  readSource:
    process.env.RAINSURE_READ_SOURCE ||
    process.env.RAINSURE_ADMIN_SOURCE ||
    DEFAULT_WALLET,
  seasonEnd: Number.parseInt(
    process.env.RAINSURE_SEASON_END || String(nowTs() + 60 * 60 * 24 * 30),
    10,
  ),
  seasonStart: Number.parseInt(
    process.env.RAINSURE_SEASON_START || String(nowTs() - 60 * 5),
    10,
  ),
  rpcUrl: process.env.RAINSURE_RPC_URL || "",
  stellarBin: resolveStellarBinary(),
  tokenAddress: "",
};

const proofChallenges = new Map();
const nativeTokenAddressCache = new Map();

const withToolPath = () => {
  const userProfile = process.env.USERPROFILE || "";
  const cargoBin = userProfile ? path.join(userProfile, ".cargo", "bin") : "";
  const pathParts = [cargoBin, process.env.PATH || ""].filter(Boolean);
  return {
    ...process.env,
    PATH: pathParts.join(path.delimiter),
  };
};

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const ensure = (condition, message, status = 400) => {
  if (!condition) {
    const err = new Error(message);
    err.status = status;
    throw err;
  }
};

const isPublicKey = (value) => /^G[A-Z0-9]{55}$/.test((value || "").trim());
const isLikelySecret = (value) => /^S[A-Z0-9]{55}$/.test((value || "").trim());

const parseJsonBody = async (req) => {
  let body = "";
  for await (const chunk of req) {
    body += chunk.toString("utf-8");
  }
  if (!body.trim()) {
    return {};
  }
  try {
    return JSON.parse(body);
  } catch (_error) {
    const err = new Error("Invalid JSON body.");
    err.status = 400;
    throw err;
  }
};

const safeAlias = (input, fallback) => {
  const normalized = (input || fallback || "").trim().toLowerCase();
  const cleaned = normalized.replace(/[^a-z0-9_-]/g, "_");
  return cleaned || fallback;
};

const runStellar = async (args) => {
  try {
    const { stdout, stderr } = await execFileAsync(runtime.stellarBin, args, {
      cwd: repoRoot,
      env: withToolPath(),
      maxBuffer: 1024 * 1024 * 12,
      windowsHide: true,
    });
    const out = stdout.trim();
    const err = stderr.trim();
    return {
      args,
      parsed: maybeJson(out),
      stderr: err,
      stdout: out,
    };
  } catch (error) {
    const out = error.stdout?.toString().trim() || "";
    const err = error.stderr?.toString().trim() || error.message;
    const command = [runtime.stellarBin, ...args].join(" ");
    const cliMessage = `${err}\n${out}`.toLowerCase();
    const likelyUserOrInputError =
      cliMessage.includes("❌ error:") ||
      cliMessage.includes("invalid") ||
      cliMessage.includes("missing") ||
      cliMessage.includes("not found") ||
      cliMessage.includes("already") ||
      cliMessage.includes("unauthorized");
    const wrapped = new Error(`Stellar CLI failed.\n${command}\n${err || out}`);
    wrapped.status = likelyUserOrInputError ? 400 : 500;
    wrapped.details = {
      args,
      stderr: err,
      stdout: out,
    };
    throw wrapped;
  }
};

const resolveAddress = async (sourceOrAddress) => {
  const value = (sourceOrAddress || "").trim();
  ensure(value, "Missing source or address.");
  if (isPublicKey(value)) {
    return value;
  }
  ensure(!isLikelySecret(value), "Use identity alias or public key; raw secret key is not supported here.");
  const result = await runStellar(["keys", "public-key", value]);
  const address = result.stdout.trim();
  ensure(isPublicKey(address), `Unable to resolve Stellar address from source "${value}".`);
  return address;
};

const getNativeTokenAddress = async (network) => {
  const resolvedNetwork = network || runtime.network;
  const cached = nativeTokenAddressCache.get(resolvedNetwork);
  if (cached) {
    return cached;
  }

  const result = await runStellar([
    "contract",
    "id",
    "asset",
    "--asset",
    "native",
    ...rpcArgs(resolvedNetwork),
  ]);

  const token = result.stdout
    .split(/\s+/)
    .map((s) => s.trim())
    .find((item) => /^C[A-Z0-9]{55}$/.test(item));

  ensure(token, "Unable to resolve native XLM token contract ID.");
  nativeTokenAddressCache.set(resolvedNetwork, token);
  return token;
};

const fundWithFriendbot = async (publicKey) => {
  const response = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`,
  );
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Friendbot funding failed: ${text || response.statusText}`);
  }
  return response.json();
};

const ensureSourceIdentity = async (sourceValue, network) => {
  const value = (sourceValue || "").trim();
  ensure(value, "Missing source value.");
  if (isPublicKey(value) || isLikelySecret(value)) {
    return value;
  }

  try {
    await resolveAddress(value);
    return value;
  } catch (_err) {
    await runStellar(["keys", "generate", value, "--network", network]);
    if (network === "testnet") {
      const newAddress = await resolveAddress(value);
      await fundWithFriendbot(newAddress).catch(() => {});
    }
    return value;
  }
};

const runCargo = async (args) => {
  try {
    const { stdout, stderr } = await execFileAsync("cargo", args, {
      cwd: repoRoot,
      env: withToolPath(),
      maxBuffer: 1024 * 1024 * 12,
      windowsHide: true,
    });
    return {
      args,
      parsed: maybeJson(stdout.trim()),
      stderr: stderr.trim(),
      stdout: stdout.trim(),
    };
  } catch (error) {
    const out = error.stdout?.toString().trim() || "";
    const err = error.stderr?.toString().trim() || error.message;
    const wrapped = new Error(`Cargo failed.\ncargo ${args.join(" ")}\n${err || out}`);
    wrapped.status = 500;
    wrapped.details = {
      args,
      stderr: err,
      stdout: out,
    };
    throw wrapped;
  }
};

const sendJson = (res, status, payload) => {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "Content-Length": Buffer.byteLength(body),
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(body);
};

const invokeContract = async ({
  fnName,
  fnArgs = [],
  sendMode = "default",
  sourceAccount,
  contractId,
  network,
}) => {
  const resolvedContract = contractId || runtime.contractId;
  const resolvedNetwork = network || runtime.network;
  const resolvedSource = sourceAccount || runtime.readSource;

  ensure(resolvedContract, "Missing contract ID.");
  ensure(resolvedSource, "Missing source account (alias/secret/public key).");

  const args = [
    "contract",
    "invoke",
    "--id",
    resolvedContract,
    "--source-account",
    resolvedSource,
    ...rpcArgs(resolvedNetwork),
    "--send",
    sendMode,
    "--",
    fnName,
    ...fnArgs,
  ];
  return runStellar(args);
};

const rpcArgs = (network) => {
  const args = [];
  if (runtime.rpcUrl) {
    args.push("--rpc-url", runtime.rpcUrl);
  } else {
    args.push("--network", network || runtime.network);
  }
  if (runtime.networkPassphrase) {
    args.push("--network-passphrase", runtime.networkPassphrase);
  }
  return args;
};

const maybeCaptureContractId = (stdout) => {
  const token = stdout.split(/\s+/).find((item) => /^C[A-Z0-9]{55}$/.test(item));
  if (token) {
    runtime.contractId = token;
  }
  return token || "";
};

const deriveFriendlyHint = (pathname, message = "") => {
  const text = String(message || "");

  if (text.includes("Failed to find config identity")) {
    return "Signer alias not found. Create it first with `stellar keys generate <alias> --network testnet`, then fund it with Friendbot if needed.";
  }

  if (text.includes("Error(Contract, #2)") && pathname === "/api/contract/enroll") {
    return "Pool is inactive. Create/initialize the pool first, or use a fresh contract if this one was already triggered.";
  }

  if (
    text.includes("Error(WasmVm, InvalidAction)") &&
    (pathname === "/api/contract/state" || text.includes("get_pool_state"))
  ) {
    return "Pool state cannot be read yet. This usually means the contract has not been initialized.";
  }

  return "";
};

const explorerLinks = (network, contractId) => {
  const resolvedNetwork = (network || runtime.network || "testnet").toLowerCase();
  const stellarExpertNetwork = resolvedNetwork === "mainnet" ? "public" : "testnet";
  return {
    labContractExplorer: `https://lab.stellar.org/smart-contracts/contract-explorer?network=${encodeURIComponent(resolvedNetwork)}&contractId=${encodeURIComponent(contractId)}`,
    stellarExpertContract: `https://stellar.expert/explorer/${stellarExpertNetwork}/contract/${encodeURIComponent(contractId)}`,
    stellarChainLiquidityPools: "https://stellarchain.io/liquidity-pools",
  };
};

const handleApi = async (req, res, pathname, url) => {
  if (req.method === "GET" && pathname === "/api/health") {
    const networkHealth = await runStellar([
      "network",
      "health",
      ...rpcArgs(runtime.network),
    ]);
    const combined = `${networkHealth.stdout}\n${networkHealth.stderr}`.toLowerCase();
    const isHealthy =
      !combined.includes("unhealthy") &&
      !combined.includes("failed") &&
      !combined.includes("error");
    sendJson(res, 200, {
      ok: isHealthy,
      network: runtime.network,
      runtime,
      stellar: networkHealth,
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/config") {
    try {
      runtime.tokenAddress = await getNativeTokenAddress(runtime.network);
    } catch (_err) {
      // Keep endpoint available even if RPC is temporarily unavailable.
    }
    sendJson(res, 200, { config: runtime });
    return;
  }

  if (req.method === "POST" && pathname === "/api/config") {
    const payload = await parseJsonBody(req);
    const { tokenAddress: _ignoredTokenAddress, ...rest } = payload;
    Object.assign(runtime, rest);
    try {
      runtime.tokenAddress = await getNativeTokenAddress(runtime.network);
    } catch (_err) {
      // Keep current value if native resolution is temporarily unavailable.
    }
    sendJson(res, 200, { message: "Runtime config updated.", config: runtime });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/build") {
    const build = await runCargo([
      "build",
      "--manifest-path",
      manifestPath,
      "--target",
      "wasm32v1-none",
      "--release",
      "--package",
      "rain_sure",
    ]);
    sendJson(res, 200, {
      message: "Contract build completed.",
      result: build,
      wasmPath,
      wasmExists: fs.existsSync(wasmPath),
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/deploy") {
    const payload = await parseJsonBody(req);
    const sourceAccount = payload.source_account || runtime.deploySource;
    const alias = payload.alias || "rain_sure";
    ensure(sourceAccount, "Missing source account for deployment.");

    const args = [
      "contract",
      "deploy",
      "--wasm",
      wasmPath,
      "--source-account",
      sourceAccount,
      ...rpcArgs(payload.network || runtime.network),
      "--alias",
      alias,
      "--optimize",
    ];
    const deploy = await runStellar(args);
    const contractId = maybeCaptureContractId(deploy.stdout);

    sendJson(res, 200, {
      message: "Contract deployed on testnet.",
      contractId,
      result: deploy,
      runtime,
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/onboarding/create-pool") {
    const payload = await parseJsonBody(req);
    const network = payload.network || runtime.network;
    const defaultAlias = safeAlias(payload.default_alias, "rainsure_operator");
    const rawDeploySource = payload.deploy_source || runtime.deploySource || defaultAlias;
    const rawAdminSource = payload.admin_source || runtime.adminSource || rawDeploySource;
    const rawOracleSource =
      payload.oracle_source || runtime.oracleSource || rawAdminSource;
    const readSource = payload.read_source || runtime.readSource || rawAdminSource;
    const token = await getNativeTokenAddress(network);

    const deploySource = await ensureSourceIdentity(rawDeploySource, network);
    const adminSource = await ensureSourceIdentity(rawAdminSource, network);
    const oracleSource = await ensureSourceIdentity(rawOracleSource, network);

    const premiumAmount = Number.parseInt(
      String(payload.premium_amount ?? runtime.premiumAmount),
      10,
    );
    const feeRateBps = Number.parseInt(
      String(payload.fee_rate_bps ?? runtime.feeRateBps),
      10,
    );
    const seasonStart = Number.parseInt(
      String(payload.season_start ?? runtime.seasonStart),
      10,
    );
    const seasonEnd = Number.parseInt(
      String(payload.season_end ?? runtime.seasonEnd),
      10,
    );

    ensure(Number.isFinite(premiumAmount) && premiumAmount > 0, "Invalid premium amount.");
    ensure(Number.isFinite(feeRateBps) && feeRateBps >= 0, "Invalid fee rate.");
    ensure(Number.isFinite(seasonStart) && Number.isFinite(seasonEnd), "Invalid season window.");

    const adminAddress = payload.admin_address || (await resolveAddress(adminSource));
    const oracleAddress = payload.oracle_address || (await resolveAddress(oracleSource));
    const platformFeeWallet =
      payload.platform_fee_wallet ||
      payload.admin_address ||
      runtime.platformFeeWallet ||
      adminAddress;

    const build = await runCargo([
      "build",
      "--manifest-path",
      manifestPath,
      "--target",
      "wasm32v1-none",
      "--release",
      "--package",
      "rain_sure",
    ]);

    const deploy = await runStellar([
      "contract",
      "deploy",
      "--wasm",
      wasmPath,
      "--source-account",
      deploySource,
      ...rpcArgs(network),
      "--alias",
      "rain_sure",
      "--optimize",
    ]);

    const contractId = maybeCaptureContractId(deploy.stdout);
    ensure(contractId, "Could not parse contract ID from deploy result.");

    const init = await invokeContract({
      fnName: "init",
      fnArgs: [
        "--admin",
        adminAddress,
        "--oracle",
        oracleAddress,
        "--platform_fee_wallet",
        platformFeeWallet,
        "--token",
        token,
        "--premium_amount",
        String(premiumAmount),
        "--fee_rate_bps",
        String(feeRateBps),
        "--season_start",
        String(seasonStart),
        "--season_end",
        String(seasonEnd),
      ],
      sendMode: "yes",
      sourceAccount: adminSource,
      contractId,
      network,
    });

    Object.assign(runtime, {
      adminAddress,
      adminSource,
      contractId,
      deploySource,
      feeRateBps,
      network,
      oracleAddress,
      oracleSource,
      platformFeeWallet,
      premiumAmount,
      readSource,
      seasonEnd,
      seasonStart,
      tokenAddress: token,
    });

    sendJson(res, 200, {
      message: "Pool created with auto build + deploy + init.",
      contractId,
      config: runtime,
      steps: {
        build,
        deploy,
        init,
      },
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/wallet/challenge") {
    const payload = await parseJsonBody(req);
    const publicKey = (payload.public_key || "").trim();
    ensure(isPublicKey(publicKey), "Invalid public key.");

    const nonce = crypto.randomUUID();
    const issuedAt = nowTs();
    const expiresAt = issuedAt + 300;
    const message = `RainSure wallet proof\npublic_key=${publicKey}\nnonce=${nonce}\nissued_at=${issuedAt}`;
    proofChallenges.set(publicKey, { expiresAt, message, nonce, used: false });

    sendJson(res, 200, {
      message: "Challenge generated.",
      challenge: {
        expires_at: expiresAt,
        message,
        nonce,
        public_key: publicKey,
      },
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/wallet/verify-proof") {
    const payload = await parseJsonBody(req);
    const publicKey = (payload.public_key || "").trim();
    const signature = (payload.signature || "").trim();
    const message = (payload.message || "").trim();

    ensure(isPublicKey(publicKey), "Invalid public key.");
    ensure(signature, "Missing signature.");
    ensure(message, "Missing message.");

    const cached = proofChallenges.get(publicKey);
    ensure(cached, "Challenge not found. Request a new challenge.");
    ensure(!cached.used, "Challenge already used. Request a new challenge.");
    ensure(cached.expiresAt >= nowTs(), "Challenge expired. Request a new challenge.");
    ensure(cached.message === message, "Challenge mismatch. Request a new challenge.");

    let verifyResult;
    try {
      verifyResult = await runStellar([
        "message",
        "verify",
        message,
        "--signature",
        signature,
        "--public-key",
        publicKey,
      ]);
    } catch (err) {
      const verifyErr = new Error(
        "Wallet proof verification failed. Reconnect wallet and generate a fresh proof.",
      );
      verifyErr.status = 400;
      verifyErr.details = err.details || null;
      throw verifyErr;
    }

    cached.used = true;
    proofChallenges.set(publicKey, cached);

    sendJson(res, 200, {
      message: "Wallet proof verified.",
      proof: {
        public_key: publicKey,
        verified: true,
      },
      result: verifyResult,
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/contract/state") {
    const read = await invokeContract({
      fnName: "get_pool_state",
      network: url.searchParams.get("network") || runtime.network,
      sendMode: "no",
      sourceAccount: url.searchParams.get("source_account") || runtime.readSource,
    });
    sendJson(res, 200, { message: "Pool state fetched.", result: read });
    return;
  }

  if (req.method === "GET" && pathname === "/api/contract/farmers") {
    const read = await invokeContract({
      fnName: "get_farmers",
      network: url.searchParams.get("network") || runtime.network,
      sendMode: "no",
      sourceAccount: url.searchParams.get("source_account") || runtime.readSource,
    });
    sendJson(res, 200, { message: "Farmers list fetched.", result: read });
    return;
  }

  if (req.method === "GET" && pathname === "/api/contract/farmer-status") {
    const farmer = url.searchParams.get("farmer");
    ensure(farmer, "Missing farmer address.");
    const read = await invokeContract({
      fnName: "is_farmer_enrolled",
      fnArgs: ["--farmer", farmer],
      network: url.searchParams.get("network") || runtime.network,
      sendMode: "no",
      sourceAccount: url.searchParams.get("source_account") || runtime.readSource,
    });
    sendJson(res, 200, { message: "Farmer status fetched.", result: read });
    return;
  }

  if (req.method === "GET" && pathname === "/api/contract/proof") {
    const network = url.searchParams.get("network") || runtime.network;
    const contractId = url.searchParams.get("contract_id") || runtime.contractId;
    ensure(contractId, "Missing contract_id.");

    const spec = await runStellar([
      "contract",
      "info",
      "interface",
      "--contract-id",
      contractId,
      ...rpcArgs(network),
      "--output",
      "json",
    ]);

    // Lightweight read calls to prove the contract is callable on current network.
    let farmersResult = null;
    let stateResult = null;
    try {
      farmersResult = await invokeContract({
        fnName: "get_farmers",
        network,
        sendMode: "no",
        sourceAccount: url.searchParams.get("source_account") || runtime.readSource,
        contractId,
      });
    } catch (_err) {
      // Non-fatal for proof payload.
    }
    try {
      stateResult = await invokeContract({
        fnName: "get_pool_state",
        network,
        sendMode: "no",
        sourceAccount: url.searchParams.get("source_account") || runtime.readSource,
        contractId,
      });
    } catch (_err) {
      // Non-fatal for proof payload.
    }

    sendJson(res, 200, {
      message: "On-chain contract proof fetched.",
      contract: {
        id: contractId,
        network,
      },
      links: explorerLinks(network, contractId),
      note:
        "RainSure is a Soroban insurance pool contract. It will not appear in Stellar AMM liquidity-pool lists unless you also create a protocol AMM pool (two-asset LP).",
      proof: {
        farmersCall: farmersResult,
        specInterface: spec,
        stateCall: stateResult,
      },
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/init") {
    const payload = await parseJsonBody(req);
    const sourceAccount = payload.source_account || runtime.adminSource;

    ensure(sourceAccount, "Missing admin source account for init.");
    const nativeTokenAddress = await getNativeTokenAddress(payload.network || runtime.network);
    runtime.tokenAddress = nativeTokenAddress;

    const args = [
      "--admin",
      payload.admin || runtime.adminAddress,
      "--oracle",
      payload.oracle || runtime.oracleAddress,
      "--platform_fee_wallet",
      payload.platform_fee_wallet || runtime.platformFeeWallet,
      "--token",
      nativeTokenAddress,
      "--premium_amount",
      String(payload.premium_amount ?? runtime.premiumAmount),
      "--fee_rate_bps",
      String(payload.fee_rate_bps ?? runtime.feeRateBps),
      "--season_start",
      String(payload.season_start ?? runtime.seasonStart),
      "--season_end",
      String(payload.season_end ?? runtime.seasonEnd),
    ];

    const invoke = await invokeContract({
      fnName: "init",
      fnArgs: args,
      network: payload.network || runtime.network,
      sendMode: "yes",
      sourceAccount,
      contractId: payload.contract_id || runtime.contractId,
    });
    sendJson(res, 200, {
      message: "Pool initialized on testnet.",
      result: invoke,
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/enroll") {
    const payload = await parseJsonBody(req);
    ensure(payload.farmer, "Missing farmer address.");
    ensure(payload.source_account, "Missing farmer source account for enroll.");

    const invoke = await invokeContract({
      fnName: "enroll",
      fnArgs: ["--farmer", payload.farmer],
      network: payload.network || runtime.network,
      sendMode: "yes",
      sourceAccount: payload.source_account,
      contractId: payload.contract_id || runtime.contractId,
    });

    sendJson(res, 200, {
      message: "Enrollment transaction sent.",
      result: invoke,
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/trigger-drought") {
    const payload = await parseJsonBody(req);
    const caller = payload.caller || runtime.oracleAddress;
    const sourceAccount = payload.source_account || runtime.oracleSource;
    ensure(caller, "Missing oracle caller address.");
    ensure(sourceAccount, "Missing oracle source account.");

    const invoke = await invokeContract({
      fnName: "trigger_drought",
      fnArgs: ["--caller", caller],
      network: payload.network || runtime.network,
      sendMode: "yes",
      sourceAccount,
      contractId: payload.contract_id || runtime.contractId,
    });

    sendJson(res, 200, {
      message: "Drought trigger transaction sent.",
      result: invoke,
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/token/asset-id") {
    const asset = url.searchParams.get("asset") || "native";
    const result = await runStellar([
      "contract",
      "id",
      "asset",
      "--asset",
      asset,
      ...rpcArgs(url.searchParams.get("network") || runtime.network),
    ]);
    sendJson(res, 200, {
      message: "Asset contract id resolved.",
      result,
    });
    return;
  }

  sendJson(res, 404, { error: "API route not found." });
};

const serveStatic = async (res, pathname) => {
  const safePath =
    pathname === "/"
      ? path.join(webRoot, "index.html")
      : path.join(webRoot, pathname.slice(1));
  const normalized = path.normalize(safePath);
  if (!normalized.startsWith(webRoot)) {
    sendJson(res, 403, { error: "Forbidden path." });
    return;
  }
  try {
    const file = await readFile(normalized);
    const ext = path.extname(normalized);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
    });
    res.end(file);
  } catch (_error) {
    sendJson(res, 404, { error: "File not found." });
  }
};

const server = http.createServer(async (req, res) => {
  let pathname = "/";
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    pathname = url.pathname;
    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname, url);
      return;
    }
    await serveStatic(res, pathname);
  } catch (error) {
    const hint = deriveFriendlyHint(pathname, error.message);
    sendJson(res, error.status || 500, {
      details: error.details || null,
      error: error.message || "Unexpected error.",
      hint: hint || null,
    });
  }
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`RainSure testnet gateway listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`Stellar CLI binary: ${runtime.stellarBin}`);
});
