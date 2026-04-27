import http from "node:http";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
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
  "wasm32-unknown-unknown",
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
  tokenAddress: process.env.RAINSURE_TOKEN_ADDRESS || "",
};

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
    const wrapped = new Error(`Stellar CLI failed.\n${command}\n${err || out}`);
    wrapped.status = 500;
    wrapped.details = {
      args,
      stderr: err,
      stdout: out,
    };
    throw wrapped;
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
    sendJson(res, 200, { config: runtime });
    return;
  }

  if (req.method === "POST" && pathname === "/api/config") {
    const payload = await parseJsonBody(req);
    Object.assign(runtime, payload);
    sendJson(res, 200, { message: "Runtime config updated.", config: runtime });
    return;
  }

  if (req.method === "POST" && pathname === "/api/contract/build") {
    const build = await runCargo([
      "build",
      "--manifest-path",
      manifestPath,
      "--target",
      "wasm32-unknown-unknown",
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

  if (req.method === "POST" && pathname === "/api/contract/init") {
    const payload = await parseJsonBody(req);
    const sourceAccount = payload.source_account || runtime.adminSource;

    ensure(sourceAccount, "Missing admin source account for init.");
    ensure(payload.token || runtime.tokenAddress, "Missing token address.");

    const args = [
      "--admin",
      payload.admin || runtime.adminAddress,
      "--oracle",
      payload.oracle || runtime.oracleAddress,
      "--platform_fee_wallet",
      payload.platform_fee_wallet || runtime.platformFeeWallet,
      "--token",
      payload.token || runtime.tokenAddress,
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
    const asset = url.searchParams.get("asset");
    ensure(asset, "Missing `asset` query param (e.g. USDC:G...).");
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
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname, url);
      return;
    }
    await serveStatic(res, pathname);
  } catch (error) {
    sendJson(res, error.status || 500, {
      details: error.details || null,
      error: error.message || "Unexpected error.",
    });
  }
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`RainSure testnet gateway listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`Stellar CLI binary: ${runtime.stellarBin}`);
});
