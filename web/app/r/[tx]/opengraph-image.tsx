import { ImageResponse } from "next/og";
import { readState } from "@/lib/store";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function usd(n: number) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

export default async function Image({
  params,
}: {
  params: Promise<{ tx: string }>;
}) {
  const { tx } = await params;
  const state = await readState();
  const buy = state.buys.find(
    (b) => b.txHash.toLowerCase() === tx.toLowerCase(),
  );

  const followed = buy
    ? state.decisions.find(
        (d) =>
          d.status === "executed" &&
          d.day === buy.day &&
          d.symbol === buy.symbol &&
          d.ts >= buy.ts,
      )
    : undefined;

  const headline = !buy
    ? "Convoy"
    : followed
      ? `The agent followed me into ${buy.symbol}.`
      : `I bought ${buy.symbol} on Convoy.`;

  const facts = [
    { k: "SPENT", v: buy ? usd(buy.usdc) : "—" },
    { k: "RECEIVED", v: buy ? `${buy.tokens.toFixed(6)} ${buy.symbol}` : "—" },
    { k: "WHERE", v: "Base mainnet" },
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f6f3ea",
          padding: 64,
          color: "#15150f",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
          }}
        >
          <div style={{ display: "flex", fontSize: 40, letterSpacing: -1 }}>
            Convoy
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 20,
              letterSpacing: 3,
              color: "#c8401b",
            }}
          >
            {followed ? "YOU MOVED THE AGENT" : "VERIFIED ONCHAIN"}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            fontSize: 76,
            lineHeight: 1.05,
            letterSpacing: -2,
            maxWidth: 1000,
          }}
        >
          {headline}
        </div>

        <div style={{ display: "flex", width: "100%", flexDirection: "column" }}>
          <div style={{ display: "flex", height: 2, background: "#15150f" }} />
          <div style={{ display: "flex", gap: 48, paddingTop: 22 }}>
            {facts.map((f) => (
              <div
                key={f.k}
                style={{ display: "flex", flexDirection: "column", gap: 4 }}
              >
                <div style={{ display: "flex", fontSize: 15, letterSpacing: 2, color: "#5c5a4e" }}>
                  {f.k}
                </div>
                <div style={{ display: "flex", fontSize: 26 }}>{f.v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
