const byId = (id) => document.getElementById(id);

const els = {
  activityList: byId("activity-list"),
  adminSource: byId("admin-source"),
  badge: byId("health-badge"),
  btnBuild: byId("btn-build"),
  btnCopyOutput: byId("btn-copy-output"),
  btnDeploy: byId("btn-deploy"),
  btnEnroll: byId("btn-enroll"),
  btnFarmers: byId("btn-farmers"),
  btnFarmerStatus: byId("btn-farmer-status"),
  btnInit: byId("btn-init"),
  btnSaveConfig: byId("btn-save-config"),
  btnState: byId("btn-state"),
  btnTrigger: byId("btn-trigger"),
  contractId: byId("contract-id"),
  deploySource: byId("deploy-source"),
  farmerAddress: byId("farmer-address"),
  farmerSource: byId("farmer-source"),
  feeRateBps: byId("fee-rate-bps"),
  network: byId("network"),
  networkPassphrase: byId("network-passphrase"),
  oracleAddress: byId("oracle-address"),
  oracleSource: byId("oracle-source"),
  outputBox: byId("output-box"),
  premiumAmount: byId("premium-amount"),
  readSource: byId("read-source"),
  rpcUrl: byId("rpc-url"),
  seasonEnd: byId("season-end"),
  seasonStart: byId("season-start"),
  statusMessage: byId("status-message"),
  toast: byId("toast"),
  tokenAddress: byId("token-address"),
  walletAddress: byId("wallet-address"),
};

const buttons = [
  els.btnSaveConfig,
  els.btnBuild,
  els.btnDeploy,
  els.btnInit,
  els.btnState,
  els.btnFarmers,
  els.btnFarmerStatus,
  els.btnEnroll,
  els.btnTrigger,
];

let busy = false;
let toastTimer = null;

const callApi = async (path, options = {}) => {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed: ${response.status}`);
  }
  return data;
};

const showToast = (text, isError = false) => {
  els.toast.textContent = text;
  els.toast.style.background = isError ? "#7f1d1d" : "#0f172a";
  els.toast.classList.add("show");
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    els.toast.classList.remove("show");
  }, 2500);
};

const setBusy = (value) => {
  busy = value;
  for (const btn of buttons) {
    btn.disabled = value;
  }
};

const setStatus = (text, isError = false) => {
  els.statusMessage.textContent = text;
  els.statusMessage.classList.toggle("err", isError);
};

const pushActivity = (title) => {
  const li = document.createElement("li");
  li.innerHTML = `
    <p class="activity-title">${title}</p>
    <p class="activity-time">${new Date().toLocaleString()}</p>
  `;
  els.activityList.prepend(li);
  while (els.activityList.children.length > 30) {
    els.activityList.removeChild(els.activityList.lastChild);
  }
};

const setOutput = (payload) => {
  els.outputBox.textContent = JSON.stringify(payload, null, 2);
};

const collectConfig = () => ({
  adminAddress: els.walletAddress.value.trim(),
  adminSource: els.adminSource.value.trim(),
  contractId: els.contractId.value.trim(),
  deploySource: els.deploySource.value.trim(),
  feeRateBps: Number(els.feeRateBps.value),
  network: els.network.value.trim() || "testnet",
  networkPassphrase: els.networkPassphrase.value.trim(),
  oracleAddress: els.oracleAddress.value.trim(),
  oracleSource: els.oracleSource.value.trim(),
  platformFeeWallet: els.walletAddress.value.trim(),
  premiumAmount: Number(els.premiumAmount.value),
  readSource: els.readSource.value.trim(),
  rpcUrl: els.rpcUrl.value.trim(),
  seasonEnd: Number(els.seasonEnd.value),
  seasonStart: Number(els.seasonStart.value),
  tokenAddress: els.tokenAddress.value.trim(),
});

const applyConfig = (config) => {
  els.network.value = config.network || "testnet";
  els.rpcUrl.value = config.rpcUrl || "";
  els.networkPassphrase.value = config.networkPassphrase || "";
  els.contractId.value = config.contractId || "";
  els.tokenAddress.value = config.tokenAddress || "";
  els.walletAddress.value = config.platformFeeWallet || config.adminAddress || "";
  els.oracleAddress.value = config.oracleAddress || "";
  els.premiumAmount.value = String(config.premiumAmount ?? 50000000);
  els.feeRateBps.value = String(config.feeRateBps ?? 300);
  els.seasonStart.value = String(config.seasonStart ?? Math.floor(Date.now() / 1000) - 300);
  els.seasonEnd.value = String(
    config.seasonEnd ?? Math.floor(Date.now() / 1000) + 86400 * 30,
  );
  els.deploySource.value = config.deploySource || "";
  els.adminSource.value = config.adminSource || "";
  els.oracleSource.value = config.oracleSource || "";
  els.readSource.value = config.readSource || "";
};

const updateHealth = async () => {
  try {
    const health = await callApi("/api/health");
    if (health.ok) {
      els.badge.className = "badge ok";
      els.badge.textContent = `Network OK (${health.network})`;
    } else {
      els.badge.className = "badge err";
      els.badge.textContent = `Network issue (${health.network})`;
    }
  } catch (error) {
    els.badge.className = "badge err";
    els.badge.textContent = "Network unavailable";
    setStatus(error.message, true);
  }
};

const runAction = async (label, action) => {
  if (busy) {
    return;
  }
  try {
    setBusy(true);
    setStatus(`${label} in progress...`);
    const payload = await action();
    setOutput(payload);
    setStatus(`${label} completed.`);
    pushActivity(label);
    showToast(label);
  } catch (error) {
    setStatus(error.message, true);
    showToast(error.message, true);
  } finally {
    setBusy(false);
    await updateHealth();
    window.lucide?.createIcons();
  }
};

els.btnSaveConfig.addEventListener("click", () =>
  runAction("Saved runtime config", async () => {
    const data = await callApi("/api/config", {
      body: JSON.stringify(collectConfig()),
      method: "POST",
    });
    applyConfig(data.config);
    return data;
  }),
);

els.btnBuild.addEventListener("click", () =>
  runAction("Built contract wasm", () =>
    callApi("/api/contract/build", { method: "POST" }),
  ),
);

els.btnDeploy.addEventListener("click", () =>
  runAction("Deployed contract", async () => {
    const data = await callApi("/api/contract/deploy", {
      body: JSON.stringify({
        network: els.network.value.trim(),
        source_account: els.deploySource.value.trim(),
      }),
      method: "POST",
    });
    if (data.contractId) {
      els.contractId.value = data.contractId;
    }
    return data;
  }),
);

els.btnInit.addEventListener("click", () =>
  runAction("Initialized pool", () =>
    callApi("/api/contract/init", {
      body: JSON.stringify({
        admin: els.walletAddress.value.trim(),
        contract_id: els.contractId.value.trim(),
        fee_rate_bps: Number(els.feeRateBps.value),
        network: els.network.value.trim(),
        oracle: els.oracleAddress.value.trim(),
        platform_fee_wallet: els.walletAddress.value.trim(),
        premium_amount: Number(els.premiumAmount.value),
        season_end: Number(els.seasonEnd.value),
        season_start: Number(els.seasonStart.value),
        source_account: els.adminSource.value.trim(),
        token: els.tokenAddress.value.trim(),
      }),
      method: "POST",
    }),
  ),
);

els.btnState.addEventListener("click", () =>
  runAction("Fetched pool state", () =>
    callApi(
      `/api/contract/state?network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
    ),
  ),
);

els.btnFarmers.addEventListener("click", () =>
  runAction("Fetched farmers list", () =>
    callApi(
      `/api/contract/farmers?network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
    ),
  ),
);

els.btnFarmerStatus.addEventListener("click", () =>
  runAction("Fetched farmer enrollment status", () =>
    callApi(
      `/api/contract/farmer-status?farmer=${encodeURIComponent(els.farmerAddress.value.trim())}&network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
    ),
  ),
);

els.btnEnroll.addEventListener("click", () =>
  runAction("Enrollment transaction sent", () =>
    callApi("/api/contract/enroll", {
      body: JSON.stringify({
        contract_id: els.contractId.value.trim(),
        farmer: els.farmerAddress.value.trim(),
        network: els.network.value.trim(),
        source_account: els.farmerSource.value.trim(),
      }),
      method: "POST",
    }),
  ),
);

els.btnTrigger.addEventListener("click", () =>
  runAction("Drought trigger transaction sent", () =>
    callApi("/api/contract/trigger-drought", {
      body: JSON.stringify({
        caller: els.oracleAddress.value.trim(),
        contract_id: els.contractId.value.trim(),
        network: els.network.value.trim(),
        source_account: els.oracleSource.value.trim(),
      }),
      method: "POST",
    }),
  ),
);

els.btnCopyOutput.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.outputBox.textContent || "");
    showToast("Output copied.");
  } catch (_err) {
    showToast("Clipboard not available.", true);
  }
});

const bootstrap = async () => {
  const now = Math.floor(Date.now() / 1000);
  els.seasonStart.value = String(now - 300);
  els.seasonEnd.value = String(now + 86400 * 30);

  try {
    const data = await callApi("/api/config");
    applyConfig(data.config);
    setOutput(data);
    setStatus("Runtime config loaded.");
    pushActivity("Loaded runtime config");
  } catch (error) {
    setStatus(error.message, true);
    setOutput({ error: error.message });
  }

  await updateHealth();
  window.lucide?.createIcons();
};

bootstrap();
