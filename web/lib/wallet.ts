"use client";

import { createWalletClient, custom } from "viem";
import { base } from "viem/chains";

type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, handler: (...args: unknown[]) => void): void;
  removeListener?(event: string, handler: (...args: unknown[]) => void): void;
};

export const BASE_HEX_CHAIN_ID = "0x2105";

/**
 * The provider the current session is actually using: an injected extension, or a
 * WalletConnect session opened from inside the app. Everything downstream
 * (signing, chain switching) goes through this, so both paths share one code path.
 */
let sessionProvider: Eip1193Provider | null = null;

export function getProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  // A WalletConnect session wins: if the user paired through the modal, that is
  // the wallet they meant to use, even when an extension is also installed.
  if (sessionProvider) return sessionProvider;
  const w = window as unknown as { ethereum?: Eip1193Provider };
  return w.ethereum ?? null;
}

export function hasWallet(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { ethereum?: Eip1193Provider };
  return Boolean(w.ethereum) || walletConnectConfigured();
}

export function walletConnectConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_WC_PROJECT_ID);
}

/**
 * Phones have no injected provider unless the page is opened inside a wallet's
 * own browser. Detecting that lets the buy panel offer a way in instead of a
 * dead "No wallet detected" button.
 */
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile|Opera Mini/i.test(navigator.userAgent);
}

/** Deep links that re-open this exact page inside a mobile wallet's browser. */
export function walletDeepLinks(): { name: string; url: string }[] {
  if (typeof window === "undefined") return [];
  const { host, pathname, search, href } = window.location;
  const bare = `${host}${pathname}${search}`;
  return [
    { name: "MetaMask", url: `https://metamask.app.link/dapp/${bare}` },
    {
      name: "Coinbase Wallet",
      url: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(href)}`,
    },
  ];
}

async function switchToBase(provider: Eip1193Provider) {
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: BASE_HEX_CHAIN_ID }],
    });
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: BASE_HEX_CHAIN_ID,
            chainName: "Base",
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: ["https://mainnet.base.org"],
            blockExplorerUrls: ["https://basescan.org"],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

export async function connectWallet(): Promise<`0x${string}`> {
  const provider = getProvider();
  if (!provider) {
    throw new Error("No wallet found. Install Rabby or MetaMask.");
  }

  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error("Wallet returned no account.");

  await switchToBase(provider);
  return address as `0x${string}`;
}

/**
 * WalletConnect: one modal that reaches every mobile wallet plus desktop QR
 * pairing, so the app is not limited to visitors with an extension installed.
 * The SDK is imported lazily; it is the heaviest dependency in the bundle and
 * only matters at the moment someone connects.
 */
export async function connectViaWalletConnect(): Promise<`0x${string}`> {
  const projectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID;
  if (!projectId) {
    throw new Error("WalletConnect is not configured for this deployment.");
  }

  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const provider = await EthereumProvider.init({
    projectId,
    chains: [base.id],
    optionalChains: [base.id],
    showQrModal: true,
    rpcMap: { [base.id]: "https://mainnet.base.org" },
    metadata: {
      name: "Convoy",
      description:
        "An agent on Base that buys whichever tokenized stock the crowd bought most today.",
      url: window.location.origin,
      icons: [`${window.location.origin}/icon.svg`],
    },
  });

  await provider.connect();
  sessionProvider = provider as unknown as Eip1193Provider;

  const accounts = (await provider.request({
    method: "eth_accounts",
  })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error("WalletConnect returned no account.");

  await switchToBase(sessionProvider);
  return address as `0x${string}`;
}

/** Connects whichever way the browser allows: extension first, then WalletConnect. */
export async function connectAny(): Promise<`0x${string}`> {
  if (getProvider()) return connectWallet();
  if (walletConnectConfigured()) return connectViaWalletConnect();
  throw new Error(
    "No wallet available. On a phone, open this page inside your wallet's browser.",
  );
}

export function walletFor(address: `0x${string}`) {
  const provider = getProvider();
  if (!provider) throw new Error("No wallet found.");
  return createWalletClient({
    account: address,
    chain: base,
    transport: custom(provider),
  });
}

export function friendlyError(err: unknown): string {
  const e = err as { shortMessage?: string; message?: string; code?: number };
  if (e?.code === 4001) return "Rejected in wallet.";
  const raw = e?.shortMessage || e?.message || "Something went wrong.";
  if (/insufficient funds/i.test(raw)) return "Not enough ETH on Base for gas.";
  if (/user rejected/i.test(raw)) return "Rejected in wallet.";
  return String(raw).slice(0, 180);
}
