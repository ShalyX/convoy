"use client";

import { createWalletClient, custom } from "viem";
import { base } from "viem/chains";

type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, handler: (...args: unknown[]) => void): void;
  removeListener?(event: string, handler: (...args: unknown[]) => void): void;
};

export const BASE_HEX_CHAIN_ID = "0x2105";

export function getProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { ethereum?: Eip1193Provider };
  return w.ethereum ?? null;
}

export function hasWallet(): boolean {
  return getProvider() !== null;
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

  return address as `0x${string}`;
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
  return raw.slice(0, 180);
}

