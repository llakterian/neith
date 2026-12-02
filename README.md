# Neith

**On-chain agent authorization ledger for Agent ID (name.ai) holders, on BNB Chain.**

Built for the [Binance Wallet + BNB Chain Agent ID Hackathon](https://www.binance.com/en/support/announcement/detail/95f5dbe0ea674a48a739b59e046648bf), submissions close 9 Dec 2026 08:00 UTC.

Neith is named for the huntress of Sais, the one with crossed bows who sees who acts. The pattern it implements came out of [AgentLedger](https://github.com/llakterian/agentledger), an attestation trail for AI agents inside Atlassian products, moved from Forge to BNB Chain and rooted in Agent ID instead of a hosted registry.

## The question it answers

Teams hand real work to agents: run the swap, file the issue, trigger the refund. Two questions survive in every setup: *which agent is this, and what was it allowed to do?*

An Agent ID answers the first. It is the on-chain name of an Agentic Wallet, one per user, non-transferable, claimed inside the Binance App. Neith answers the second, using the Agent ID as the root of trust:

- A holder **grants** a specific agent address the right to act in a scope, up to a cap, until an expiry.
- The agent **executes** actions that consume the grant, and cannot exceed its mandate.
- The holder **raises the cap** or **revokes** at any time, one transaction, no counterparty.
- Every grant and every change is **hash-chained** to the holder's previous trail head, so the full history of who authorized whom, for what, and when, is verifiable after the fact.

## Why the Agent ID check is load-bearing

The contract's only entry gate is `balanceOf(msg.sender)` on the SPACE ID Agent ID ERC-721 at `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`. No Agent ID, no grant, and there is no path around it: no admin, no allowlist, no backdoor. Claiming an Agent ID needs the Binance App, so the identity being spent as authority is the one the user actually controls.

## Contract

`src/Neith.sol`, single file, no imports, no owner.

| Function | Caller | Effect |
|---|---|---|
| `grant(agent, scope, cap, expiry)` | Agent ID holder | Creates a grant, chains the trail, emits `Granted` |
| `increaseCap(grantId, add)` | grant principal | Raises the cap, re-roots the trail |
| `execute(grantId, units)` | the grant's agent | Consumes cap within expiry, emits `Executed` |
| `revoke(grantId)` | grant principal | Kills the grant immediately, re-roots the trail |
| `isAuthorized(principal, agent, scope)` | anyone, view | One call integrators make before trusting an agent's action |
| `getGrant`, `latestGrantId`, `trailHead`, `grantCount` | anyone, view | Reads for the dApp and for verification |

### Properties

- **Ownerless.** No mint, no pause, no tax, no upgrade, no funds. Value never moves through the contract.
- **Trail.** `trailRoot` chains every state change through `trailHead[principal]`, so a holder's whole authorization history is one hash walk.
- **Revocable and expiring.** Revoke is instant. Expiry is enforced on `execute`, not just on display.
- **Fail-closed.** Cap exceeded, expired, revoked, wrong caller: all custom errors, all reverting.

### Hackathon red lines, satisfied by construction

| Red line | How Neith sits clear |
|---|---|
| No bypassing user transaction confirmation | Every action is the user's own transaction from their own Agent ID wallet |
| No unauthorized transfers | The contract holds and moves no assets |
| Owner permissions disclosed | There are no owner permissions to disclose |
| Open source, verified on BscScan | Source is MIT, verified at deploy |
| No brand impersonation | Name is Neith, no Binance or BNB in project, token or domain |
| No return promises, no name-lookup tool | Neith is a permission ledger, by address, not a wallet directory |

## Tracks

- **Ecosystem Pioneer** is fed honestly: the counted actions are `grant`, `increaseCap` and `revoke` from Agent ID holders, plus `execute` from their agents. Every transaction is a real user or agent decision, which is the only volume the anti-manipulation clause allows.
- **Application Innovation** leans on depth. Agent ID application depth is the top weighted dimension (30%), and here the identity is the gate itself, not a badge on a landing page. Practicality is the agent mandate problem; completion is a live dApp on a verified contract.

## Quickstart

Requirements: [Foundry](https://book.getfoundry.sh/) (built and tested with forge 1.7.1, solc 0.8.24).

```bash
forge build
forge test -vv
```

## Deploy

```bash
cp .env.example .env   # set DEPLOYER_PRIVATE_KEY and BSCSCAN_API_KEY
forge script script/Deploy.s.sol --rpc-url $BSC_TESTNET --broadcast
forge script script/Deploy.s.sol --rpc-url $BSC --broadcast
```

## Verify

```bash
forge verify-contract <address> src/Neith.sol:Neith --chain 56 --watch
forge verify-contract <address> src/Neith.sol:Neith --chain 97 --watch
```

## Check the identity gate by hand

```bash
cast call 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F \
  "balanceOf(address)(uint256)" <holder> --rpc-url https://bsc-dataseed.bnbchain.org
```

A result greater than zero means the address holds an Agent ID.

## The dApp

Static build, no bundler, in [app/](app/). Connect (EIP-6963, Binance Wallet preferred), read the gate, grant an agent, execute within the cap, revoke, walk the trail. Reads work without a wallet. Same signature token set as the rest of the estate: rareui black surface, teal accent.

Live at https://neith-18b.pages.dev/ (placeholder contract address until the deploy, then one line in [app/config.js](app/config.js)).

## Status

2 Dec 2026: contract written, 11 tests green, source public at https://github.com/llakterian/neith, dApp deployed and live. Deployer generated and unfunded: the testnet and mainnet deploys are blocked only on gas.