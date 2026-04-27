const BASE_URL = process.env.RAINSURE_API_URL || "http://localhost:4300";
const CALLER =
  process.env.RAINSURE_ORACLE_ADDRESS ||
  "GDEI4OJBPZ6EHG2Q47V6DWTPNRQPOLF5RHTQTM2EMOFJAXMZYFU5TTQ5";
const SOURCE_ACCOUNT = process.env.RAINSURE_ORACLE_SOURCE || "";
const CONTRACT_ID = process.env.RAINSURE_CONTRACT_ID || "";
const NETWORK = process.env.RAINSURE_NETWORK || "testnet";

const main = async () => {
  if (!SOURCE_ACCOUNT) {
    throw new Error("Set RAINSURE_ORACLE_SOURCE before running oracle script.");
  }
  if (!CONTRACT_ID) {
    throw new Error("Set RAINSURE_CONTRACT_ID before running oracle script.");
  }

  const response = await fetch(`${BASE_URL}/api/contract/trigger-drought`, {
    body: JSON.stringify({
      caller: CALLER,
      contract_id: CONTRACT_ID,
      network: NETWORK,
      source_account: SOURCE_ACCOUNT,
    }),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Oracle trigger failed (${response.status})`);
  }
  // eslint-disable-next-line no-console
  console.log("Oracle trigger complete.");
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(data, null, 2));
};

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error.message);
  process.exitCode = 1;
});
