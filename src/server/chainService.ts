import { VERIFIED_CHAINS, CANONICAL_L1_CONTRACTS, getChainById } from '../shared/chains';
import { db } from './db';

export interface RpcCheckResult {
  chainId: number;
  name: string;
  rpcUrl: string;
  expectedChainId: number;
  actualChainId: number | null;
  blockNumber: number | null;
  gasPriceGwei: string | null;
  latencyMs: number;
  status: 'verified' | 'error';
  errorMessage: string | null;
  checkedAt: string;
}

export interface ContractCheckResult {
  id: string;
  chainId: number;
  address: string;
  label: string;
  category: string;
  status: 'verified' | 'pending_deployment' | 'error';
  codeBytes: number;
  explorerUrl: string;
  checkedAt: string;
}

async function jsonRpcCall(rpcUrl: string, method: string, params: unknown[] = []): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (data.error) {
    throw new Error(data.error.message || 'RPC Error');
  }
  return data.result;
}

export async function runLiveChainAudit(): Promise<{
  rpcs: RpcCheckResult[];
  contracts: ContractCheckResult[];
}> {
  const now = new Date().toISOString();

  const rpcs = await Promise.all(
    VERIFIED_CHAINS.map(async (chain): Promise<RpcCheckResult> => {
      const rpcUrl = chain.rpcUrls[0];
      const start = Date.now();
      try {
        const [chainIdHex, blockHex, gasHex] = await Promise.all([
          jsonRpcCall(rpcUrl, 'eth_chainId'),
          jsonRpcCall(rpcUrl, 'eth_blockNumber'),
          jsonRpcCall(rpcUrl, 'eth_gasPrice'),
        ]);
        const actualChainId = typeof chainIdHex === 'string' ? parseInt(chainIdHex, 16) : null;
        const blockNumber = typeof blockHex === 'string' ? parseInt(blockHex, 16) : null;
        const gasWei = typeof gasHex === 'string' ? BigInt(gasHex) : 0n;
        const gasPriceGwei = (Number(gasWei) / 1e9).toFixed(4);
        const matches = actualChainId === chain.id;
        const result: RpcCheckResult = {
          chainId: chain.id,
          name: chain.name,
          rpcUrl,
          expectedChainId: chain.id,
          actualChainId,
          blockNumber,
          gasPriceGwei,
          latencyMs: Date.now() - start,
          status: matches ? 'verified' : 'error',
          errorMessage: matches ? null : `Chain ID mismatch: expected ${chain.id}, got ${actualChainId}`,
          checkedAt: now,
        };
        db.prepare(
          `INSERT INTO rpc_validations (chain_id, name, rpc_url, expected_chain_id, actual_chain_id, block_number, gas_price_gwei, latency_ms, status, error_message, checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(chain_id) DO UPDATE SET
             actual_chain_id=excluded.actual_chain_id,
             block_number=excluded.block_number,
             gas_price_gwei=excluded.gas_price_gwei,
             latency_ms=excluded.latency_ms,
             status=excluded.status,
             error_message=excluded.error_message,
             checked_at=excluded.checked_at`
        ).run(
          result.chainId,
          result.name,
          result.rpcUrl,
          result.expectedChainId,
          result.actualChainId,
          result.blockNumber,
          result.gasPriceGwei,
          result.latencyMs,
          result.status,
          result.errorMessage,
          result.checkedAt
        );
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'RPC unreachable';
        const result: RpcCheckResult = {
          chainId: chain.id,
          name: chain.name,
          rpcUrl,
          expectedChainId: chain.id,
          actualChainId: null,
          blockNumber: null,
          gasPriceGwei: null,
          latencyMs: Date.now() - start,
          status: 'error',
          errorMessage: msg,
          checkedAt: now,
        };
        db.prepare(
          `INSERT INTO rpc_validations (chain_id, name, rpc_url, expected_chain_id, actual_chain_id, block_number, gas_price_gwei, latency_ms, status, error_message, checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(chain_id) DO UPDATE SET
             status=excluded.status, error_message=excluded.error_message, latency_ms=excluded.latency_ms, checked_at=excluded.checked_at`
        ).run(
          result.chainId,
          result.name,
          result.rpcUrl,
          result.expectedChainId,
          null,
          null,
          null,
          result.latencyMs,
          result.status,
          result.errorMessage,
          result.checkedAt
        );
        return result;
      }
    })
  );

  // Verify every token & bridge contract using eth_getCode
  const contractTargets: Array<{ id: string; chainId: number; rpcUrl: string; address: string; label: string; category: string; explorerUrl: string }> = [];

  for (const chain of VERIFIED_CHAINS) {
    for (const token of chain.tokens) {
      if (!token.isNative && token.contractAddress) {
        contractTargets.push({
          id: `tok_${chain.id}_${token.symbol}`,
          chainId: chain.id,
          rpcUrl: chain.rpcUrls[0],
          address: token.contractAddress,
          label: `${token.symbol} (${token.name})`,
          category: 'Verified Token',
          explorerUrl: token.explorerUrl || chain.explorerUrl,
        });
      }
    }
  }

  for (const bridge of CANONICAL_L1_CONTRACTS) {
    const chain = getChainById(bridge.chainId);
    if (chain) {
      contractTargets.push({
        id: `brg_${bridge.chainId}_${bridge.address.slice(0, 8)}`,
        chainId: bridge.chainId,
        rpcUrl: chain.rpcUrls[0],
        address: bridge.address,
        label: bridge.label,
        category: 'Canonical Bridge',
        explorerUrl: bridge.explorerUrl,
      });
    }
  }

  const contracts = await Promise.all(
    contractTargets.map(async (target): Promise<ContractCheckResult> => {
      try {
        const code = await jsonRpcCall(target.rpcUrl, 'eth_getCode', [target.address, 'latest']);
        const hex = typeof code === 'string' ? code : '0x';
        const codeBytes = hex.length > 2 ? (hex.length - 2) / 2 : 0;
        const status = codeBytes > 0 ? 'verified' : 'error';
        db.prepare(
          `INSERT INTO contract_verifications (id, chain_id, address, label, category, status, code_bytes, explorer_url, checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET status=excluded.status, code_bytes=excluded.code_bytes, checked_at=excluded.checked_at`
        ).run(target.id, target.chainId, target.address, target.label, target.category, status, codeBytes, target.explorerUrl, now);
        return {
          id: target.id,
          chainId: target.chainId,
          address: target.address,
          label: target.label,
          category: target.category,
          status,
          codeBytes,
          explorerUrl: target.explorerUrl,
          checkedAt: now,
        };
      } catch {
        return {
          id: target.id,
          chainId: target.chainId,
          address: target.address,
          label: target.label,
          category: target.category,
          status: 'error',
          codeBytes: 0,
          explorerUrl: target.explorerUrl,
          checkedAt: now,
        };
      }
    })
  );

  return { rpcs, contracts };
}

export async function fetchWalletNativeBalance(chainId: number, address: string): Promise<{
  chainId: number;
  symbol: string;
  balanceFormatted: string;
  blockNumber: number | null;
}> {
  const chain = getChainById(chainId);
  if (!chain) throw new Error('Unsupported chain ID');
  const rpcUrl = chain.rpcUrls[0];
  const [balHex, blkHex] = await Promise.all([
    jsonRpcCall(rpcUrl, 'eth_getBalance', [address, 'latest']),
    jsonRpcCall(rpcUrl, 'eth_blockNumber'),
  ]);
  const wei = typeof balHex === 'string' ? BigInt(balHex) : 0n;
  const whole = wei / 10n ** 18n;
  const frac = ((wei % 10n ** 18n) * 10000n) / 10n ** 18n;
  const balanceFormatted = `${whole}.${frac.toString().padStart(4, '0')}`;
  return {
    chainId,
    symbol: chain.nativeCurrency.symbol,
    balanceFormatted,
    blockNumber: typeof blkHex === 'string' ? parseInt(blkHex, 16) : null,
  };
}

export function runReconciliationReport() {
  const orders = db
    .prepare('SELECT id, order_number, chain_id, total_usd, commission_usd, seller_payout_usd, status, escrow_status FROM orders')
    .all() as Array<{
    id: string;
    order_number: string;
    chain_id: number;
    total_usd: number;
    commission_usd: number;
    seller_payout_usd: number;
    status: string;
    escrow_status: string;
  }>;

  const ledger = db
    .prepare('SELECT order_id, entry_type, amount_usd, status FROM ledger_entries')
    .all() as Array<{
    order_id: string;
    entry_type: string;
    amount_usd: number;
    status: string;
  }>;

  let matchedCount = 0;
  const discrepancies: Array<{ orderNumber: string; issue: string }> = [];

  for (const ord of orders) {
    const entries = ledger.filter((l) => l.order_id === ord.id);
    const hasLock = entries.some((e) => e.entry_type === 'ESCROW_LOCK' && Math.abs(e.amount_usd - ord.total_usd) < 0.05);
    if (!hasLock) {
      discrepancies.push({ orderNumber: ord.order_number, issue: 'Missing or mismatched ESCROW_LOCK ledger entry' });
      continue;
    }
    if (ord.status === 'COMPLETED_SETTLED') {
      const hasPayout = entries.some((e) => e.entry_type === 'SELLER_PAYOUT');
      if (!hasPayout) {
        discrepancies.push({ orderNumber: ord.order_number, issue: 'Settled order missing SELLER_PAYOUT entry' });
        continue;
      }
    }
    matchedCount += 1;
  }

  return {
    totalOrdersChecked: orders.length,
    matchedCount,
    discrepancyCount: discrepancies.length,
    discrepancies,
    checkedAt: new Date().toISOString(),
  };
}
