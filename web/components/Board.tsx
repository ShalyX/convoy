"use client";

import { useEffect, useState } from "react";
import { parseUnits } from "viem";
import { useRouter } from "next/navigation";
import { ERC20_ABI, SWAPPER_ABI, publicClient } from "@/lib/chain";
import { SWAPPER, USDC_ADDRESS, USDC_DECIMALS } from "@/lib/tokens";
import {
  connectAny,
  friendlyError,
  hasWallet,
  isMobileDevice,
  walletConnectConfigured,
  walletDeepLinks,
  walletFor,
} from "@/lib/wallet";

export type BoardStock = {
  symbol: string;
  name: string;
  sector: string;
  address: `0x${string}`;
  pool: `0x${string}`;
  decimals: number;
  priceUsd: number | null;
  change24h: number | null;
  liquidityUsd: number | null;
  crowdBuys: number;
  crowdWallets: number;
  crowdUsd: number;
};

type Phase =
  | "idle"
  | "connecting"
  | "quoting"
  | "approving"
  | "swapping"
  | "indexing"
  | "done"
  | "error";

const PRESETS = [2, 5, 10];
const MIN_USDC = 1;
const MAX_USDC = 50;
const SLIPPAGE_BPS = 200n; // 2% tolerance for a retail buy

function usd(n: number) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

export default function Board({ stocks }: { stocks: BoardStock[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState("5");
  const [ack, setAck] = useState(false);
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<string | null>(null);
  const [walletReady, setWalletReady] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [onMobile, setOnMobile] = useState(false);
  const [deepLinks, setDeepLinks] = useState<{ name: string; url: string }[]>([]);

  const ranked = [...stocks].sort(
    (a, b) =>
      b.crowdWallets - a.crowdWallets ||
      b.crowdUsd - a.crowdUsd ||
      b.crowdBuys - a.crowdBuys,
  );
  const busy =
    phase === "connecting" ||
    phase === "quoting" ||
    phase === "approving" ||
    phase === "swapping" ||
    phase === "indexing";

  useEffect(() => {
    setWalletReady(hasWallet());
    setAck(localStorage.getItem("convoy:eligibility") === "ack");
    setOnMobile(isMobileDevice());
    setDeepLinks(walletDeepLinks());
    // A click that lands before React hydrates is dropped silently. Keeping the
    // buttons disabled until mount means the first click always counts.
    setMounted(true);
  }, []);

  function toggle(symbol: string) {
    setOpen((cur) => (cur === symbol ? null : symbol));
    setPhase("idle");
    setStatus("");
    setTx(null);
  }

  async function buy(stock: BoardStock) {
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum < MIN_USDC || amountNum > MAX_USDC) {
      setPhase("error");
      setStatus(`Enter an amount between $${MIN_USDC} and $${MAX_USDC}.`);
      return;
    }
    if (!ack) {
      setPhase("error");
      setStatus("Confirm the eligibility statement first.");
      return;
    }

    try {
      setPhase("connecting");
      setStatus("Connecting wallet…");
      const account = address ?? (await connectAny());
      setAddress(account);
      localStorage.setItem("convoy:eligibility", "ack");

      const wallet = walletFor(account);

      setPhase("quoting");
      setStatus("Quoting from the pool…");
      const q = await fetch(
        `/api/quote?symbol=${encodeURIComponent(stock.symbol)}&usdc=${amountNum}`,
        { cache: "no-store" },
      );
      if (!q.ok) {
        const body = (await q.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || "Quote unavailable. Try again.");
      }
      const quote = (await q.json()) as { spotOut: string; amountIn: string };
      const spotOut = parseUnits(quote.spotOut, stock.decimals);
      const minOut = (spotOut * (10_000n - SLIPPAGE_BPS)) / 10_000n;
      const amountIn = BigInt(quote.amountIn);

      setStatus("Checking your USDC allowance…");
      const allowance = await publicClient.readContract({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [account, SWAPPER],
      });

      if (allowance < amountIn) {
        setPhase("approving");
        setStatus("Step 1 of 2 — approve USDC in your wallet…");
        const approveHash = await wallet.writeContract({
          address: USDC_ADDRESS,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [SWAPPER, parseUnits("100", USDC_DECIMALS)],
        });
        setStatus("Waiting for the approval to confirm…");
        const rc = await publicClient.waitForTransactionReceipt({
          hash: approveHash,
        });
        if (rc.status !== "success") throw new Error("Approval failed.");
      }

      setPhase("swapping");
      setStatus("Step 2 of 2 — confirm the buy in your wallet…");
      const hash = await wallet.writeContract({
        address: SWAPPER,
        abi: SWAPPER_ABI,
        functionName: "swapExactUsdcIn",
        args: [stock.pool, stock.address, amountIn, minOut, account, ""],
      });
      setStatus("Waiting for the swap to confirm…");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("The swap reverted.");

      setTx(hash);
      setPhase("indexing");
      setStatus("Verifying your buy against the chain…");
      const res = await fetch("/api/buys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txHash: hash,
          user: account,
          symbol: stock.symbol,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Could not verify the buy.");
      }

      setPhase("done");
      setStatus("Confirmed. You are on the board.");
      router.refresh();
    } catch (err) {
      setPhase("error");
      setStatus(friendlyError(err));
    }
  }

  return (
    <table className="board">
      <thead>
        <tr>
          <th>#</th>
          <th>Stock</th>
          <th className="num">Price</th>
          <th className="num">24h</th>
          <th className="num liq">Liquidity</th>
          <th className="num">Wallets</th>
          <th className="num">Moved</th>
          <th aria-label="Buy" />
        </tr>
      </thead>
      <tbody>
        {ranked.map((s, i) => {
          const isOpen = open === s.symbol;
          const isLeader = i === 0 && s.crowdWallets > 0;
          return (
            <RowGroup
              key={s.symbol}
              stock={s}
              index={i}
              isOpen={isOpen}
              isLeader={isLeader}
              busy={busy}
              mounted={mounted}
              amount={amount}
              setAmount={setAmount}
              ack={ack}
              setAck={(v) => {
                setAck(v);
                if (v) localStorage.setItem("convoy:eligibility", "ack");
                else localStorage.removeItem("convoy:eligibility");
              }}
              address={address}
              walletReady={walletReady}
              onMobile={onMobile}
              deepLinks={deepLinks}
              phase={phase}
              status={status}
              tx={tx}
              onToggle={() => toggle(s.symbol)}
              onBuy={() => buy(s)}
            />
          );
        })}
      </tbody>
    </table>
  );
}

type RowProps = {
  stock: BoardStock;
  index: number;
  isOpen: boolean;
  isLeader: boolean;
  busy: boolean;
  mounted: boolean;
  amount: string;
  setAmount: (v: string) => void;
  ack: boolean;
  setAck: (v: boolean) => void;
  address: `0x${string}` | null;
  walletReady: boolean;
  onMobile: boolean;
  deepLinks: { name: string; url: string }[];
  phase: Phase;
  status: string;
  tx: string | null;
  onToggle: () => void;
  onBuy: () => void;
};

function RowGroup(props: RowProps) {
  const {
    stock: s,
    index,
    isOpen,
    isLeader,
    busy,
    mounted,
    amount,
    setAmount,
    ack,
    setAck,
    address,
    walletReady,
    onMobile,
    deepLinks,
    phase,
    status,
    tx,
    onToggle,
    onBuy,
  } = props;

  return (
    <>
      <tr className={isLeader ? "lead-pick" : undefined}>
        <td className="rank">{String(index + 1).padStart(2, "0")}</td>
        <td>
          <div className="tick">{s.symbol}</div>
          <div className="company">{s.name}</div>
        </td>
        <td className="num price">{s.priceUsd ? usd(s.priceUsd) : "—"}</td>
        <td className="num">
          {s.change24h === null ? (
            <span className="delta">—</span>
          ) : (
            <span className={`delta ${s.change24h >= 0 ? "up" : "down"}`}>
              {s.change24h >= 0 ? "▲" : "▼"} {Math.abs(s.change24h).toFixed(2)}%
            </span>
          )}
        </td>
        <td
          className="num mono liq"
          style={{ fontSize: 12, color: "var(--ink-soft)" }}
        >
          {s.liquidityUsd
            ? `$${Math.round(s.liquidityUsd).toLocaleString("en-US")}`
            : "—"}
        </td>
        <td className="num">
          <span
            className={`crowd-count ${s.crowdWallets === 0 ? "zero" : ""}`}
            title={`${s.crowdBuys} verified ${s.crowdBuys === 1 ? "buy" : "buys"}`}
          >
            {s.crowdWallets}
          </span>
        </td>
        <td className="num">
          <span className={`crowd-count ${s.crowdUsd === 0 ? "zero" : ""}`}>
            {s.crowdUsd ? usd(s.crowdUsd) : "—"}
          </span>
        </td>
        <td className="buy-cell">
          <button
            type="button"
            className="buy-btn"
            data-symbol={s.symbol}
            aria-expanded={isOpen}
            aria-controls={`buy-${s.symbol}`}
            disabled={!mounted}
            onClick={onToggle}
          >
            {isOpen ? "Close" : "Buy"}
          </button>
        </td>
      </tr>

      {isOpen ? (
        <tr>
          <td colSpan={8} style={{ padding: 0, borderBottom: 0 }}>
            <div className="buy-panel" id={`buy-${s.symbol}`}>
              <h3>
                Buy {s.symbol} with USDC
                <span
                  className="mono"
                  style={{ fontSize: 13, marginLeft: 10, color: "var(--ink-soft)" }}
                >
                  {s.priceUsd ? `${usd(s.priceUsd)} / token` : "price unavailable"}
                </span>
              </h3>
              <p className="hint">
                Your USDC becomes {s.symbol} in your own wallet through one
                onchain swap. Your buy counts toward today&rsquo;s crowd signal
                once it is verified onchain.
              </p>

              <div className="amount-row">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="chip"
                    aria-pressed={amount === String(p)}
                    onClick={() => setAmount(String(p))}
                    disabled={busy}
                  >
                    ${p}
                  </button>
                ))}
                <input
                  className="amount-input"
                  inputMode="decimal"
                  value={amount}
                  aria-label="Amount in USDC"
                  onChange={(e) =>
                    setAmount(e.target.value.replace(/[^0-9.]/g, ""))
                  }
                  disabled={busy}
                />
                <span
                  className="mono"
                  style={{ fontSize: 12, color: "var(--ink-soft)" }}
                >
                  USDC
                </span>
              </div>

              <label className="gate">
                <input
                  type="checkbox"
                  checked={ack}
                  disabled={busy}
                  onChange={(e) => setAck(e.target.checked)}
                />
                <span>
                  I am not a US person and I am not in a restricted
                  jurisdiction. I understand tokenized stocks are not shares,
                  carry no voting rights, and this is not investment advice.
                </span>
              </label>

              <div className="action-row">
                {onMobile && !walletReady ? null : (
                <button
                  type="button"
                  className="primary"
                  onClick={onBuy}
                  disabled={busy || !ack || !walletReady || !mounted}
                >
                  {!mounted
                    ? "Loading…"
                    : busy
                      ? "Working…"
                      : !walletReady
                        ? "No wallet detected"
                        : address
                          ? `Buy $${amount} of ${s.symbol}`
                          : `Connect & buy $${amount}`}
                </button>
                )}

                {status ? (
                  <span
                    className={`status ${
                      phase === "done" ? "ok" : phase === "error" ? "err" : ""
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    {status}
                  </span>
                ) : null}

                {tx ? (
                  <a className="mono" style={{ fontSize: 12 }} href={`/r/${tx}`}>
                    Your receipt →
                  </a>
                ) : null}
              </div>

              {!walletReady ? (
                <div style={{ marginTop: 10 }}>
                  {onMobile ? (
                    <>
                      <p className="hint" style={{ marginBottom: 8 }}>
                        This page has no wallet attached. On a phone, open it
                        inside your wallet&rsquo;s own browser:
                      </p>
                      <div className="amount-row" style={{ marginBottom: 0 }}>
                        {deepLinks.map((l) => (
                          <a
                            key={l.name}
                            className="ghost"
                            href={l.url}
                            style={{
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flex: "1 1 100%",
                            }}
                          >
                            Open in {l.name}
                          </a>
                        ))}
                      </div>
                      <p className="hint" style={{ marginTop: 8 }}>
                        Either one reopens this same page with the wallet
                        connected. Your USDC stays in your wallet until the swap.
                      </p>
                    </>
                  ) : (
                    <p className="hint">
                      A browser wallet on Base is required.{" "}
                      <a
                        href="https://rabby.io"
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: "underline" }}
                      >
                        Rabby
                      </a>{" "}
                      or MetaMask both work.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}





