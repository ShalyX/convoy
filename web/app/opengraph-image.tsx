import { ImageResponse } from "next/og";
import { agentAddress } from "@/lib/agent";
import { crowdForDay, readState, utcDay } from "@/lib/store";
import { STOCKS } from "@/lib/tokens";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PAPER = "#f6f3ea";
const INK = "#15150f";
const MUTED = "#5c5a4e";
const SIGNAL = "#c8401b";

function usd(n: number) {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

function shortDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return d
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
}

export default async function Image() {
  const day = utcDay();
  const state = await readState();
  const agent = agentAddress();
  const exclude = agent ? [agent] : [];
  const crowd = crowdForDay(state, day, exclude);
  const leader = crowd[0];

  const last = state.decisions.find((d) => d.status === "executed");

  // Before the crowd acts, the preview should still show the last real pick
  // instead of an empty board. An unfilled newspaper is a bad first impression
  // and a worse link preview.
  const lastCrowdDay = [...state.buys]
    .filter((b) => !exclude.some((a) => a.toLowerCase() === b.user.toLowerCase()))
    .map((b) => b.day)
    .sort()
    .at(-1);
  const lastCrowd = lastCrowdDay
    ? crowdForDay(state, lastCrowdDay, exclude)[0]
    : undefined;

  const headline = leader
    ? `Today the crowd bought ${leader.symbol}.`
    : "Every day the crowd picks one stock.";

  const sub = leader
    ? "The agent follows the strongest signal with its own money."
    : "A public agent on Base buys whichever one led, with its own money.";

  const facts = leader
    ? [
        { k: "CROWD WALLETS", v: String(leader.wallets) },
        { k: "CROWD MOVED", v: usd(leader.usd) },
        {
          k: "AGENT'S LAST BUY",
          v: last ? `${last.tokensBought.toFixed(4)} ${last.symbol}` : "—",
        },
      ]
    : [
        {
          k: "LAST CROWD PICK",
          v: lastCrowdDay
            ? `${lastCrowd?.symbol ?? "—"} · ${shortDay(lastCrowdDay)}`
            : "—",
        },
        { k: "MARKETS", v: `${STOCKS.length} tokenized stocks` },
        {
          k: "AGENT'S LAST BUY",
          v: last ? `${last.tokensBought.toFixed(4)} ${last.symbol}` : "—",
        },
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
          background: PAPER,
          padding: 64,
          color: INK,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            borderBottom: `3px solid ${INK}`,
            paddingBottom: 14,
          }}
        >
          <div style={{ display: "flex", fontSize: 44, letterSpacing: -1 }}>
            Convoy
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 18,
              letterSpacing: 3,
              color: MUTED,
            }}
          >
            DAILY EDITION · {shortDay(day)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              fontSize: 74,
              lineHeight: 1.05,
              letterSpacing: -2,
              maxWidth: 1020,
            }}
          >
            {headline}
          </div>
          <div style={{ display: "flex", fontSize: 28, color: MUTED }}>
            {sub}
          </div>
        </div>

        <div style={{ display: "flex", width: "100%", flexDirection: "column" }}>
          <div style={{ display: "flex", height: 2, background: INK }} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              paddingTop: 20,
            }}
          >
            <div style={{ display: "flex", gap: 48 }}>
              {facts.map((f) => (
                <div
                  key={f.k}
                  style={{ display: "flex", flexDirection: "column", gap: 4 }}
                >
                  <div
                    style={{
                      display: "flex",
                      fontSize: 14,
                      letterSpacing: 2,
                      color: MUTED,
                    }}
                  >
                    {f.k}
                  </div>
                  <div style={{ display: "flex", fontSize: 26 }}>{f.v}</div>
                </div>
              ))}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 16,
                letterSpacing: 2,
                color: SIGNAL,
              }}
            >
              AGENT ON BASE MAINNET
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
