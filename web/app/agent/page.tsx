import Link from "next/link";
import { readState } from "@/lib/store";
import { agentAddress } from "@/lib/agent";
import { ERC20_ABI, publicClient } from "@/lib/chain";
import { STOCKS } from "@/lib/tokens";
import { getMarket } from "@/lib/prices";
import { agentUsdcBalance } from "@/lib/verify";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Decision log",
  description:
    "Every decision the Convoy agent has made, with the crowd signal it acted on, the transaction it sent, and the treasury it spent from.",
};

function usd(n: number) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function stamp(ts: number) {
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export default async function AgentLog() {
  const state = await readState();
  const decisions = [...state.decisions].reverse();
  const agent = agentAddress();

  // Treasury: what the agent holds, what it paid, what that is worth now.
  const positions = agent
    ? (
        await Promise.all(
          STOCKS.map(async (s) => {
            const raw = await publicClient
              .readContract({
                address: s.address,
                abi: ERC20_ABI,
                functionName: "balanceOf",
                args: [agent],
              })
              .catch(() => 0n);
            return { stock: s, units: Number(raw) / 10 ** s.decimals };
          }),
        )
      ).filter((p) => p.units > 0)
    : [];

  const market = await getMarket().catch(() => new Map());
  const usdc = agent ? await agentUsdcBalance(agent).catch(() => null) : null;

  const rows = positions.map((p) => {
    const spent = state.decisions
      .filter((d) => d.status === "executed" && d.symbol === p.stock.symbol)
      .reduce((sum, d) => sum + d.usdSpent, 0);
    const bought = state.decisions
      .filter((d) => d.status === "executed" && d.symbol === p.stock.symbol)
      .reduce((sum, d) => sum + d.tokensBought, 0);
    const price = market.get(p.stock.symbol)?.priceUsd ?? null;
    const value = price === null ? null : p.units * price;
    return { ...p, spent, bought, price, value };
  });

  const basis = rows.reduce((sum, r) => sum + r.spent, 0);
  const valueNow = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);

  return (
    <main>
      <header className="masthead">
        <div className="wrap">
          <div className="masthead-row">
            <div className="brand">
              <Link href="/">Convoy</Link>
              <span className="kicker">Decision log</span>
            </div>
            <div className="dateline">
              <Link href="/">← Front page</Link>
            </div>
          </div>
        </div>
      </header>

      <div className="wrap" style={{ paddingTop: 26, paddingBottom: 40 }}>
        <div className="section-head">
          <h2>The treasury</h2>
          <span className="meta">
            {usdc === null ? "—" : `${usd(usdc)} USDC`} · Base mainnet
          </span>
        </div>

        <p style={{ fontSize: 13, color: "var(--ink-soft)", maxWidth: "70ch" }}>
          The agent&rsquo;s own money, read from the chain. It has no access to
          anyone else&rsquo;s funds and no function that can move them. Cost basis
          is what the agent actually paid in its recorded decisions; anything in
          the wallet that predates those decisions is labelled as a test buy
          rather than folded into a result.
        </p>

        {rows.length === 0 ? (
          <p
            className="empty"
            style={{ fontFamily: "var(--serif)", fontSize: 19 }}
          >
            No stock positions yet.
          </p>
        ) : (
          <table className="board" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>Holding</th>
                <th className="num">Units</th>
                <th className="num">Cost basis</th>
                <th className="num">Price now</th>
                <th className="num">Value now</th>
                <th className="num">P / L</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const untracked = r.units - r.bought > 1e-9;
                // P/L only on the units the agent actually bought in a recorded
                // decision. Launch test buys are excluded so a test swap can
                // never look like performance.
                const pl =
                  r.price === null || r.spent === 0
                    ? null
                    : r.price * r.bought - r.spent;
                return (
                  <tr key={r.stock.symbol}>
                    <td>
                      <div className="tick">{r.stock.symbol}</div>
                      <div className="company">{r.stock.name}</div>
                    </td>
                    <td className="num mono">{r.units.toFixed(6)}</td>
                    <td className="num mono">
                      {r.spent > 0 ? usd(r.spent) : "—"}
                      {untracked ? (
                        <div
                          className="mono"
                          style={{ fontSize: 10.5, color: "var(--ink-soft)" }}
                        >
                          incl. launch test buy
                        </div>
                      ) : null}
                    </td>
                    <td className="num mono">
                      {r.price === null ? "—" : usd(r.price)}
                    </td>
                    <td className="num mono">
                      {r.value === null ? "—" : usd(r.value)}
                    </td>
                    <td className="num">
                      <span
                        className={`delta ${
                          pl === null ? "" : pl >= 0 ? "up" : "down"
                        }`}
                      >
                        {pl === null
                          ? "—"
                          : `${pl >= 0 ? "+" : "−"}${usd(Math.abs(pl))}`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <p
          className="mono"
          style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 10 }}
        >
          Cost basis {basis > 0 ? usd(basis) : "— (no recorded trades yet)"} ·
          value now {usd(valueNow)} · prices from DexScreener, cached 30s. Test
          buys are not counted as results.
        </p>

        <div className="section-head" style={{ marginTop: 34 }}>
          <h2>Every dispatch</h2>
          <span className="meta">
            {decisions.length} {decisions.length === 1 ? "entry" : "entries"} · UTC
          </span>
        </div>

        <p style={{ fontSize: 13, color: "var(--ink-soft)", maxWidth: "68ch" }}>
          The agent runs once a day at 00:00 UTC and judges the UTC day that just
          closed. It reads the verified crowd signal — distinct wallets per stock —
          picks one, and spends its own USDC. Failed and skipped runs are shown as
          they happened: nothing is hidden or retried into a cleaner story.
        </p>

        {decisions.length === 0 ? (
          <p className="empty" style={{ fontFamily: "var(--serif)", fontSize: 19 }}>
            No decisions recorded yet. The agent has not had a verified crowd
            signal to act on.
          </p>
        ) : (
          <div style={{ marginTop: 18 }}>
            {decisions.map((d) => (
              <article
                key={d.id}
                style={{
                  borderTop: "1px solid var(--ink)",
                  padding: "16px 0 18px",
                  display: "grid",
                  gridTemplateColumns: "190px minmax(0,1fr) 210px",
                  gap: 20,
                }}
              >
                <div>
                  <div className="mono" style={{ fontSize: 11.5 }}>
                    {stamp(d.ts)}
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: 11,
                      color:
                        d.status === "executed"
                          ? "var(--up)"
                          : d.status === "failed"
                            ? "var(--down)"
                            : "var(--ink-soft)",
                      marginTop: 4,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    {d.status}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 4 }}
                  >
                    {d.source === "llm" ? "language model" : "rule engine"}
                  </div>
                </div>

                <div>
                  <p
                    style={{
                      fontFamily: "var(--serif)",
                      fontSize: 19,
                      lineHeight: 1.35,
                      margin: "0 0 8px",
                    }}
                  >
                    {d.reasoning}
                  </p>
                  {d.error ? (
                    <p
                      className="mono"
                      style={{ fontSize: 11.5, color: "var(--down)" }}
                    >
                      {d.error}
                    </p>
                  ) : null}
                  <p
                    className="mono"
                    style={{ fontSize: 11.5, color: "var(--ink-soft)" }}
                  >
                    Signal day {d.day} ·{" "}
                    {d.crowd.length > 0
                      ? d.crowd
                          .map(
                            (c) =>
                              `${c.symbol} ${
                                c.wallets ?? c.buys
                              } wallet${(c.wallets ?? c.buys) === 1 ? "" : "s"} ${usd(
                                c.usd,
                              )}`,
                          )
                          .join(" · ")
                      : "none"}
                  </p>
                </div>

                <div>
                  <div className="wallet-line">
                    <span>Pick</span>
                    <span>{d.symbol}</span>
                  </div>
                  <div className="wallet-line">
                    <span>Spent</span>
                    <span>{usd(d.usdSpent)}</span>
                  </div>
                  <div className="wallet-line">
                    <span>Received</span>
                    <span>{d.tokensBought.toFixed(6)}</span>
                  </div>
                  {d.txHash ? (
                    <a
                      className="mono"
                      style={{
                        fontSize: 11,
                        wordBreak: "break-all",
                        display: "block",
                        marginTop: 8,
                      }}
                      href={`https://basescan.org/tx/${d.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {d.txHash.slice(0, 18)}…
                    </a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

        <div
          className="mono"
          style={{
            marginTop: 26,
            fontSize: 11.5,
            color: "var(--ink-soft)",
            borderTop: "1px solid var(--rule)",
            paddingTop: 12,
          }}
        >
          Agent wallet:{" "}
          {agent ? (
            <a
              href={`https://basescan.org/address/${agent}`}
              target="_blank"
              rel="noreferrer"
            >
              {agent}
            </a>
          ) : (
            "not configured"
          )}
        </div>
      </div>
    </main>
  );
}
