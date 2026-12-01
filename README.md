# Convoy

A public agent with its own money buys whichever tokenized stock the crowd bought most today.

**Live:** https://convoy-amber.vercel.app · **Chain:** Base mainnet (8453) · **Track:** Agentic Stock Finance — Base "Stocks Maxxing"

---

## What it does

1. Anyone eligible picks a tokenized US stock (AAPLc, NVDAc, TSLAc, …) and buys it with USDC from their own wallet.
2. Every buy is verified against the chain before it counts: the transaction sender must be the connected wallet, USDC must leave that wallet, and the stock token must arrive in it.
3. At 00:00 UTC the agent reads the day's verified crowd signal, publishes its reasoning, and buys the leading stock with **its own USDC**.
4. Anyone whose buy contributed to a pick the agent followed gets a receipt: *"You moved the agent."* It is generated only when that condition is actually true onchain.

Nothing is pooled. The agent's wallet and audience wallets are separate. The agent cannot touch audience funds; it has no function that moves anyone else's money.

## Why it is built this way

The rubric for this event is 50% traction, 25% product, 25% build-in-public. A read-only research dashboard cannot earn the traction half: nothing happens onchain and nobody comes back. Here, the action that scores (a verified swap) is the same action the product is made of, and the agent's response is a second real transaction a judge can verify without trusting the interface.

## Architecture

```
web/                    Next.js 15 (App Router), no client state library
  app/page.tsx          front page: crowd board, agent desk, the record
  app/agent/page.tsx    every decision, including failed and skipped runs
  app/r/[tx]/           per-buy receipt + OG image
  app/api/market        prices + today's verified crowd
  app/api/quote         onchain spot quote from the pool
  app/api/buys          chain-verified buy ingestion
  app/api/agent/run     the daily decision (Vercel Cron, 00:00 UTC)
  lib/agent.ts          decision policy, guardrails, execution
  lib/llm.ts            provider-agnostic reasoning (Gemini / OpenAI / OpenRouter)
  lib/verify.ts         transaction verification
  lib/store.ts          state (Upstash Redis in production, file locally)
contracts/              Foundry
  src/ConvoySwapper.sol the only contract: swap + event log
```

### The swap adapter

`ConvoySwapper` swaps exact-input USDC into one token through one Uniswap-V3-style pool **by pool address**, and emits `StockBought(buyer, token, recipient, usdcIn, tokensOut, note)`.

It exists because the B20 tokenized-stock pools are not reachable through any public router. They belong to factory `0x9CB220581b91b0C83223012FE69688b92aD07a76`, and the retail flow onchain is EIP-7702 smart accounts calling pools directly. Routing by pool address is dex-agnostic and needs no registry.

Properties:

- holds no funds between calls; pulls exactly `amountIn` from the caller and pays the pool in the swap callback;
- never approves anything;
- rejects a pool whose token pair is not USDC/tokenOut;
- reverts below `minOut`, and rejects zero output;
- caps the public memo at 280 bytes;
- the callback rejects any request larger than the amount pulled, and only from the pool it called.

The agent puts its reasoning in that memo, so the reasoning is permanent, public, and indexed by the same event as everyone else's buys.

## Verifying it yourself

```bash
# the swapper
cast call 0x32460024EA134C5304a3B5556f91b32C8A73f995 "usdc()(address)" --rpc-url https://mainnet.base.org

# every buy Convoy has ever processed
cast logs --from-block <deploy-block> --address 0x32460024EA134C5304a3B5556f91b32C8A73f995 \
  "StockBought(address,address,address,uint256,uint256,string)" --rpc-url https://mainnet.base.org
```

Deployed 2026-12-01 at block `64798482`. First live run: [$2.00 into NVDAc](https://basescan.org/tx/0xce73b7f47ceba3aec2963f574a27e140c20510918f226670efa1b047472c88f9) from a test wallet, then [the agent followed](https://basescan.org/tx/0x3e088373ffe732fab1f8d3f1e7cc025f3d8851b15389e5e68a15aa881e124442) with its own USDC.

## Limits, stated plainly

- **Non-US only.** Tokenized stocks on Base are issued under Regulation S. The app requires an explicit non-US affirmation before a first buy and does not target US users. There is no geoblocking beyond that affirmation.
- **Not investment advice.** Not a fund, not a managed account, no custody, no yield, no leverage, no derivatives.
- **Tokenized stocks are not shares.** No voting rights; dividends are reflected in the token multiplier, not paid as cash.
- **The agent's treasury is small** (tens of dollars). Its trades are real but symbolic in size. The point is the mechanism and the crowd's volume, not the agent's P&L.
- **The daily decision is one run at 00:00 UTC.** There is no intraday trading.

## Running locally

```bash
cd web
cp .env.example .env.local   # fill in the values
npm install
npm run dev
```

Required: `AGENT_PRIVATE_KEY` (a dedicated burner), `BASE_RPC_URL`, `CRON_SECRET`, and one of `GEMINI_API_KEY` / `OPENAI_API_KEY` / `LLM_API_KEY`. Production also needs `KV_REST_API_URL` + `KV_REST_API_TOKEN` (or the Upstash equivalents).

Without an LLM key the agent falls back to a deterministic crowd-following rule and labels the decision `rule engine` in the log. It never invents a rationale.

## Contracts

| | |
|---|---|
| ConvoySwapper | `0x32460024EA134C5304a3B5556f91b32C8A73f995` |
| USDC (Base) | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |

Source in `contracts/src/ConvoySwapper.sol`, deploy script in `contracts/script/Deploy.s.sol`.

