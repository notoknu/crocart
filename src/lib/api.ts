import type { UserRole } from '../shared/commerce';
import { getChainById } from '../shared/chains';

export interface AuthUserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  walletAddress: string | null;
  loyaltyPoints: number;
  loyaltyTier: string;
  kycStatus: string;
}

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export async function apiFetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export function getBrowserEthereum(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  return eth ?? null;
}

export async function switchOrAddEvmChain(chainId: number): Promise<void> {
  const eth = getBrowserEthereum();
  if (!eth) throw new Error('No browser EVM wallet detected (MetaMask, Rabby, or Crypto.com Onchain).');
  const cfg = getChainById(chainId);
  if (!cfg) throw new Error(`Unsupported chain ${chainId}`);
  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: cfg.hexId }],
    });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: cfg.hexId,
            chainName: cfg.name,
            nativeCurrency: cfg.nativeCurrency,
            rpcUrls: cfg.rpcUrls,
            blockExplorerUrls: [cfg.explorerUrl],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

export async function connectAndVerifyBrowserWallet(chainId: number): Promise<{
  token?: string;
  user?: AuthUserProfile;
  walletAddress: string;
}> {
  const eth = getBrowserEthereum();
  if (!eth) {
    throw new Error('No injected EVM wallet extension found in this browser. Sign in with email or connect MetaMask/Rabby.');
  }
  const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error('Wallet connection rejected.');

  const { nonce, message } = await apiFetch<{ nonce: string; message: string }>('/api/auth/wallet/nonce', {
    method: 'POST',
    body: JSON.stringify({ address, chainId }),
  });

  const signature = (await eth.request({
    method: 'personal_sign',
    params: [message, address],
  })) as string;

  const verified = await apiFetch<{ verified: boolean; token?: string; user?: AuthUserProfile; walletAddress?: string }>(
    '/api/auth/wallet/verify',
    {
      method: 'POST',
      body: JSON.stringify({ address, message, signature, nonce }),
    }
  );

  if (verified.token) {
    setAuthToken(verified.token);
  }
  return {
    token: verified.token,
    user: verified.user,
    walletAddress: verified.walletAddress || address,
  };
}
