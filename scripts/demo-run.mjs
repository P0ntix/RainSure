const BASE_URL = process.env.RAINSURE_API_URL || "http://localhost:4300";
const NETWORK = process.env.RAINSURE_NETWORK || "testnet";
const CONTRACT_ID = process.env.RAINSURE_CONTRACT_ID || "";
const TOKEN = process.env.RAINSURE_TOKEN_ADDRESS || "";
const ADMIN = process.env.RAINSURE_ADMIN_ADDRESS || "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5";
const ORACLE = process.env.RAINSURE_ORACLE_ADDRESS || ADMIN;
const ADMIN_SOURCE = process.env.RAINSURE_ADMIN_SOURCE || "";
const ORACLE_SOURCE = process.env.RAINSURE_ORACLE_SOURCE || "";
const FARMER = process.env.RAINSURE_FARMER_ADDRESS || "";
const FARMER_SOURCE = process.env.RAINSURE_FARMER_SOURCE || "";

const post = async (path, body) => {
  const response = await fetch(`${BASE_URL}${path}`, {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed: ${path}`);
  }
  return data;
};

const get = async (path) => {
  const response = await fetch(`${BASE_URL}${path}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed: ${path}`);
  }
  return data;
};

const requireVar = (value, label) => {
  if (!value) {
    throw new Error(`Missing ${label}`);
  }
};

const main = async () => {
  requireVar(CONTRACT_ID, "RAINSURE_CONTRACT_ID");
  requireVar(TOKEN, "RAINSURE_TOKEN_ADDRESS");
  requireVar(ADMIN_SOURCE, "RAINSURE_ADMIN_SOURCE");
  requireVar(FARMER, "RAINSURE_FARMER_ADDRESS");
  requireVar(FARMER_SOURCE, "RAINSURE_FARMER_SOURCE");
  requireVar(ORACLE_SOURCE, "RAINSURE_ORACLE_SOURCE");

  await post("/api/contract/init", {
    admin: ADMIN,
    contract_id: CONTRACT_ID,
    fee_rate_bps: 300,
    network: NETWORK,
    oracle: ORACLE,
    platform_fee_wallet: ADMIN,
    premium_amount: 50000000,
    season_end: Math.floor(Date.now() / 1000) + 86400 * 30,
    season_start: Math.floor(Date.now() / 1000) - 120,
    source_account: ADMIN_SOURCE,
    token: TOKEN,
  });

  await post("/api/contract/enroll", {
    contract_id: CONTRACT_ID,
    farmer: FARMER,
    network: NETWORK,
    source_account: FARMER_SOURCE,
  });

  await post("/api/contract/trigger-drought", {
    caller: ORACLE,
    contract_id: CONTRACT_ID,
    network: NETWORK,
    source_account: ORACLE_SOURCE,
  });

  const state = await get(
    `/api/contract/state?network=${encodeURIComponent(NETWORK)}&source_account=${encodeURIComponent(ADMIN_SOURCE)}`,
  );

  // eslint-disable-next-line no-console
  console.log("RainSure real testnet flow complete.");
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(state, null, 2));
};

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error.message);
  process.exitCode = 1;
});
