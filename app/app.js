import {
  BrowserProvider,
  Contract,
  JsonRpcProvider,
  isAddress,
  keccak256,
  toUtf8Bytes,
} from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";
import { ACTIVE, AGENT_ID, SCOPES } from "./config.js";
import { NEITH_ABI, AGENT_ID_ABI } from "./abi.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s)
  .replace(/&/g, String.fromCharCode(38) + "amp;")
  .replace(/</g, String.fromCharCode(38) + "lt;")
  .replace(/>/g, String.fromCharCode(38) + "gt;")
  .replace(/"/g, String.fromCharCode(38) + "quot;")
  .replace(/'/g, String.fromCharCode(38) + "#39;");
const shortAddr = (a) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || "");
const txUrl = (hash) => `${ACTIVE.exploreBase}/tx/${hash}`;
const addrUrl = (a) => `${ACTIVE.exploreBase}/address/${a}`;

const readProvider = new JsonRpcProvider(ACTIVE.rpc);
const neithRead = new Contract(ACTIVE.neithAddress, NEITH_ABI, readProvider);
const agentIdRead = new Contract(AGENT_ID, AGENT_ID_ABI, readProvider);

const state = {
  browserProvider: null,
  signer: null,
  account: null,
  wallets: [],
  scopeTag: SCOPES[0].tag,
};

function status(msg, isErr = false, ttl = 6000) {
  const el = $("status");
  el.textContent = msg;
  el.className = `status-line show${isErr ? " is-err" : ""}`;
  clearTimeout(status._t);
  if (ttl) status._t = setTimeout(() => { el.className = "status-line"; }, ttl);
}

/* =============================================
   WALLET: EIP-6963 discovery, connect, chain guard
   ============================================= */
function discoverWallets() {
  const seen = new Map();
  window.addEventListener("eip6963:announceProvider", (e) => {
    seen.set(e.detail.info.uuid, e.detail);
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  state.wallets = [...seen.values()];
}

async function connect(wallet) {
  const accounts = await wallet.provider.request({ method: "eth_requestAccounts" });
  const chainHex = await wallet.provider.request({ method: "eth_chainId" });
  if (parseInt(chainHex, 16) !== ACTIVE.chainId) {
    try {
      await wallet.provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: ACTIVE.hexChainId }],
      });
    } catch {
      status(`Switch the wallet to ${ACTIVE.name} to sign.`, true);
      return;
    }
  }
  state.browserProvider = new BrowserProvider(wallet.provider);
  state.signer = await state.browserProvider.getSigner();
  state.account = accounts[0];
  const name = wallet.info.name;
  $("connect").textContent = shortAddr(state.account);
  $("chain-badge").hidden = false;
  $("chain-badge").textContent = ACTIVE.name;
  $("grant-panel").hidden = !isAddress(ACTIVE.neithAddress) || ACTIVE.neithAddress.startsWith("0x0000");
  $("trail-address").value = state.account;
  status(`Connected with ${name}.`);
  loadTrail(state.account);
}

$("connect").addEventListener("click", async () => {
  if (state.account) return;
  discoverWallets();
  if (!state.wallets.length) {
    status("No wallet found. Install Binance Wallet or MetaMask.", true);
    return;
  }
  const preferred = state.wallets.find((w) => /binance/i.test(w.info.name)) || state.wallets[0];
  try {
    await connect(preferred);
  } catch (err) {
    status(err.shortMessage || err.message, true);
  }
});

/* =============================================
   IDENTITY GATE
   ============================================= */
$("agentid-link").href = `${ACTIVE.exploreBase}/address/${AGENT_ID}`;

async function checkIdentity(addr) {
  if (!isAddress(addr)) {
    status("That is not a valid address.", true);
    return;
  }
  $("identity-result").hidden = false;
  $("identity-badge").textContent = "checking…";
  $("identity-badge").className = "badge";
  $("identity-note").textContent = "";
  try {
    const bal = await agentIdRead.balanceOf(addr);
    const held = bal > 0n;
    $("identity-badge").textContent = held ? "Agent ID held" : "No Agent ID";
    $("identity-badge").className = `badge ${held ? "is-held" : "is-none"}`;
    $("identity-note").innerHTML = held
      ? `This address can grant agents. <a href="${addrUrl(addr)}" target="_blank" rel="noreferrer">view on explorer</a>.`
      : `Agent ID is claimed inside the Binance App: Wallet, homepage banner, Agent ID. Without it a grant reverts. <a href="${addrUrl(addr)}" target="_blank" rel="noreferrer">view</a>.`;
  } catch (err) {
    $("identity-badge").textContent = "check failed";
    $("identity-note").textContent = err.shortMessage || err.message;
  }
}

$("check-identity").addEventListener("click", () => checkIdentity($("identity-address").value.trim()));
$("identity-address").addEventListener("keydown", (e) => {
  if (e.key === "Enter") checkIdentity($("identity-address").value.trim());
});

/* =============================================
   GRANT FORM
   ============================================= */
function renderScopes() {
  const row = $("scope-row");
  row.innerHTML = "";
  SCOPES.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `scope-chip${state.scopeTag === s.tag ? " active" : ""}`;
    b.textContent = s.label;
    b.addEventListener("click", () => {
      state.scopeTag = s.tag;
      renderScopes();
    });
    row.appendChild(b);
  });
}

function scopeBytes32() {
  return keccak256(toUtf8Bytes(state.scopeTag));
}

$("grant-submit").addEventListener("click", async () => {
  if (!state.signer) {
    status("Connect a wallet first.", true);
    return;
  }
  const agent = $("grant-agent").value.trim();
  const cap = $("grant-cap").value.trim();
  const days = Number($("grant-expiry").value || "0");
  if (!isAddress(agent)) {
    status("Agent address is not valid.", true);
    return;
  }
  if (!cap || Number(cap) <= 0) {
    status("Cap must be at least 1.", true);
    return;
  }
  const expiry = days > 0 ? Math.floor(Date.now() / 1000) + days * 86400 : 0;
  try {
    status("Confirm the grant in your wallet…", false, 0);
    const neith = new Contract(ACTIVE.neithAddress, NEITH_ABI, state.signer);
    const tx = await neith.grant(agent, scopeBytes32(), BigInt(cap), expiry);
    status(`Grant sent. <a href="${txUrl(tx.hash)}" target="_blank" rel="noreferrer">view tx</a>`, false, 0);
    await tx.wait();
    status("Grant confirmed. The agent can now execute within the cap.");
    loadTrail(state.account);
  } catch (err) {
    status(err.shortMessage || err.message, true);
  }
});

/* =============================================
   TRAIL READ
   ============================================= */
function stateOf(g) {
  const now = Math.floor(Date.now() / 1000);
  if (g.revoked) return { label: "revoked", cls: "is-revoked" };
  if (g.expiry !== 0n && Number(g.expiry) < now) return { label: "expired", cls: "is-expired" };
  if (g.used >= g.cap) return { label: "exhausted", cls: "is-exhausted" };
  return { label: "live", cls: "is-live" };
}

function grantCard(g) {
  const st = stateOf(g);
  const cap = g.cap === 0n ? 0n : (g.used * 100n) / g.cap;
  const expiry = g.expiry === 0n ? "none" : new Date(Number(g.expiry) * 1000).toISOString().slice(0, 10);
  const canExecute = state.account && state.account.toLowerCase() === g.agent.toLowerCase() && st.cls === "is-live";
  const canRevoke = state.account && state.account.toLowerCase() === g.principal.toLowerCase() && st.cls === "is-live";
  return `
    <div class="grant-card">
      <div class="grant-head">
        <div class="grant-head-left" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <span class="grant-id">#${g.id}</span>
          <span class="scope-tag">${esc(g.scopeText)}</span>
          <span class="state-tag ${st.cls}">${st.label}</span>
        </div>
        <a class="mono small" href="${addrUrl(g.principal)}" target="_blank" rel="noreferrer">${shortAddr(g.principal)}</a>
      </div>
      <div class="grant-rows">
        <div><div class="k">agent</div><div class="v mono"><a href="${addrUrl(g.agent)}" target="_blank" rel="noreferrer">${shortAddr(g.agent)}</a></div></div>
        <div><div class="k">cap</div><div class="v">${g.cap.toString()}</div></div>
        <div><div class="k">used</div><div class="v">${g.used.toString()}</div></div>
        <div><div class="k">expiry</div><div class="v">${expiry}</div></div>
      </div>
      <div class="cap-bar${g.cap > 0n && g.used >= g.cap ? " is-full" : ""}"><div style="width:${cap}%"></div></div>
      <div class="grant-actions">
        ${canExecute ? `<input class="input" id="exec-${g.id}" type="number" min="1" value="1" aria-label="units to execute" />
          <button class="btn btn-primary btn-small" data-exec="${g.id}">Execute</button>` : ""}
        ${canRevoke ? `<input class="input" id="cap-${g.id}" type="number" min="1" value="10" aria-label="cap to add" />
          <button class="btn btn-outline btn-small" data-cap="${g.id}">Raise cap</button>
          <button class="btn btn-danger btn-small" data-revoke="${g.id}">Revoke</button>` : ""}
      </div>
      <div class="trail-root">trail root <span class="mono">${g.trailRoot}</span></div>
    </div>`;
}

async function loadTrail(principal) {
  if (!isAddress(principal)) {
    status("Load a valid principal address.", true);
    return;
  }
  const list = $("grants-list");
  list.innerHTML = `<div class="empty">Reading the trail…</div>`;
  try {
    const total = Number(await neithRead.totalGrants());
    if (total === 0) {
      $("trail-summary").textContent = "No grants exist yet. Be the first.";
      list.innerHTML = `<div class="empty">No grants yet.</div>`;
      return;
    }
    const from = Math.max(1, total - 500);
    const ids = [];
    for (let i = from; i <= total; i++) ids.push(i);
    const rows = [];
    for (let i = 0; i < ids.length; i += 25) {
      const chunk = await Promise.all(ids.slice(i, i + 25).map((id) => neithRead.grants(id)));
      rows.push(...chunk);
    }
    const mine = rows
      .map((g, i) => ({ g, id: from + i }))
      .filter((x) => x.g.principal.toLowerCase() === principal.toLowerCase())
      .map((x) => ({
        id: x.id,
        principal: x.g.principal,
        agent: x.g.agent,
        scope: x.g.scope,
        cap: x.g.cap,
        used: x.g.used,
        expiry: x.g.expiry,
        revoked: x.g.revoked,
        trailRoot: x.g.trailRoot,
        scopeText: shortScope(x.g.scope),
      }));
    const head = await neithRead.trailHead(principal);
    const count = await neithRead.grantCount(principal);
    $("trail-summary").innerHTML = `Principal <span class="mono">${esc(shortAddr(principal))}</span>: ${count} grant(s), trail head <span class="mono">${head === "0x" + "0".repeat(64) ? "empty" : head}</span>.`;
    list.innerHTML = mine.length
      ? mine.map(grantCard).join("")
      : `<div class="empty">No grants for this principal in the recent range.</div>`;
    bindGrantActions();
  } catch (err) {
    list.innerHTML = "";
    status(err.shortMessage || err.message, true);
  }
}

// Scope names come off the chain as a hash. The presets cover what the dApp
// writes, so a known hash shows its name and anything else shows the short hash.
function shortScope(scopeBytes) {
  const known = SCOPES.find((s) => keccak256(toUtf8Bytes(s.tag)) === scopeBytes);
  return known ? known.tag : scopeBytes.slice(0, 10);
}

function bindGrantActions() {
  document.querySelectorAll("[data-exec]").forEach((b) =>
    b.addEventListener("click", () => act(b.dataset.exec, "exec")));
  document.querySelectorAll("[data-cap]").forEach((b) =>
    b.addEventListener("click", () => act(b.dataset.cap, "cap")));
  document.querySelectorAll("[data-revoke]").forEach((b) =>
    b.addEventListener("click", () => act(b.dataset.revoke, "revoke")));
}

async function act(grantId, kind) {
  if (!state.signer) {
    status("Connect a wallet first.", true);
    return;
  }
  try {
    const neith = new Contract(ACTIVE.neithAddress, NEITH_ABI, state.signer);
    let tx;
    if (kind === "exec") {
      const units = Number($(`exec-${grantId}`).value || "1");
      tx = await neith.execute(BigInt(grantId), BigInt(units));
    } else if (kind === "cap") {
      const add = Number($(`cap-${grantId}`).value || "10");
      tx = await neith.increaseCap(BigInt(grantId), BigInt(add));
    } else {
      tx = await neith.revoke(BigInt(grantId));
    }
    status(`Sent. <a href="${txUrl(tx.hash)}" target="_blank" rel="noreferrer">view tx</a>`, false, 0);
    await tx.wait();
    status("Confirmed.");
    loadTrail(state.account || $("trail-address").value.trim());
  } catch (err) {
    status(err.shortMessage || err.message, true);
  }
}

$("trail-load").addEventListener("click", () =>
  loadTrail($("trail-address").value.trim() || state.account));

/* Boot */
renderScopes();
if (!isAddress(ACTIVE.neithAddress) || ACTIVE.neithAddress.startsWith("0x0000")) {
  $("grants-list").innerHTML = `<div class="empty">The dApp is pointed at a placeholder contract address. Deploy Neith, set the address in config.js, and the trail will read here.</div>`;
}
loadTrail($("trail-address").value.trim()).catch(() => {});