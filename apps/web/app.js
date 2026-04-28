const byId = (id) => document.getElementById(id);

const els = {
  activityList: byId("activity-list"),
  adminSource: byId("admin-source"),
  badge: byId("health-badge"),
  btnBuild: byId("btn-build"),
  btnConnectWallet: byId("btn-connect-wallet"),
  btnConnectWalletHero: byId("btn-connect-wallet-hero"),
  btnCreatePool: byId("btn-create-pool"),
  btnCopyOutput: byId("btn-copy-output"),
  btnDeploy: byId("btn-deploy"),
  btnEnroll: byId("btn-enroll"),
  btnFillSeason: byId("btn-fill-season"),
  btnFarmers: byId("btn-farmers"),
  btnFarmerStatus: byId("btn-farmer-status"),
  btnInit: byId("btn-init"),
  btnPreflight: byId("btn-preflight"),
  btnProof: byId("btn-proof"),
  btnSaveConfig: byId("btn-save-config"),
  btnState: byId("btn-state"),
  btnTrigger: byId("btn-trigger"),
  btnWalletProof: byId("btn-wallet-proof"),
  contractId: byId("contract-id"),
  connectGate: byId("connect-gate"),
  connectGateStatus: byId("connect-gate-status"),
  deploySource: byId("deploy-source"),
  diagnosticMessage: byId("diagnostic-message"),
  farmerAddress: byId("farmer-address"),
  farmerSource: byId("farmer-source"),
  feeRateBps: byId("fee-rate-bps"),
  kpiBalance: byId("kpi-balance"),
  kpiFarmers: byId("kpi-farmers"),
  kpiPremium: byId("kpi-premium"),
  kpiStatus: byId("kpi-status"),
  network: byId("network"),
  networkPassphrase: byId("network-passphrase"),
  oracleAddress: byId("oracle-address"),
  oracleSource: byId("oracle-source"),
  outputBox: byId("output-box"),
  premiumAmount: byId("premium-amount"),
  preflightSummary: byId("preflight-summary"),
  readSource: byId("read-source"),
  rpcUrl: byId("rpc-url"),
  seasonEnd: byId("season-end"),
  seasonStart: byId("season-start"),
  simpleAdminSource: byId("simple-admin-source"),
  simpleDeploySource: byId("simple-deploy-source"),
  simpleOracleSource: byId("simple-oracle-source"),
  simpleReadSource: byId("simple-read-source"),
  simpleStatus: byId("simple-status"),
  simpleToken: byId("simple-token"),
  stepContract: byId("step-contract"),
  stepEnroll: byId("step-enroll"),
  stepInit: byId("step-init"),
  stepRead: byId("step-read"),
  stepTrigger: byId("step-trigger"),
  statusMessage: byId("status-message"),
  runtimeDiagnostics: byId("runtime-diagnostics"),
  appWorkspace: byId("app-workspace"),
  toast: byId("toast"),
  tokenAddress: byId("token-address"),
  walletAddress: byId("wallet-address"),
  walletProofStatus: byId("wallet-proof-status"),
};

const buttons = [
  els.btnSaveConfig,
  els.btnBuild,
  els.btnConnectWallet,
  els.btnCreatePool,
  els.btnDeploy,
  els.btnInit,
  els.btnState,
  els.btnFarmers,
  els.btnFarmerStatus,
  els.btnEnroll,
  els.btnTrigger,
  els.btnWalletProof,
  els.btnFillSeason,
  els.btnPreflight,
  els.btnProof,
  els.btnConnectWalletHero,
];

let busy = false;
let toastTimer = null;
let externalWarningShown = false;
let connectedWalletAddress = "";

const isNonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
const looksLikePublicAccount = (value) => /^G[A-Z0-9]{55}$/.test(value.trim());

const callApi = async (path, options = {}) => {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detailText = data?.details?.stderr || data?.details?.stdout || "";
    const hintText = data?.hint ? ` Hint: ${data.hint}` : "";
    const suffix = detailText ? ` ${detailText}` : "";
    throw new Error(`[${path}] ${(data.error || `Request failed: ${response.status}`) + suffix + hintText}`);
  }
  return data;
};

const formatNumber = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return "-";
  }
  return num.toLocaleString();
};

const showToast = (text, isError = false) => {
  els.toast.textContent = text;
  els.toast.style.background = isError ? "#4e1a1a" : "#0f203b";
  els.toast.classList.add("show");
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    els.toast.classList.remove("show");
  }, 2600);
};

const applyConnectedUi = () => {
  const connected = isNonEmpty(connectedWalletAddress);
  if (connected) {
    els.connectGate?.classList.add("hidden");
    els.appWorkspace?.classList.remove("hidden");
    if (els.connectGateStatus) {
      els.connectGateStatus.textContent = `Connected: ${connectedWalletAddress}`;
    }
  } else {
    els.connectGate?.classList.remove("hidden");
    els.appWorkspace?.classList.add("hidden");
    if (els.connectGateStatus) {
      els.connectGateStatus.textContent = "Freighter testnet connection required.";
    }
  }
};

const showDiagnostic = (message) => {
  if (!els.runtimeDiagnostics || !els.diagnosticMessage) {
    return;
  }
  els.runtimeDiagnostics.classList.remove("hidden");
  els.diagnosticMessage.textContent = message;
};

const formatUnknownError = (err) => {
  if (!err) {
    return "Unknown runtime error.";
  }
  if (typeof err === "string") {
    return err;
  }
  if (err.message) {
    return err.message;
  }
  try {
    return JSON.stringify(err);
  } catch (_e) {
    return "Unknown runtime error.";
  }
};

const getFreighterApi = () => {
  const win = window;
  return win.freighterApi || win.freighterAPI || win.stellarFreighterApi || null;
};

const waitForFreighterApi = async (timeoutMs = 6000) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const api = getFreighterApi();
    if (api) {
      return api;
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  return null;
};

const getFreighterAddress = async (freighter) => {
  if (typeof freighter.requestAccess === "function") {
    const access = await freighter.requestAccess();
    if (access?.error) {
      throw new Error(access.error);
    }
    if (typeof access === "string" && access.startsWith("G")) {
      return access;
    }
    if (access?.address) {
      return access.address;
    }
  }

  if (typeof freighter.getAddress === "function") {
    const addrObj = await freighter.getAddress();
    if (addrObj?.error) {
      throw new Error(addrObj.error);
    }
    if (addrObj?.address) {
      return addrObj.address;
    }
  }

  throw new Error("Freighter returned no wallet address.");
};

const explainMissing = (label, fields) => {
  const missing = fields.filter((field) => !isNonEmpty(field.value)).map((field) => field.label);
  if (missing.length === 0) {
    return "";
  }
  return `${label}: missing ${missing.join(", ")}.`;
};

const explainSignerSource = (label, value) => {
  if (!isNonEmpty(value)) {
    return `${label} is required.`;
  }
  if (looksLikePublicAccount(value)) {
    return `${label} must be signer alias or secret, not public G address.`;
  }
  return "";
};

const pickValue = (...values) => {
  for (const value of values) {
    if (isNonEmpty(value || "")) {
      return value.trim();
    }
  }
  return "";
};

const setBusy = (value) => {
  busy = value;
  for (const btn of buttons) {
    btn.disabled = value || btn.dataset.ready === "false";
  }
};

const setStatus = (text, isError = false) => {
  els.statusMessage.textContent = text;
  els.statusMessage.classList.toggle("err", isError);
};

const pushActivity = (title, detail = "") => {
  const li = document.createElement("li");
  li.innerHTML = `
    <p class="activity-title">${title}</p>
    <p class="activity-time">${new Date().toLocaleString()}${detail ? ` - ${detail}` : ""}</p>
  `;
  els.activityList.prepend(li);
  while (els.activityList.children.length > 30) {
    els.activityList.removeChild(els.activityList.lastChild);
  }
};

const setOutput = (payload) => {
  els.outputBox.textContent = JSON.stringify(payload, null, 2);
};

const extractState = (responsePayload) => {
  const result = responsePayload?.result;
  if (!result) {
    return null;
  }

  if (result.parsed && typeof result.parsed === "object") {
    return result.parsed;
  }

  const raw = result.stdout || "";
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (_err) {
    return null;
  }
};

const updateKpis = (state) => {
  if (!state || typeof state !== "object") {
    return;
  }

  const isActive = state.is_active === true;
  const isTriggered = state.is_triggered === true;
  let statusText = "Unknown";
  if (isTriggered) {
    statusText = "Triggered";
  } else if (isActive) {
    statusText = "Active";
  } else {
    statusText = "Inactive";
  }

  els.kpiStatus.textContent = statusText;
  els.kpiFarmers.textContent = formatNumber(state.farmer_count);
  els.kpiBalance.textContent = formatNumber(state.pool_balance);

  if (state.premium_amount !== undefined) {
    els.kpiPremium.textContent = formatNumber(state.premium_amount);
  }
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

const syncSimpleFromAdvanced = () => {
  if (els.simpleToken) {
    els.simpleToken.value = "Auto (Native XLM)";
  }
  if (els.simpleDeploySource) {
    els.simpleDeploySource.value = els.deploySource.value.trim();
  }
  if (els.simpleAdminSource) {
    els.simpleAdminSource.value = els.adminSource.value.trim();
  }
  if (els.simpleOracleSource) {
    els.simpleOracleSource.value = els.oracleSource.value.trim();
  }
  if (els.simpleReadSource) {
    els.simpleReadSource.value = els.readSource.value.trim();
  }
};

const syncAdvancedFromSimple = () => {
  // Native XLM token contract is auto-resolved by backend; no manual token sync needed.
  if (els.simpleDeploySource?.value.trim()) {
    els.deploySource.value = els.simpleDeploySource.value.trim();
  }
  if (els.simpleAdminSource?.value.trim()) {
    els.adminSource.value = els.simpleAdminSource.value.trim();
  }
  if (els.simpleOracleSource?.value.trim()) {
    els.oracleSource.value = els.simpleOracleSource.value.trim();
  }
  if (els.simpleReadSource?.value.trim()) {
    els.readSource.value = els.simpleReadSource.value.trim();
  }
};

const applyConfig = (config) => {
  els.network.value = config.network || "testnet";
  els.rpcUrl.value = config.rpcUrl || "";
  els.networkPassphrase.value = config.networkPassphrase || "";
  els.contractId.value = config.contractId || "";
  els.tokenAddress.value = config.tokenAddress || "";
  els.walletAddress.value = config.platformFeeWallet || config.adminAddress || "";
  els.oracleAddress.value = config.oracleAddress || "";
  els.premiumAmount.value = String(config.premiumAmount ?? 50_000_000);
  els.feeRateBps.value = String(config.feeRateBps ?? 300);
  els.seasonStart.value = String(config.seasonStart ?? Math.floor(Date.now() / 1000) - 300);
  els.seasonEnd.value = String(config.seasonEnd ?? Math.floor(Date.now() / 1000) + 86_400 * 30);
  els.deploySource.value = config.deploySource || "";
  els.adminSource.value = config.adminSource || "";
  els.oracleSource.value = config.oracleSource || "";
  els.readSource.value = config.readSource || "";
  els.kpiPremium.textContent = formatNumber(config.premiumAmount ?? 50_000_000);
  syncSimpleFromAdvanced();
  refreshActionAvailability();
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

const runAction = async (label, action, detail = "") => {
  if (busy) {
    return;
  }
  try {
    setBusy(true);
    setStatus(`${label} in progress...`);
    const payload = await action();
    setOutput(payload);
    setStatus(`${label} completed.`);
    pushActivity(label, detail);
    showToast(label);
    const maybeState = extractState(payload);
    if (maybeState) {
      updateKpis(maybeState);
    }
  } catch (error) {
    setStatus(error.message, true);
    showToast(error.message, true);
  } finally {
    setBusy(false);
    refreshActionAvailability();
    await updateHealth();
    window.lucide?.createIcons();
  }
};

const installRuntimeDiagnostics = () => {
  const knownExtensionWarning =
    "State loaded from storage couldn't be migrated since no migrate function was provided";

  const reportExternalWarning = (text) => {
    if (!text || externalWarningShown) {
      return;
    }
    externalWarningShown = true;
    const msg =
      "External extension warning detected: " +
      text +
      " This is not from RainSure code. Disable the affected extension on localhost or reset extension storage.";
    showDiagnostic(msg);
    setStatus("External extension warning captured. See Runtime Diagnostics.", true);
    pushActivity("External warning captured", "Browser extension");
    showToast("External extension warning detected.", true);
  };

  const originalConsoleError = console.error.bind(console);
  console.error = (...args) => {
    try {
      const merged = args.map((arg) => formatUnknownError(arg)).join(" ");
      if (merged.includes(knownExtensionWarning)) {
        reportExternalWarning(knownExtensionWarning);
      }
    } catch (_err) {
      // Never break console.error behavior.
    }
    originalConsoleError(...args);
  };

  window.addEventListener("error", (event) => {
    try {
      const source = event.filename || "";
      if (source.startsWith("chrome-extension://")) {
        reportExternalWarning(`Runtime error from ${source}`);
      }
    } catch (_err) {
      // Keep global error handling safe.
    }
  });

  window.addEventListener("unhandledrejection", (event) => {
    try {
      const text = formatUnknownError(event.reason);
      if (text.includes("chrome-extension://")) {
        reportExternalWarning(text);
      }
    } catch (_err) {
      // Keep promise rejection handling safe.
    }
  });
};

const actionReadiness = () => ({
  deploy:
    explainMissing("Deploy blocked", [{ label: "Deploy Source", value: els.deploySource.value }]) ||
    explainSignerSource("Deploy Source", els.deploySource.value),
  enroll: explainMissing("Enroll blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Farmer Address", value: els.farmerAddress.value },
    { label: "Farmer Source", value: els.farmerSource.value },
  ]) || explainSignerSource("Farmer Source", els.farmerSource.value),
  farmerStatus: explainMissing("Farmer status blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Read Source", value: els.readSource.value },
    { label: "Farmer Address", value: els.farmerAddress.value },
  ]),
  farmers: explainMissing("Get farmers blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Read Source", value: els.readSource.value },
  ]),
  init: explainMissing("Init blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Admin Source", value: els.adminSource.value },
    { label: "Admin Address", value: els.walletAddress.value },
    { label: "Oracle Address", value: els.oracleAddress.value },
  ]) || explainSignerSource("Admin Source", els.adminSource.value),
  state: explainMissing("Get pool state blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Read Source", value: els.readSource.value },
  ]),
  proof: explainMissing("On-chain proof blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Read Source", value: els.readSource.value },
  ]),
  trigger: explainMissing("Trigger blocked", [
    { label: "Contract ID", value: els.contractId.value },
    { label: "Oracle Address", value: els.oracleAddress.value },
    { label: "Oracle Source", value: els.oracleSource.value },
  ]) || explainSignerSource("Oracle Source", els.oracleSource.value),
});

const createPoolReadiness = () => {
  // Native XLM token contract is resolved automatically by backend.
  return "";
};

const setStepState = (el, ready) => {
  el.classList.remove("pending", "ready");
  el.classList.add(ready ? "ready" : "pending");
};

const updateStepIndicators = () => {
  const state = actionReadiness();
  setStepState(els.stepContract, !state.deploy);
  setStepState(els.stepInit, !state.init);
  setStepState(els.stepEnroll, !state.enroll);
  setStepState(els.stepTrigger, !state.trigger);
  setStepState(els.stepRead, !state.state && !state.farmers);
};

const setButtonState = (btn, errorText) => {
  const ready = !errorText;
  btn.dataset.ready = ready ? "true" : "false";
  btn.title = ready ? "" : errorText;
  btn.disabled = busy || !ready;
};

const refreshActionAvailability = () => {
  const state = actionReadiness();
  const createPoolError = createPoolReadiness();
  const connectRequired = connectedWalletAddress
    ? ""
    : "Connect wallet first. This keeps the flow simple for new users.";
  setButtonState(els.btnDeploy, state.deploy);
  setButtonState(els.btnInit, state.init);
  setButtonState(els.btnState, state.state);
  setButtonState(els.btnFarmers, state.farmers);
  setButtonState(els.btnFarmerStatus, state.farmerStatus);
  setButtonState(els.btnEnroll, state.enroll);
  setButtonState(els.btnTrigger, state.trigger);
  setButtonState(els.btnProof, state.proof);
  setButtonState(els.btnCreatePool, connectRequired || createPoolError);
  setButtonState(els.btnWalletProof, connectedWalletAddress ? "" : "Connect wallet first to generate ownership proof.");

  els.btnBuild.dataset.ready = "true";
  els.btnBuild.disabled = busy;
  els.btnFillSeason.dataset.ready = "true";
  els.btnFillSeason.disabled = busy;
  els.btnPreflight.dataset.ready = "true";
  els.btnPreflight.disabled = busy;
  els.btnSaveConfig.dataset.ready = "true";
  els.btnSaveConfig.disabled = busy;
  els.btnCopyOutput.dataset.ready = "true";
  els.btnCopyOutput.disabled = false;
  els.btnConnectWallet.dataset.ready = "true";
  els.btnConnectWallet.disabled = busy;
  if (els.btnConnectWalletHero) {
    els.btnConnectWalletHero.dataset.ready = "true";
    els.btnConnectWalletHero.disabled = busy;
  }
  if (els.simpleStatus) {
    els.simpleStatus.textContent = createPoolError || "Ready. Click Create Pool Automatically.";
  }
  updateStepIndicators();
  applyConnectedUi();
};

const runIfReady = (btn, errorText, label, action, detail) => {
  if (errorText) {
    setStatus(errorText, true);
    showToast(errorText, true);
    btn.focus();
    return;
  }
  runAction(label, action, detail);
};

els.btnSaveConfig.addEventListener("click", () =>
  runAction(
    "Saved runtime config",
    async () => {
      const data = await callApi("/api/config", {
        method: "POST",
        body: JSON.stringify(collectConfig()),
      });
      applyConfig(data.config);
      return data;
    },
    "Config",
  ),
);

els.btnBuild.addEventListener("click", () =>
  runAction(
    "Built contract wasm",
    () => callApi("/api/contract/build", { method: "POST" }),
    "Build",
  ),
);

els.btnDeploy.addEventListener("click", () =>
  runIfReady(
    els.btnDeploy,
    actionReadiness().deploy,
    "Deployed contract",
    async () => {
      const data = await callApi("/api/contract/deploy", {
        method: "POST",
        body: JSON.stringify({
          network: els.network.value.trim(),
          source_account: els.deploySource.value.trim(),
        }),
      });
      if (data.contractId) {
        els.contractId.value = data.contractId;
      }
      return data;
    },
    "Deploy"
  ),
);

els.btnInit.addEventListener("click", () =>
  runIfReady(
    els.btnInit,
    actionReadiness().init,
    "Initialized pool",
    () =>
      callApi("/api/contract/init", {
        method: "POST",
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
        }),
      }),
    "Init"
  ),
);

els.btnState.addEventListener("click", () =>
  runIfReady(
    els.btnState,
    actionReadiness().state,
    "Fetched pool state",
    () =>
      callApi(
        `/api/contract/state?network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
      ),
    "State"
  ),
);

els.btnFarmers.addEventListener("click", () =>
  runIfReady(
    els.btnFarmers,
    actionReadiness().farmers,
    "Fetched farmers list",
    () =>
      callApi(
        `/api/contract/farmers?network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
      ),
    "Farmers"
  ),
);

els.btnFarmerStatus.addEventListener("click", () =>
  runIfReady(
    els.btnFarmerStatus,
    actionReadiness().farmerStatus,
    "Fetched farmer enrollment status",
    () =>
      callApi(
        `/api/contract/farmer-status?farmer=${encodeURIComponent(els.farmerAddress.value.trim())}&network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
      ),
    "Farmer"
  ),
);

els.btnProof.addEventListener("click", () =>
  runIfReady(
    els.btnProof,
    actionReadiness().proof,
    "Fetched on-chain proof",
    () =>
      callApi(
        `/api/contract/proof?contract_id=${encodeURIComponent(els.contractId.value.trim())}&network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
      ),
    "Proof"
  ),
);

els.btnEnroll.addEventListener("click", () =>
  runIfReady(
    els.btnEnroll,
    actionReadiness().enroll,
    "Enrollment transaction sent",
    () =>
      callApi("/api/contract/enroll", {
        method: "POST",
        body: JSON.stringify({
          contract_id: els.contractId.value.trim(),
          farmer: els.farmerAddress.value.trim(),
          network: els.network.value.trim(),
          source_account: els.farmerSource.value.trim(),
        }),
      }),
    "Enroll"
  ),
);

els.btnTrigger.addEventListener("click", () =>
  runIfReady(
    els.btnTrigger,
    actionReadiness().trigger,
    "Drought trigger transaction sent",
    () =>
      callApi("/api/contract/trigger-drought", {
        method: "POST",
        body: JSON.stringify({
          caller: els.oracleAddress.value.trim(),
          contract_id: els.contractId.value.trim(),
          network: els.network.value.trim(),
          source_account: els.oracleSource.value.trim(),
        }),
      }),
    "Trigger"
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

const connectWalletFlow = () =>
  runAction(
    "Connected wallet",
    async () => {
      const freighter = await waitForFreighterApi();
      ensureUi(freighter, "Freighter API not detected. Install/enable Freighter extension.");
      const address = await getFreighterAddress(freighter);
      connectedWalletAddress = address;

      els.walletAddress.value = address;
      els.oracleAddress.value = address;
      els.farmerAddress.value = address;
      els.readSource.value = address;
      if (els.simpleReadSource) {
        els.simpleReadSource.value = address;
      }
      if (els.simpleDeploySource && !els.simpleDeploySource.value.trim()) {
        els.simpleDeploySource.value = "rainsure_operator";
      }
      if (els.simpleAdminSource && !els.simpleAdminSource.value.trim()) {
        els.simpleAdminSource.value = "rainsure_operator";
      }
      if (els.simpleOracleSource && !els.simpleOracleSource.value.trim()) {
        els.simpleOracleSource.value = "rainsure_operator";
      }

      if (els.walletProofStatus) {
        els.walletProofStatus.textContent =
          `XLM wallet connected: ${address}. You can now prove ownership and run Simple Setup.`;
      }
      if (els.connectGateStatus) {
        els.connectGateStatus.textContent = `Connected: ${address}`;
      }
      refreshActionAvailability();
      return { address, connected: true };
    },
    "Wallet",
  );

els.btnConnectWallet.addEventListener("click", connectWalletFlow);
els.btnConnectWalletHero?.addEventListener("click", connectWalletFlow);

els.btnWalletProof.addEventListener("click", () =>
  runIfReady(
    els.btnWalletProof,
    connectedWalletAddress ? "" : "Connect wallet first.",
    "Verified wallet proof",
    async () => {
      const freighter = await waitForFreighterApi();
      ensureUi(freighter, "Freighter API not detected.");
      const challengeRes = await callApi("/api/wallet/challenge", {
        method: "POST",
        body: JSON.stringify({ public_key: connectedWalletAddress }),
      });
      const challenge = challengeRes.challenge.message;
      const signRes = await freighter.signMessage(challenge, {
        address: connectedWalletAddress,
        networkPassphrase: "Test SDF Network ; September 2015",
      });
      if (signRes?.error || !signRes?.signedMessage) {
        throw new Error(signRes?.error || "Wallet signature failed.");
      }

      const verify = await callApi("/api/wallet/verify-proof", {
        method: "POST",
        body: JSON.stringify({
          message: challenge,
          public_key: connectedWalletAddress,
          signature: signRes.signedMessage,
        }),
      });
      if (els.walletProofStatus) {
        els.walletProofStatus.textContent =
          "Wallet ownership proof verified. Zero-knowledge style signature proof accepted.";
      }
      return verify;
    },
    "Proof",
  ),
);

els.btnCreatePool.addEventListener("click", () =>
  runIfReady(
    els.btnCreatePool,
    createPoolReadiness(),
    "Created pool automatically",
    async () => {
      syncAdvancedFromSimple();
      const payload = await callApi("/api/onboarding/create-pool", {
        method: "POST",
        body: JSON.stringify({
          network: els.network.value.trim(),
          deploy_source: els.simpleDeploySource.value.trim() || els.deploySource.value.trim(),
          admin_source: els.simpleAdminSource.value.trim() || els.adminSource.value.trim(),
          oracle_source:
            els.simpleOracleSource.value.trim() ||
            els.oracleSource.value.trim() ||
            els.simpleAdminSource.value.trim() ||
            els.adminSource.value.trim(),
          read_source:
            els.simpleReadSource.value.trim() ||
            els.readSource.value.trim() ||
            els.simpleAdminSource.value.trim() ||
            els.adminSource.value.trim(),
          premium_amount: Number(els.premiumAmount.value),
          fee_rate_bps: Number(els.feeRateBps.value),
          season_start: Number(els.seasonStart.value),
          season_end: Number(els.seasonEnd.value),
        }),
      });
      if (payload?.config) {
        applyConfig(payload.config);
      }
      if (payload?.contractId) {
        els.contractId.value = payload.contractId;
      }
      if (els.simpleStatus) {
        els.simpleStatus.textContent = `Pool ready. Contract ID: ${payload.contractId || "created"}`;
      }
      return payload;
    },
    "Auto Setup"
  ),
);

els.btnFillSeason.addEventListener("click", () => {
  const now = Math.floor(Date.now() / 1000);
  els.seasonStart.value = String(now - 300);
  els.seasonEnd.value = String(now + 86_400 * 30);
  setStatus("Season window auto-set for a 30-day demo period.");
  showToast("Season window updated.");
  refreshActionAvailability();
});

els.btnPreflight.addEventListener("click", () => {
  const checks = actionReadiness();
  const blockers = Object.values(checks).filter(Boolean);
  if (blockers.length === 0) {
    const message = "Preflight passed. You can run the full flow now.";
    els.preflightSummary.textContent = message;
    setStatus(message);
    showToast("Preflight passed.");
    return;
  }

  const message = `Preflight found ${blockers.length} blocker(s). ${blockers[0]}`;
  els.preflightSummary.textContent = message;
  setStatus(message, true);
  showToast("Preflight found blockers.", true);
});

const loadPoolStateIntoKpis = async () => {
  if (!els.contractId.value.trim() || !els.readSource.value.trim()) {
    return;
  }
  try {
    const payload = await callApi(
      `/api/contract/state?network=${encodeURIComponent(els.network.value.trim())}&source_account=${encodeURIComponent(els.readSource.value.trim())}`,
    );
    const state = extractState(payload);
    if (state) {
      updateKpis(state);
    }
  } catch (_err) {
    // Non-fatal on first load before contract exists.
  }
};

const bootstrap = async () => {
  const now = Math.floor(Date.now() / 1000);
  els.seasonStart.value = String(now - 300);
  els.seasonEnd.value = String(now + 86_400 * 30);

  try {
    const data = await callApi("/api/config");
    applyConfig(data.config);
    setOutput(data);
    setStatus("Runtime config loaded.");
    pushActivity("Loaded runtime config", "Config");
    syncSimpleFromAdvanced();
  } catch (error) {
    setStatus(error.message, true);
    setOutput({ error: error.message });
  }

  await updateHealth();
  await loadPoolStateIntoKpis();
  refreshActionAvailability();
  applyConnectedUi();
  window.lucide?.createIcons();
};

[
  els.contractId,
  els.tokenAddress,
  els.walletAddress,
  els.oracleAddress,
  els.readSource,
  els.deploySource,
  els.adminSource,
  els.oracleSource,
  els.farmerAddress,
  els.farmerSource,
  els.network,
  els.seasonStart,
  els.seasonEnd,
  els.simpleToken,
  els.simpleDeploySource,
  els.simpleAdminSource,
  els.simpleOracleSource,
  els.simpleReadSource,
].forEach((input) => {
  if (!input) {
    return;
  }
  input.addEventListener("input", () => {
    if (
      input === els.simpleToken ||
      input === els.simpleDeploySource ||
      input === els.simpleAdminSource ||
      input === els.simpleOracleSource ||
      input === els.simpleReadSource
    ) {
      syncAdvancedFromSimple();
    }
    refreshActionAvailability();
  });
});

const ensureUi = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

installRuntimeDiagnostics();
bootstrap();
