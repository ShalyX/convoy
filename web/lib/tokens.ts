export const BASE_CHAIN_ID = 8453;

export const USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const USDC_DECIMALS = 6;

/** Aerodrome Slipstream swap router on Base. */
export const SLIPSTREAM_ROUTER = "0xBE6D8f0d05cC4be24d5167a3eF062215bE6D18a5" as const;

/**
 * Our own minimal swap adapter (contracts/src/StockSwapper.sol).
 *
 * The B20 tokenized-stock pools are NOT reachable through any public router:
 * they belong to factory 0x9CB220581b91b0C83223012FE69688b92aD07a76 and the
 * retail flow onchain is EIP-7702 smart EOAs calling pools directly. This
 * adapter swaps exact-input USDC into one token through one pool, by pool
 * address, and holds no funds between calls.
 *
 * Deployed 2026-12-01 at block 64798482: 0x32460024EA134C5304a3B5556f91b32C8A73f995
 */
export const SWAPPER = "0x32460024EA134C5304a3B5556f91b32C8A73f995" as const;

export type Stock = {
  symbol: string;
  name: string;
  address: `0x${string}`;
  pool: `0x${string}`;
  tickSpacing: number;
  decimals: number;
  sector: string;
  thesis: string;
};

/**
 * Verified on 2026-12-01 against Base mainnet:
 * - token symbol/decimals read from the B20 contract
 * - pool + tickSpacing read from the Aerodrome Slipstream pool
 * - liquidity checked via DexScreener (USD pool liquidity)
 */
export const STOCKS: Stock[] = [
  {
    symbol: "NVDAc",
    name: "NVIDIA",
    address: "0xb20000000000000000000078ee7ce2fE4908108C",
    pool: "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC",
    tickSpacing: 10,
    decimals: 8,
    sector: "AI compute",
    thesis: "The default AI infrastructure trade.",
  },
  {
    symbol: "AMZNc",
    name: "Amazon",
    address: "0xb200000000000000000000d9192b6B456483C2E8",
    pool: "0x532e0F46d1e528507FC9454d5847C231f23bDDf6",
    tickSpacing: 10,
    decimals: 8,
    sector: "Cloud & retail",
    thesis: "AWS cash machine plus consumer volume.",
  },
  {
    symbol: "GOOGLc",
    name: "Alphabet",
    address: "0xb2000000000000000000002D0BA3164cc74f58B7",
    pool: "0x16c70F04C3080a127486Cdf5a4C33c066bBF47C3",
    tickSpacing: 10,
    decimals: 8,
    sector: "AI & search",
    thesis: "Search moat with Gemini upside.",
  },
  {
    symbol: "MSFTc",
    name: "Microsoft",
    address: "0xB200000000000000000000Ab99cFa739E253872B",
    pool: "0x2740C0faAb738F6e346e545fDE02aEF9B1A01ee7",
    tickSpacing: 10,
    decimals: 8,
    sector: "Enterprise software",
    thesis: "Azure and Copilot distribution.",
  },
  {
    symbol: "METAc",
    name: "Meta",
    address: "0xb2000000000000000000008bC8786B856E61707C",
    pool: "0xd072410fa13D242e1d53721Bcf7AF02e3455DC96",
    tickSpacing: 10,
    decimals: 8,
    sector: "Social & ads",
    thesis: "Ad machine plus open-weight models.",
  },
  {
    symbol: "AAPLc",
    name: "Apple",
    address: "0xb200000000000000000000C2e324d24d7eEcd1fb",
    pool: "0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6",
    tickSpacing: 10,
    decimals: 8,
    sector: "Consumer hardware",
    thesis: "Services growth, slow-motion AI story.",
  },
  {
    symbol: "TSLAc",
    name: "Tesla",
    address: "0xb2000000000000000000001e800a7f5189430cD0",
    pool: "0x7A33000372f3F028f074182CCb9d16cBEEfBF920",
    tickSpacing: 10,
    decimals: 8,
    sector: "EV & robotics",
    thesis: "The highest-beta name on the board.",
  },
  {
    symbol: "SNDKc",
    name: "SanDisk",
    address: "0xb200000000000000000000397293Cb8cda9a10c5",
    pool: "0x2836e062a3fe75943a7F4A552E2365b98E414E75",
    tickSpacing: 10,
    decimals: 8,
    sector: "Memory & storage",
    thesis: "Memory-cycle leverage.",
  },
  {
    symbol: "MSTRc",
    name: "Strategy",
    address: "0xb2000000000000000000004884b426556b92883d",
    pool: "0x66DCd42E6314B287110922AE36cB2a8bdEECc153",
    tickSpacing: 10,
    decimals: 8,
    sector: "Bitcoin proxy",
    thesis: "Levered BTC exposure in equity form.",
  },
  {
    symbol: "SPCXc",
    name: "SpaceX",
    address: "0xb2000000000000000000007b9fcbd005511aCBd5",
    pool: "0x880dB7Dda4407D99508574E680d067D1164B3cFE",
    tickSpacing: 10,
    decimals: 8,
    sector: "Space",
    thesis: "The only way to hold SpaceX onchain.",
  },
  {
    symbol: "AAOIc",
    name: "Applied Optoelectronics",
    address: "0xb200000000000000000000cf36D05963A3E2205c",
    pool: "0xfb35D41801893197b5A4d477D0Bf6737D2AD6106",
    tickSpacing: 10,
    decimals: 8,
    sector: "Optics",
    thesis: "Small-cap datacenter optics bet.",
  },
];

export const STOCK_BY_SYMBOL = new Map(STOCKS.map((s) => [s.symbol, s]));
export const STOCK_BY_ADDRESS = new Map(
  STOCKS.map((s) => [s.address.toLowerCase(), s]),
);

