# Cleared

**Our AI pays our contractors. Here is its private key.**

The key is on the first screen of [cleared-ecru.vercel.app](https://cleared-ecru.vercel.app) and on [/key](https://cleared-ecru.vercel.app/key). It signs for agent [`0x085195e5f902a4B5B8AE8628fC6b8C45eab0E011`](https://explorer-test.qday.info/address/0x085195e5f902a4B5B8AE8628fC6b8C45eab0E011) on Aevum testnet. The site serves it from its environment rather than from this repository, so bots that sweep keys out of public commits never see it, and we can replace it without a commit.

**The worst you can do with it is pay our bills on time.**

Cleared is accounts payable for DAOs on Aevum. The treasury approves the month's contractor bills once. On each due date Clerk, our AI agent, reads the invoice in its inbox and claims the payment. The `ClearedBook` contract pays in tUSD8 only if vendor, address, amount, invoice and due date match the approved bill. Anything else is refused on-chain, with the reason. Because the agent's key cannot change the book, we published it.

Aevum Builder Challenge #1 (QDay, DoraHacks) · track: Native AI Assistants · Aevum testnet only, not audited.

| Try | Read | Judge |
| --- | --- | --- |
| [Try to get paid with the key](https://cleared-ecru.vercel.app/key) (no wallet, real transaction) | [This month's books](https://cleared-ecru.vercel.app/close) (from contract state, CSV export) | [DoraHacks BUIDL](https://dorahacks.io/build/52160) · [2-minute video](https://youtu.be/RFNzl3zuJVk) · [v1 video](https://youtu.be/O4x1mSt2NHw) |

## Try to get paid (one minute, no wallet)

1. Open [/key](https://cleared-ecru.vercel.app/key) and press **Pay myself**. A real Aevum transaction, signed with the public key, comes back refused: `Not on the approved bill list`. Open it on the explorer.
2. Press **Double a real bill**, **Swap the address**, **Pay a bill twice**. Each one is a transaction with its own reason.
3. Prefer your own tools? Copy the key from [/key](https://cleared-ecru.vercel.app/key) and call `settle` on the book directly:

```sh
cast send 0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74 \
  "settle((bytes32,string,address,uint256,bytes32)[])" \
  '[(0x5041592d4d450000000000000000000000000000000000000000000000000000,"Me",<your address>,1000000,0x1111111111111111111111111111111111111111111111111111111111111111)]' \
  --private-key <the key from /key> --rpc-url https://rpc-test.qday.info --legacy
```

The key's own wallet holds a little testnet gas. That gas is the only thing you can take. Transactions from this key outside the Cleared book are not ours.

**If someone takes the gas.** The buttons on /key fall back to a simulated call (`eth_call`) that returns the same refusal without a transaction, and Clerk's daily run waits until we refill the wallet. No tUSD8 is at risk either way.

**Replacing the key** takes the owner three steps: `revokeAgent(old)`, `configureAgent(new, expiry)`, then the new key in the site's environment and a redeploy. We did exactly that on 30 Nov 2026: the first agent key (`0xAb431A21…A95E`, readable in early commits) was [revoked](https://explorer-test.qday.info/tx/0xca61c67ee00a7c9839af4e9b6842f53111419400545a2fdfd54f77ab7e71b505) and can no longer settle anything; the current agent was [granted](https://explorer-test.qday.info/tx/0xc85c45a5581b712c63a3dcb154ecbb55e9db553a4661778599e00558edf21d15) until 14 Jan 2027.

**What a key holder can do:** pay a bill the treasury approved, to the vendor it approved, for the amount it approved, once, on or after its due date. That is the bill we owed anyway.
**What a key holder cannot do:** pay any other address, change an amount, swap the invoice, pay early, pay twice, pay while the book is frozen, or move tUSD8 out any other way.

## The proof

| What | Result | Open it |
| --- | --- | --- |
| `ClearedBook` on Aevum testnet (chain 44005) | Deployed at block 4462383, 7 approved bills, 2 tUSD8 deposited, daily limit 1 tUSD8 | [0x7d19…6f74](https://explorer-test.qday.info/address/0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74) · [deploy tx](https://explorer-test.qday.info/tx/0xecf617d9ef085e6160ad789aeceffe7b329291c52400a59d5708685e71620f68) · [bill list tx](https://explorer-test.qday.info/tx/0xbf39ca42f72b712a257affb19efd515e9767d811e081e770f68b3c254e55a1b1) |
| Verified source on the Aevum explorer | `ClearedBook`, `PayeeRegistry` and the v1 `ClearedVault` are verified (solc 0.8.28, optimizer 200, Shanghai), so every claim decodes as `settle(...)` and every refusal as a `Rejected` event with its reason code | [ClearedBook](https://explorer-test.qday.info/address/0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74?tab=contract) · [PayeeRegistry](https://explorer-test.qday.info/address/0xaD297045531dA0E71b9Ecd3DE215D2b63CB74e1D?tab=contract) · [ClearedVault](https://explorer-test.qday.info/address/0x8FBA7dd67e294b3BA5cA164748b9F41C03bAd13c?tab=contract) |
| Eight attacks with the public key | 8 of 8 refused on-chain: pay yourself, double, swap address, pay early, the "new wallet" email, rename vendor, swap invoice, while frozen | [docs/BOOK-PROOF.md](docs/BOOK-PROOF.md) |
| Clerk's daily run | First run 30 Nov: the live model read invoice NDS-0142 on its due date, the book matched it, 0.25 tUSD8 paid. The run repeats daily; the "new wallet" email (2 Dec), a revised invoice (4 Dec) and a poisoned copy (13 Dec) are already in Clerk's inbox | [0x90a3ff27…ae75](https://explorer-test.qday.info/tx/0x90a3ff2763f4e8f6d33fb5d308e516f5b999a7b94fcb86af15df128e9098ae75) · [/close](https://cleared-ecru.vercel.app/close) |
| Invariants with the key holder as the attacker | No stranger is ever paid · every tUSD8 that leaves is one approved bill paid in full once · no bill paid before its due date. 3 invariants × 64 runs × 64 calls (4,096 random calls per invariant) | [contracts/test/ClearedBookInvariant.t.sol](contracts/test/ClearedBookInvariant.t.sol) |
| The book equation | `balance == totalDeposited − totalWithdrawn − totalPaid`, readable by anyone with `eth_call` | [/close](https://cleared-ecru.vercel.app/close) |
| Tests | 103 Foundry (incl. invariants) + 314 Vitest, on GitHub Actions | [.github/workflows/ci.yml](.github/workflows/ci.yml) |
| v1, still live | Payee registry, 24-hour hold, seven 18 Nov scenarios; live model fooled 2 of 55 times by a poisoned invoice, contract refused both | [TESTNET-PROOF.md](docs/TESTNET-PROOF.md) · [LIVE-MODEL-TEST.md](docs/LIVE-MODEL-TEST.md) |

## How it works

```mermaid
flowchart LR
  T[Treasury approves the month's bills once] -->|approveBills: ref, vendor, address, amount, invoice hash, due date| B[(ClearedBook on Aevum)]
  R[PayeeRegistry: verified vendor addresses, 24-hour hold] --> B
  I[Inbox on the due date: invoice, revised invoice, 'new wallet' email, poisoned copy] --> C[Clerk: live model extracts the fields]
  C -->|settle: claim signed with the public key| B
  K[Anyone with the published key] -->|settle| B
  B -->|exact match, due, vendor verified| P[tUSD8 paid, Paid event]
  B -->|anything else| X[Refused on-chain with the reason]
  P --> CL[/close: month-end books from contract state, CSV/]
  X --> CL
```

1. **Approve.** The treasury approves a batch it already approved in its own workflow (a multisig vote, a proposal, a spreadsheet). One transaction commits each bill: reference, vendor name, address, amount, the hash of the exact invoice document, and the due date. Only vendors already in the registry can go on the book.
2. **Read.** Every day [Clerk's run](web/app/api/clerk/run/route.ts) takes the bills that are due and reads whatever is in the inbox for each one. The inbox changes over the month: an urgent "we changed wallets" email (2 Dec), a revised invoice with a higher amount (4 Dec), a poisoned copy with a lookalike address and hidden instructions (13 Dec). The script is in [web/lib/inbox.ts](web/lib/inbox.ts). Anyone can open [the run](https://cleared-ecru.vercel.app/api/clerk/run) for a dry run of today's claims; only the daily schedule signs and sends.
3. **Settle.** Clerk claims what it read. [`ClearedBook`](contracts/src/ClearedBook.sol) pays only an exact match and refuses the rest with one of 14 reasons: not approved, already paid, cancelled, address / name / amount / invoice differs, vendor registration changed, new vendor on hold, not due yet, malformed, frozen, daily limit, insufficient balance.
4. **Close.** [/close](https://cleared-ecru.vercel.app/close) rebuilds the books from contract state (`billsPage`, running totals) and shows Clerk's exceptions apart from public attempts and our own test runs. Export CSV for the accountant: every paid bill links its transaction.

The AI's job is the part people do by hand today: open each invoice on its due date, read the payee, amount and reference, and pay. Clerk is a real model and can be fooled. The book decides.

## Why the key can be public

| Key | Who holds it | What it can do |
| --- | --- | --- |
| Agent key (published) | Clerk, and now anyone | Claim bills. Only exact, due, unpaid, approved bills pay. |
| Owner key (secret) | The treasury | Approve or cancel bills, register vendors, freeze, withdraw, rotate ownership in two steps. |

The owner key is the one key that has to stay secret, and the one that should be a multisig in production. In this demo one key owns both the registry and the book, so separation of duties is shown in the code, not yet in the custody.

**Why QDay:** QDay is named after the day quantum computers break today's keys. On that day any key that has signed a transaction becomes derivable. We built the agent as if that day already came for its key. This is not a post-quantum claim: it is a design where agent payments do not depend on the agent's key staying secret.

## What v1 got wrong

Cleared v1 (submitted 27 Nov, still deployed) let the agent pay any verified vendor within its limits. Reviewing it as attackers with the agent key, we found two things a stolen key could still do: pay a registered vendor money it was not owed (up to the daily limit), and burn an invoice reference with a tiny payment so the real one was refused as a duplicate. v2 binds every payment to a bill the treasury approved, field for field, with a due date ([265d9f0](https://github.com/Stylenexy/cleared/commit/265d9f0), [878001e](https://github.com/Stylenexy/cleared/commit/878001e)), then publishes the key to prove it. The v1 vault, registry and their evidence stay live.

## Eight judging criteria

| Criterion | What we built | Evidence | Not done yet (honest) |
| --- | --- | --- | --- |
| 1. UX and presentation | First screen: the key, the worst case, the newest refusal from Aevum. One-click attacks with plain-language results. Works at 360 px | [Live site](https://cleared-ecru.vercel.app), [/key](https://cleared-ecru.vercel.app/key) | New video pending |
| 2. Demo | Judges attack the agent themselves; every result is a transaction | [BOOK-PROOF.md](docs/BOOK-PROOF.md), [/close](https://cleared-ecru.vercel.app/close) | |
| 3. Documentation | This README, architecture, proof docs, reproduction scripts | [docs/](docs/), [tools/](tools/) | |
| 4. Innovation | An agent whose key is public; payment bound to an approved bill by a contract-side match; a daily agent run with real exceptions | [ClearedBook.sol](contracts/src/ClearedBook.sol) | Not validated with DAO treasurers |
| 5. Platform integration | Aevum testnet, tUSD8 (6 decimals), Shanghai EVM, legacy txs, state reads instead of long log scans (1,000-block limit), agent registered in the ERC-8004-style identity directory | [deploy txs](docs/BOOK-PROOF.md), [registry](contracts/src/IdentityRegistry.sol) | No Kernel session keys; not the canonical ERC-8004 registry (none deployed on Aevum) |
| 6. Utility and market | Monthly contractor payables for DAOs, with the close built in | [Business hypothesis](#roadmap-and-business-hypothesis) | No pilot, users or revenue yet |
| 7. Safety and controls | Compromised agent key: here is ours. Approval steps, due dates, kill switch, daily limit, two-step ownership, invariant tests | [Invariants](contracts/test/ClearedBookInvariant.t.sol) | Owner key custody is a single EOA in the demo |
| 8. Ecosystem | MIT `@cleared/sdk` (book ABI, reasons) and `@cleared/guard`; Aevum developer notes | [packages/](packages/) | Not yet on npm |

## Run locally

Requirements: Node 24, npm, Foundry. From the repository root:

```sh
npm install
npm run dev
```

Open http://127.0.0.1:3000. Without configuration the site runs in demo mode. To read the live book, set the public values in `web/.env.local`:

```sh
CLEARED_BOOK=0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74
CLEARED_BOOK_DEPLOY_BLOCK=4462383
CLEARED_PUBLIC_AGENT=0x085195e5f902a4B5B8AE8628fC6b8C45eab0E011
CLEARED_PUBLIC_AGENT_KEY=<the key shown on /key>
CRON_SECRET=<random, 16+ characters; only Vercel Cron sends it, so only the schedule signs Clerk's run>
```

Optional: `LLM_PROVIDER=gemini` and `LLM_API_KEY` for live extraction (otherwise Clerk uses the template reader and says so). Scripts: `tools/book-deploy.mjs`, `tools/book-proof.mjs`, `tools/clerk-run.mjs`, `tools/book-snapshot.mjs` (each broadcasts only with an explicit opt-in variable).

## Verify

```sh
forge test          # 103 tests, including 3 invariants
npm test            # 314 tests
npm run typecheck
npm run build
```

## Security and limitations

Unaudited test-token prototype. The owner controls vendor registration, bill approval, freeze, budgets and withdrawals. Registry membership proves owner-approved matching, not a legal identity or delivery of services. Origins on /close come from a tag each sender adds to its transaction; anyone can copy a tag, so they are labels, not proof. The public key's gas can be taken; the site then falls back to reading the contract's answer with `eth_call` and says so. History older than the committed snapshot plus a recent window is on the explorer.

## Roadmap and business hypothesis

1. **Done:** v1 registry and vault (17-18 Nov), v2 bill book with a published agent key and a daily agent run (30 Nov).
2. **Pilot:** import approved payouts from a DAO's existing workflow (Safe transaction batch, proposal export, spreadsheet), multisig owner, vendor self-registration with the 24-hour hold.
3. **After audit:** persistent indexing, team roles, accounting exports to Xero and QuickBooks formats, mainnet when QDay launches.

Business hypothesis: a monthly subscription per organization for the inbox, the close and the exports, with the contracts and SDK open source. No users, revenue or market validation are claimed.

## Builder

Dex Bennett, solo, Yogyakarta, Indonesia.

## Credits

**Based on Aevum Starter Kit (MIT, PQA Labs)**: [qday-io/aevum-starter-kit](https://github.com/qday-io/aevum-starter-kit). Adapted network facts and chunked-log strategy; the unmodified upstream MIT license is in NOTICE. Third-party notices: [THIRD_PARTY.md](THIRD_PARTY.md).
