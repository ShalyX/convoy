import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { readState } from "@/lib/store";
import { STOCK_BY_SYMBOL } from "@/lib/tokens";
import { agentAddress } from "@/lib/agent";

export const dynamic = "force-dynamic";

function usd(n: number) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function short(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function when(ts: number) {
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

async function load(hash: string) {
  const state = await readState();
  const buy = state.buys.find(
    (b) => b.txHash.toLowerCase() === hash.toLowerCase(),
  );
  if (!buy) return null;

  // The claim "you moved the agent" is only true if the agent bought the same
  // stock, on the same UTC day, *after* this buy. Anything else is not a receipt.
  const followed = state.decisions
    .filter(
      (d) =>
        d.status === "executed" &&
        d.day === buy.day &&
        d.symbol === buy.symbol &&
        d.ts >= buy.ts &&
        d.txHash,
    )
    .sort((a, b) => a.ts - b.ts)[0];

  const me = agentAddress();
  const crowd = state.buys.filter(
    (b) =>
      b.day === buy.day &&
      b.symbol === buy.symbol &&
      b.user.toLowerCase() !== buy.user.toLowerCase() &&
      (!me || b.user.toLowerCase() !== me.toLowerCase()),
  );
  const walletsThatDay = new Set(
    [buy, ...crowd].map((b) => b.user.toLowerCase()),
  ).size;

  return { buy, followed, crowdCount: walletsThatDay };
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ tx: string }>;
}): Promise<Metadata> {
  const { tx } = await params;
  const data = await load(tx);
  if (!data) return { title: "Receipt not found" };
  const { buy, followed } = data;
  return {
    title: followed
      ? `I moved the agent into ${buy.symbol}`
      : `${buy.symbol} buy receipt`,
    description: followed
      ? `Bought ${usd(buy.usdc)} of ${buy.symbol}. The agent followed with its own money.`
      : `A verified ${buy.symbol} buy on Convoy.`,
    openGraph: { images: [`/r/${tx}/opengraph-image`] },
    twitter: { card: "summary_large_image" },
  };
}

export default async function Receipt({
  params,
}: {
  params: Promise<{ tx: string }>;
}) {
  const { tx } = await params;
  const data = await load(tx);
  if (!data) notFound();

  const { buy, followed, crowdCount } = data;
  const stock = STOCK_BY_SYMBOL.get(buy.symbol);

  return (
    <main style={{ padding: "0 0 40px" }}>
      <div className="wrap" style={{ paddingTop: 18 }}>
        <Link href="/" className="mono" style={{ fontSize: 12 }}>
          ← Front page
        </Link>
      </div>

      <div className="receipt">
        {followed ? (
          <div className="stamp">
            You moved
            <br />
            the agent
          </div>
        ) : null}

        <div className="brand">
          Convoy
          <span className="kicker">Receipt</span>
        </div>

        <h1>
          {followed
            ? `The agent followed you into ${buy.symbol}.`
            : `You bought ${buy.symbol}.`}
        </h1>

        <p className="sub">
          {followed
            ? crowdCount === 1
              ? `This was the only verified ${buy.symbol} buy that day. The agent read that signal and spent its own money on the same stock.`
              : `This buy was one of ${crowdCount} wallets buying ${buy.symbol} that day. The agent read that signal and spent its own money on the same stock.`
            : `Verified onchain and counted toward today's crowd signal for ${buy.symbol}. The agent decides once a day, at 00:00 UTC — if ${buy.symbol} wins the day, it follows with its own money.`}
        </p>

        <div className="facts">
          <div className="fact">
            <div className="k">Spent</div>
            <div className="v">{usd(buy.usdc)}</div>
          </div>
          <div className="fact">
            <div className="k">Received</div>
            <div className="v">
              {buy.tokens.toFixed(6)}
              <span style={{ fontSize: 12, color: "var(--ink-soft)" }}> {buy.symbol}</span>
            </div>
          </div>
          <div className="fact">
            <div className="k">Wallet</div>
            <div className="v" style={{ fontSize: 15 }}>
              {short(buy.user)}
            </div>
          </div>
        </div>

        {followed ? (
          <p className="note">
            {followed.reasoning}
          </p>
        ) : null}

        <div
          className="mono"
          style={{ fontSize: 12, display: "grid", gap: 6, marginBottom: 16 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
            <span style={{ color: "var(--ink-soft)" }}>Your transaction</span>
            <a
              href={`https://basescan.org/tx/${buy.txHash}`}
              target="_blank"
              rel="noreferrer"
            >
              {buy.txHash.slice(0, 16)}…
            </a>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
            <span style={{ color: "var(--ink-soft)" }}>Time</span>
            <span>{when(buy.ts)}</span>
          </div>
          {followed?.txHash ? (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
              <span style={{ color: "var(--ink-soft)" }}>The agent&rsquo;s follow</span>
              <a
                href={`https://basescan.org/tx/${followed.txHash}`}
                target="_blank"
                rel="noreferrer"
              >
                {followed.txHash.slice(0, 16)}…
              </a>
            </div>
          ) : null}
          {stock ? (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
              <span style={{ color: "var(--ink-soft)" }}>Token</span>
              <span>{stock.address}</span>
            </div>
          ) : null}
        </div>

        <p className="fine">
          Convoy is not investment advice and is not a fund or a managed account.
          Your stock is in your own wallet. Tokenized stocks are not shares, carry
          no voting rights, and are offered to non-US persons only. Every figure on
          this page is read back from Base mainnet.
        </p>
      </div>
    </main>
  );
}

