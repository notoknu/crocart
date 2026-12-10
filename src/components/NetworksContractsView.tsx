import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, CheckCircle2, Clock, ExternalLink, FileCode2, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { BridgeRouteSpec, ChainNetworkConfig, IntegrationStatus } from '../shared/chains';
import type { SmartContractSpec } from '../shared/contractSpecs';

interface RpcResult {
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

interface ContractCheck {
  id: string;
  chainId: number;
  address: string;
  label: string;
  category: string;
  status: IntegrationStatus | 'error';
  codeBytes: number;
  explorerUrl: string;
  checkedAt: string;
}

export function NetworksContractsView() {
  const [chains, setChains] = useState<ChainNetworkConfig[]>([]);
  const [rpcs, setRpcs] = useState<RpcResult[]>([]);
  const [contracts, setContracts] = useState<ContractCheck[]>([]);
  const [bridgeRoutes, setBridgeRoutes] = useState<BridgeRouteSpec[]>([]);
  const [marketplaceContracts, setMarketplaceContracts] = useState<SmartContractSpec[]>([]);
  const [auditing, setAuditing] = useState(false);

  // Bridge Estimator state
  const [fromChainId, setFromChainId] = useState(25);
  const [toChainId, setToChainId] = useState(988);
  const [fromAsset, setFromAsset] = useState('USDT');
  const [bridgeAmount, setBridgeAmount] = useState('250');
  const [bridgeQuote, setBridgeQuote] = useState<{
    supported: boolean;
    feeUsd: number;
    receiveAmount: number;
    reason: string;
    route?: BridgeRouteSpec | null;
  } | null>(null);

  // Wallet Balance Lookup
  const [lookupChainId, setLookupChainId] = useState(988);
  const [lookupAddress, setLookupAddress] = useState('0xedaba024be4d87974d5aB11C6Dd586963CcCB027');
  const [balanceResult, setBalanceResult] = useState<{ symbol: string; balanceFormatted: string; blockNumber: number | null } | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{
      chains: ChainNetworkConfig[];
      rpcs: RpcResult[];
      contracts: ContractCheck[];
      bridgeRoutes: BridgeRouteSpec[];
      marketplaceContracts: SmartContractSpec[];
    }>('/api/chains/status')
      .then((res) => {
        setChains(res.chains);
        setRpcs(res.rpcs);
        setContracts(res.contracts);
        setBridgeRoutes(res.bridgeRoutes);
        setMarketplaceContracts(res.marketplaceContracts);
      })
      .catch(() => {});
  }, []);

  async function runLiveAudit() {
    setAuditing(true);
    try {
      const res = await apiFetch<{
        rpcs: RpcResult[];
        contracts: ContractCheck[];
      }>('/api/chains/audit', { method: 'POST' });
      setRpcs(res.rpcs);
      setContracts(res.contracts);
    } finally {
      setAuditing(false);
    }
  }

  async function calculateBridge() {
    const res = await apiFetch<typeof bridgeQuote>('/api/chains/bridge-quote', {
      method: 'POST',
      body: JSON.stringify({ fromChainId, toChainId, fromAsset, amount: Number(bridgeAmount) }),
    });
    setBridgeQuote(res);
  }

  async function checkNativeBalance() {
    setBalanceError(null);
    setBalanceResult(null);
    try {
      const res = await apiFetch<{ symbol: string; balanceFormatted: string; blockNumber: number | null }>(
        `/api/chains/balance?chainId=${lookupChainId}&address=${encodeURIComponent(lookupAddress.trim())}`
      );
      setBalanceResult(res);
    } catch (err) {
      setBalanceError(err instanceof Error ? err.message : 'Lookup failed');
    }
  }

  return (
    <div className="space-y-8">
      {/* Header & Live Audit Trigger */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Three-Chain Network Validation & Smart Contracts</h1>
          <p className="mt-1 text-xs text-slate-500">
            Live JSON-RPC eth_chainId, block height, gas price, and eth_getCode bytecode checks across Cronos, Robinhood Chain, and Stable.
          </p>
        </div>
        <button
          type="button"
          disabled={auditing}
          onClick={runLiveAudit}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${auditing ? 'animate-spin' : ''}`} />
          {auditing ? 'Probing Live RPCs...' : 'Run Live RPC & Bytecode Audit'}
        </button>
      </div>

      {/* SECTION 1: VERIFIED LIVE RPCs */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            Verified Network Endpoints (Live eth_chainId & Block Probes)
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {rpcs.filter((r) => r.status === 'verified').length} / {rpcs.length} endpoints verified
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3">Network</th>
                <th className="py-2.5 pr-3">RPC Endpoint</th>
                <th className="py-2.5 pr-3 text-right">Chain ID</th>
                <th className="py-2.5 pr-3 text-right">Latest Block</th>
                <th className="py-2.5 pr-3 text-right">Gas (Gwei)</th>
                <th className="py-2.5 pr-3 text-right">Latency</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rpcs.map((r) => {
                const cfg = chains.find((c) => c.id === r.chainId);
                return (
                  <tr key={r.chainId} className="hover:bg-slate-50">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-[11px] text-slate-500">{cfg?.architecture}</div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-600">{r.rpcUrl}</td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {r.actualChainId ?? r.expectedChainId}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {r.blockNumber !== null ? r.blockNumber.toLocaleString() : '—'}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">{r.gasPriceGwei ?? '—'}</td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">{r.latencyMs}ms</td>
                    <td className="py-3 text-right">
                      <span className={`font-semibold ${r.status === 'verified' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {r.status === 'verified' ? 'Verified' : 'Error'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 2: VERIFIED ON-CHAIN CONTRACTS (eth_getCode) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShieldCheck className="h-4 w-4 text-emerald-700" />
          Verified Token & Canonical Bridge Contracts (eth_getCode Evidence)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Contract Label</th>
                <th className="py-2 pr-3">Chain ID</th>
                <th className="py-2 pr-3">Address</th>
                <th className="py-2 pr-3 text-right">Bytecode Size</th>
                <th className="py-2 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contracts.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900">{c.label}</div>
                    <div className="text-[11px] text-slate-500">{c.category}</div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">{c.chainId}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-700">{c.address}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-700">
                    {c.codeBytes.toLocaleString()} bytes
                  </td>
                  <td className="py-2.5 text-right">
                    <a
                      href={c.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                    >
                      Verify
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: BRIDGE ROUTER & LIVE WALLET BALANCE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ArrowLeftRight className="h-4 w-4 text-blue-700" />
            Cross-Chain Bridge Route Validator (Verified vs Unsupported)
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="br-from" className="block text-[11px] font-medium text-slate-600">From Chain</label>
              <select
                id="br-from"
                value={fromChainId}
                onChange={(e) => setFromChainId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value={25}>Cronos (25)</option>
                <option value={4663}>Robinhood (4663)</option>
                <option value={988}>Stable (988)</option>
              </select>
            </div>
            <div>
              <label htmlFor="br-to" className="block text-[11px] font-medium text-slate-600">To Chain</label>
              <select
                id="br-to"
                value={toChainId}
                onChange={(e) => setToChainId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value={988}>Stable (988)</option>
                <option value={25}>Cronos (25)</option>
                <option value={4663}>Robinhood (4663)</option>
              </select>
            </div>
            <div>
              <label htmlFor="br-asset" className="block text-[11px] font-medium text-slate-600">Source Asset</label>
              <select
                id="br-asset"
                value={fromAsset}
                onChange={(e) => setFromAsset(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="USDT">USDT</option>
                <option value="USDT0">USDT0</option>
                <option value="USDG">USDG</option>
                <option value="ETH">ETH</option>
                <option value="CRO">CRO</option>
              </select>
            </div>
            <div>
              <label htmlFor="br-amt" className="block text-[11px] font-medium text-slate-600">Amount</label>
              <input
                id="br-amt"
                type="number"
                value={bridgeAmount}
                onChange={(e) => setBridgeAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={calculateBridge}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Validate Bridge Route
          </button>

          {bridgeQuote && (
            <div
              className={`rounded-lg border p-4 text-xs ${
                bridgeQuote.supported ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="font-bold">
                {bridgeQuote.supported
                  ? `Verified Route: Receive ~${bridgeQuote.receiveAmount} ${bridgeQuote.route?.toAsset} (Fee $${bridgeQuote.feeUsd.toFixed(2)})`
                  : 'Unsupported / Unverified Direct Route'}
              </div>
              <p className="mt-1">{bridgeQuote.reason}</p>
            </div>
          )}

          <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
            {bridgeRoutes.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 text-slate-600">
                <span>
                  {r.fromAsset} ({r.fromChainId}) → {r.toAsset} ({r.toChainId}) via {r.protocol}
                </span>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    r.status === 'verified'
                      ? 'text-emerald-700'
                      : r.status === 'pending_deployment'
                      ? 'text-amber-700'
                      : 'text-red-700'
                  }`}
                >
                  {r.status === 'verified' ? 'Verified' : r.status === 'pending_deployment' ? 'Pending' : 'Unsupported'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Live On-Chain Native Balance Reader</h2>
          <p className="text-xs text-slate-500">Queries eth_getBalance directly from the selected chain RPC.</p>
          <div className="space-y-2.5">
            <select
              aria-label="Chain for balance lookup"
              value={lookupChainId}
              onChange={(e) => setLookupChainId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value={988}>Stable Mainnet (988 — USDT0)</option>
              <option value={25}>Cronos Mainnet (25 — CRO)</option>
              <option value={4663}>Robinhood Chain Mainnet (4663 — ETH)</option>
            </select>
            <input
              type="text"
              aria-label="Wallet or contract address"
              value={lookupAddress}
              onChange={(e) => setLookupAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={checkNativeBalance}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Query Live Balance
            </button>
          </div>
          {balanceError && <p className="text-xs text-red-600">{balanceError}</p>}
          {balanceResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs tabular-nums">
              <div className="text-slate-500">Live Native Balance @ Block {balanceResult.blockNumber?.toLocaleString()}</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                {balanceResult.balanceFormatted} {balanceResult.symbol}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 4: PENDING DEPLOYMENT — MARKETPLACE SMART CONTRACTS */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Clock className="h-4 w-4 text-amber-700" />
            Marketplace Protocol Smart Contracts (Pending Signer Deployment)
          </h2>
          <span className="text-xs text-slate-500">Source files in /contracts/*.sol · Never fabricated as mainnet-deployed</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {marketplaceContracts.map((sc) => (
            <div key={sc.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <FileCode2 className="h-4 w-4 text-blue-700" />
                    {sc.name}
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">{sc.fileName}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Pending Deployment
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{sc.purpose}</p>
              <div className="text-[11px] text-slate-600">
                <strong>Security Controls:</strong> {sc.securityControls.join(' · ')}
              </div>
              <div className="text-[11px] text-slate-600">
                <strong>Upgrade Policy:</strong> {sc.upgradePolicy}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
