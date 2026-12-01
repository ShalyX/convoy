import Board, { type BoardStock } from "@/components/Board";
import { ERC20_ABI, publicClient } from "@/lib/chain";
import { agentAddress } from "@/lib/agent";
import { getMarket } from "@/lib/prices";
import { crowdBuysForDay, crowdForDay, readState, utcDay } from "@/lib/store";
import { STOCKS } from "@/lib/tokens";
import { agentUsdcBalance } from "@/lib/verify";

export const dynamic = "force-dynamic";

function usd(n: number, opts: Intl.NumberFormatOptions = {}) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
    ...opts,
  });
}

function short(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function utcTime(ts: number) {
  return new Date(ts).toLocaleTimeString("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function Home() {
  const [state, market] = await Promise.all([
    readState(),
    getMarket().catch(() => new Map()),
  ]);

  const day = utcDay();
  const agent = agentAddress();
  const crowd = crowdForDay(state, day, agent ? [agent] : []);
  const now = Date.now();

  const stocks: BoardStock[] = STOCKS.map((s) => {
    const m = market.get(s.symbol);
    const c = crowd.find((x) => x.symbol === s.symbol);
    return {
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      address: s.address,
      pool: s.pool,
      decimals: s.decimals,
      priceUsd: m?.priceUsd ?? null,
      change24h: m?.change24h ?? null,
      liquidityUsd: m?.liquidityUsd ?? null,
      crowdBuys: c?.buys ?? 0,
      crowdWallets: c?.wallets ?? 0,
      crowdUsd: Number((c?.usd ?? 0).toFixed(2)),
    };
  });

  const [usdcBalance, holdings] = await Promise.all([
    agent ? agentUsdcBalance(agent).catch(() => null) : Promise.resolve(null),
    agent
      ? Promise.all(
          STOCKS.map(async (s) => {
            try {
              const raw = await publicClient.readContract({
                address: s.address,
                abi: ERC20_ABI,
                functionName: "balanceOf",
                args: [agent],
              });
              return { symbol: s.symbol, amount: Number(raw) / 10 ** s.decimals };
            } catch {
              return { symbol: s.symbol, amount: 0 };
            }
          }),
        ).then((rows) => rows.filter((r) => r.amount > 0))
      : Promise.resolve([]),
  ]);

  const executed = [...state.decisions]
    .reverse()
    .find((d) => d.status === "executed");
  const todayBuys = crowdBuysForDay(state, day, agent ? [agent] : []).sort(
    (a, b) => b.ts - a.ts,
  );
  const allBuys = agent
    ? state.buys.filter((b) => b.user.toLowerCase() !== agent.toLowerCase())
    : state.buys;
  const wallets = new Set(todayBuys.map((b) => b.user.toLowerCase())).size;
  const volume = todayBuys.reduce((sum, b) => sum + b.usdc, 0);
  const walletsAll = new Set(allBuys.map((b) => b.user.toLowerCase())).size;
  const volumeAll = allBuys.reduce((sum, b) => sum + b.usdc, 0);
  // "Today" here means the agent acted today (by timestamp), even when the signal
  // it acted on was the day that just closed.
  const agentBuysToday = state.decisions.filter(
    (d) => d.status === "executed" && utcDay(d.ts) === day,
  );
  const agentBuysAll = state.decisions.filter(
    (d) => d.status === "executed" && d.txHash,
  );

  const leader = crowd[0];
  const dateLabel = new Date(now).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const nextDecision = new Date(
    Date.UTC(
      new Date(now).getUTCFullYear(),
      new Date(now).getUTCMonth(),
      new Date(now).getUTCDate() + 1,
    ),
  );
  const hoursToDecision = Math.max(
    0,
    Math.round((nextDecision.getTime() - now) / 36e5),
  );

  return (
    <main>
      <header className="masthead">
        <div className="wrap">
          <div className="masthead-row">
            <div className="brand">
              Convoy
              <span className="kicker">Agentic stock finance</span>
            </div>
            <div className="dateline">
              {dateLabel.toUpperCase()} · {utcTime(now)} UTC
              <br />
              {day === utcDay() ? "Today's edition" : "Edition"} · Base mainnet
            </div>
          </div>
          <p className="tagline">
            A public agent with its own money buys whichever tokenized stock the
            crowd bought most today. You buy for yourself; the agent follows with
            its own wallet. Nothing is pooled, and every trade is onchain.
          </p>
        </div>
      </header>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <div style={{ display: "flex" }} key={copy}>
              {stocks.map((s) => (
                <span className="ticker-item" key={`${copy}-${s.symbol}`}>
                  <span className="sym">{s.symbol}</span>
                  <span>{s.priceUsd ? usd(s.priceUsd) : "—"}</span>
                  <span className={`chg ${(s.change24h ?? 0) >= 0 ? "up" : "down"}`}>
                    {(s.change24h ?? 0) >= 0 ? "+" : ""}
                    {(s.change24h ?? 0).toFixed(2)}%
                  </span>
                  <span style={{ color: "var(--ink-soft)" }}>
                    {s.crowdBuys} {s.crowdBuys === 1 ? "buy" : "buys"}
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section className="wrap" aria-label="Today's numbers">
        <div className="metrics">
          <div className="metric">
            <div className="label">Wallets</div>
            <div className="value">
              {walletsAll}
              <small> · {wallets} today</small>
            </div>
          </div>
          <div className="metric">
            <div className="label">Verified buys</div>
            <div className="value">
              {allBuys.length}
              <small> · {todayBuys.length} today</small>
            </div>
          </div>
          <div className="metric">
            <div className="label">USDC moved</div>
            <div className="value">
              {usd(volumeAll)}
              <small> · {usd(volume)} today</small>
            </div>
          </div>
          <div className="metric">
            <div className="label">Agent trades</div>
            <div className="value">
              {agentBuysAll.length}
              <small>
                {" "}
                · {agentBuysToday.length > 0 ? "done today" : "next 00:00 UTC"}
              </small>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="lead-grid">
          <section className="col-main" aria-label="The crowd board">
            <div className="section-head">
              <h2>
                {leader
                  ? `The crowd is buying ${leader.symbol}`
                  : "No conviction yet today"}
              </h2>
              <span className="meta">
                {leader
                  ? `${leader.wallets ?? leader.buys} ${(leader.wallets ?? leader.buys) === 1 ? "wallet" : "wallets"} · ${usd(leader.usd)} · ${leader.buys} ${leader.buys === 1 ? "buy" : "buys"}`
                  : "UTC day " + day}
              </span>
            </div>
            <div style={{ marginTop: 14 }}>
              <Board stocks={stocks} />
            </div>
            <p
              style={{
                fontSize: 11.5,
                color: "var(--ink-soft)",
                marginTop: 12,
                display: "flex",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <span>
                Prices and liquidity: DexScreener, cached 30s. Buys settle against
                the pool, not this table.
              </span>
              <span className="mono">
                {market.size > 0 ? "prices live" : "price source unavailable"}
              </span>
            </p>
          </section>

          <aside className="col-side" aria-label="The agent's desk">
            <div className="section-head">
              <h2>The agent&rsquo;s desk</h2>
              <span className="meta">its own money</span>
            </div>

            <div className="desk-block">
              <div className="desk-label">Wallet</div>
              {agent ? (
                <>
                  <div className="wallet-line">
                    <a
                      href={`https://basescan.org/address/${agent}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {short(agent)}
                    </a>
                    <span style={{ color: "var(--ink-soft)" }}>Base</span>
                  </div>
                  <div className="wallet-line">
                    <span>USDC</span>
                    <span>{usdcBalance === null ? "—" : usd(usdcBalance)}</span>
                  </div>
                  {holdings.length === 0 ? (
                    <div className="wallet-line">
                      <span>Stocks</span>
                      <span style={{ color: "var(--ink-soft)" }}>none yet</span>
                    </div>
                  ) : (
                    holdings.map((h) => (
                      <div className="wallet-line" key={h.symbol}>
                        <span>{h.symbol}</span>
                        <span>{h.amount.toFixed(4)}</span>
                      </div>
                    ))
                  )}
                </>
              ) : (
                <div className="wallet-line">
                  <span>Not configured</span>
                </div>
              )}
            </div>

            {executed ? (
              <div className="dispatch">
                <div className="dateline-sm">
                  Last dispatch · {utcTime(executed.ts)} UTC ·{" "}
                  {executed.source === "llm" ? "language model" : "rule engine"}
                </div>
                <p className="reason">{executed.reasoning}</p>
                <p className="crowd-note">
                  Acted on:{" "}
                  {executed.crowd.length > 0
                    ? executed.crowd
                        .slice(0, 3)
                        .map((c) => `${c.symbol} ${c.buys}×`)
                        .join(" · ")
                    : "no crowd data"}
                  {" — "}
                  spent {usd(executed.usdSpent)} on {executed.symbol}
                </p>
                {executed.txHash ? (
                  <a
                    className="txline"
                    href={`https://basescan.org/tx/${executed.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {executed.txHash}
                  </a>
                ) : null}
              </div>
                ) : (
                  <p className="waiting">
                    No dispatch yet. The agent does not move without a verified
                    crowd signal.
                  </p>
                )}

                {holdings.length > 0 && !executed ? (
                  <p
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      color: "var(--ink-soft)",
                      margin: "10px 0 0",
                      lineHeight: 1.5,
                    }}
                  >
                    Holdings above are launch-day swap tests, not a decision. They
                    are on Basescan under the same wallet.
                  </p>
                ) : null}

            <div
              className="mono"
              style={{
                fontSize: 11,
                color: "var(--ink-soft)",
                marginTop: 16,
                borderTop: "1px solid var(--rule)",
                paddingTop: 10,
              }}
            >
              Next decision: 00:00 UTC
              {hoursToDecision > 0 ? ` · in ~${hoursToDecision}h` : ""}
            </div>
          </aside>
        </div>

        <section className="record" aria-label="The record">
          <div className="section-head">
            <h2>The record</h2>
            <span className="meta">verified onchain · today</span>
          </div>
          {todayBuys.length === 0 ? (
            <p className="empty">
              No verified buys yet today. The board is open; the agent is waiting.
            </p>
          ) : (
            <table className="board">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Wallet</th>
                  <th>Stock</th>
                  <th className="num">USDC</th>
                  <th className="num">Tokens</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {todayBuys.slice(0, 25).map((b) => (
                  <tr key={b.txHash}>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {utcTime(b.ts)}
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {short(b.user)}
                    </td>
                    <td className="tick">{b.symbol}</td>
                    <td className="num mono">{usd(b.usdc)}</td>
                    <td className="num mono" style={{ fontSize: 12 }}>
                      {b.tokens.toFixed(6)}
                    </td>
                    <td>
                      <a
                        className="mono"
                        style={{ fontSize: 11.5 }}
                        href={`https://basescan.org/tx/${b.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {b.txHash.slice(0, 10)}…
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <footer className="foot">
        <div className="wrap">
          <div>
            <h4>What this is</h4>
            <p>
              An autonomous agent on Base that spends its own USDC on tokenized
              stocks, following the strongest crowd signal each day. Audience buys
              are real swaps from audience wallets; the agent&rsquo;s buys are real
              swaps from its own.
            </p>
            <p className="mono">
              Swapper 0x32460024…f995 · Base mainnet 8453
            </p>
          </div>
          <div>
            <h4>What this is not</h4>
            <p>
              Not investment advice. Not a fund, a pooled vehicle, or a managed
              account. No custody: your stock stays in your wallet. No yield, no
              leverage, no derivatives. Tokenized stocks are not shares and carry
              no voting rights.
            </p>
          </div>
          <div>
            <h4>Who can use it</h4>
            <p>
              Non-US persons only. Tokenized stocks are offered under Regulation S
              and are not available to US persons. You affirm your eligibility
              before your first buy.
            </p>
            <p>
              <a href="/agent" style={{ textDecoration: "underline" }}>
                Full decision log →
              </a>
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}


