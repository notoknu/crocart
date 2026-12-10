import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  CheckCircle2,
  Headset,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import type { OrderRecord } from '../lib/types';
import { apiFetch, setAuthToken, type AuthUserProfile } from '../lib/api';
import { getChainById } from '../shared/chains';

interface RoleWorkspacesViewProps {
  currentUser: AuthUserProfile | null;
  onAuthenticated: (user: AuthUserProfile) => void;
  onRequireAuth: () => void;
  orders: OrderRecord[];
  onRefreshAll: () => void;
}

type WorkspacePanel = 'seller' | 'warehouse' | 'delivery' | 'support' | 'admin';

export function RoleWorkspacesView({
  currentUser,
  onAuthenticated,
  onRequireAuth,
  orders,
  onRefreshAll,
}: RoleWorkspacesViewProps) {
  const defaultPanel: WorkspacePanel =
    currentUser && ['seller', 'warehouse', 'delivery', 'support', 'admin'].includes(currentUser.role)
      ? (currentUser.role as WorkspacePanel)
      : 'seller';

  const [panel, setPanel] = useState<WorkspacePanel>(defaultPanel);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Seller state
  const [sellerData, setSellerData] = useState<{
    seller: { store_name: string; commission_bps: number; payout_chain_id: number; payout_address: string };
    products: Array<{
      id: string;
      title: string;
      brand: string;
      category: string;
      variants: Array<{ id: string; sku: string; label: string; price_usd: number; stock_qty: number; warehouse_zone: string }>;
    }>;
    payouts: Array<{ id: string; order_number: string; chain_id: number; asset: string; amount_usd: number; receipt_hash: string; status: string }>;
  } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCategory, setNewCategory] = useState('Hardware');
  const [newSku, setNewSku] = useState('');
  const [newPrice, setNewPrice] = useState('249');
  const [newStock, setNewStock] = useState('20');

  // Support state
  const [supportTickets, setSupportTickets] = useState<Array<{ id: string; user_name?: string; subject: string; message: string; status: string; reply: string | null }>>([]);
  const [supportDisputes, setSupportDisputes] = useState<Array<{ id: string; order_number: string; type: string; reason: string; status: string; refund_amount_usd: number }>>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Admin BI state
  const [adminData, setAdminData] = useState<{
    kpis: { gmvTotalUsd: number; commissionTotalUsd: number; totalOrders: number; activeDisputes: number; flaggedFraudOrders: number };
    chainBreakdown: Array<{ chainId: number; name: string; orderCount: number; volumeUsd: number }>;
    reconciliation: { totalOrdersChecked: number; matchedCount: number; discrepancyCount: number; discrepancies: Array<{ orderNumber: string; issue: string }> };
    users: Array<{ id: string; name: string; email: string; role: string; loyalty_points: number }>;
    auditLogs: Array<{ id: string; actor_role: string; action: string; target_type: string; target_id: string; created_at: string }>;
    config: { defaultCommissionBps?: number; freeShippingThresholdUsd?: number; emergencyPauseActive?: boolean };
  } | null>(null);

  useEffect(() => {
    if (currentUser && ['seller', 'warehouse', 'delivery', 'support', 'admin'].includes(currentUser.role)) {
      setPanel(currentUser.role as WorkspacePanel);
    }
  }, [currentUser]);

  async function loadPanelData() {
    if (!currentUser) return;
    setErrorMsg(null);
    if (panel === 'seller' && ['seller', 'admin'].includes(currentUser.role)) {
      try {
        const res = await apiFetch<typeof sellerData>('/api/seller/dashboard');
        setSellerData(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load seller dashboard');
      }
    }
    if (panel === 'support' && ['support', 'admin'].includes(currentUser.role)) {
      try {
        const res = await apiFetch<{ tickets: typeof supportTickets; disputes: typeof supportDisputes }>('/api/support/tickets');
        setSupportTickets(res.tickets);
        setSupportDisputes(res.disputes);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load support desk');
      }
    }
    if (panel === 'admin' && currentUser.role === 'admin') {
      try {
        const res = await apiFetch<typeof adminData>('/api/admin/overview');
        setAdminData(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin console');
      }
    }
  }

  useEffect(() => {
    loadPanelData();
  }, [panel, currentUser, orders]);

  async function switchDemoRole(roleEmail: string, targetPanel: WorkspacePanel) {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ token: string; user: AuthUserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: roleEmail, password: 'KartChainDemo2026!' }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      setPanel(targetPanel);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Role switch failed');
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      await apiFetch('/api/seller/products', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          brand: newBrand,
          category: newCategory,
          sku: newSku,
          priceUsd: Number(newPrice),
          stockQty: Number(newStock),
        }),
      });
      setNewTitle('');
      setNewBrand('');
      setNewSku('');
      setFeedback('Product SKU created with on-chain provenance hash.');
      onRefreshAll();
      loadPanelData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create product');
    }
  }

  async function handleStockBump(variantId: string, currentStock: number) {
    try {
      await apiFetch(`/api/seller/variants/${variantId}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty: currentStock + 5 }),
      });
      setFeedback('Inventory synchronized (+5 units).');
      onRefreshAll();
      loadPanelData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Inventory sync failed');
    }
  }

  async function advanceOrder(orderId: string, nextStatus: string, note: string) {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/orders/${orderId}/transition`, {
        method: 'POST',
        body: JSON.stringify({ nextStatus, note }),
      });
      setFeedback(`Order moved to ${nextStatus.replaceAll('_', ' ')}.`);
      onRefreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transition failed');
    }
  }

  async function replyTicket(ticketId: string) {
    const reply = replyDrafts[ticketId];
    if (!reply?.trim()) return;
    try {
      await apiFetch(`/api/support/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ reply, status: 'RESOLVED' }),
      });
      setFeedback('Ticket resolved and customer notified.');
      loadPanelData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ticket update failed');
    }
  }

  async function resolveDispute(disputeId: string, action: 'REFUND_BUYER' | 'RELEASE_SELLER') {
    try {
      await apiFetch(`/api/support/disputes/${disputeId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action, note: `Arbitrated via Support/Admin desk (${action})` }),
      });
      setFeedback(`Dispute resolved (${action}).`);
      onRefreshAll();
      loadPanelData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Arbitration failed');
    }
  }

  async function toggleEmergencyPause() {
    if (!adminData) return;
    const next = !adminData.config.emergencyPauseActive;
    try {
      await apiFetch('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({ emergencyPauseActive: next }),
      });
      setFeedback(next ? 'Emergency pause flag enabled.' : 'Marketplace resumed normal operations.');
      loadPanelData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Config update failed');
    }
  }

  const tabs: Array<{ id: WorkspacePanel; label: string; email: string; icon: typeof Store; allowedRoles: string[] }> = [
    { id: 'seller', label: 'Seller Studio', email: 'seller@kartchain.io', icon: Store, allowedRoles: ['seller', 'admin'] },
    { id: 'warehouse', label: 'Warehouse Hub', email: 'warehouse@kartchain.io', icon: Box, allowedRoles: ['warehouse', 'admin'] },
    { id: 'delivery', label: 'Delivery Fleet', email: 'delivery@kartchain.io', icon: Truck, allowedRoles: ['delivery', 'admin'] },
    { id: 'support', label: 'Support Desk', email: 'support@kartchain.io', icon: Headset, allowedRoles: ['support', 'admin'] },
    { id: 'admin', label: 'Admin & BI', email: 'admin@kartchain.io', icon: BarChart3, allowedRoles: ['admin'] },
  ];

  const activeTabMeta = tabs.find((t) => t.id === panel)!;
  const hasPermission = currentUser ? activeTabMeta.allowedRoles.includes(currentUser.role) : false;

  return (
    <div className="space-y-6">
      {/* Workspace Role Switcher Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="max-w-lg">
          <h1 className="text-2xl font-bold text-slate-900">Operational Ecosystem Workspaces</h1>
          <p className="mt-1 text-xs text-slate-500">
            RBAC-enforced portals for Sellers, Warehouse Fulfillment, Delivery Fleet, Support Arbitration, and Enterprise BI.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanel(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  panel === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700" role="alert">
          {errorMsg}
        </div>
      )}

      {!hasPermission ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <ShieldCheck className="mx-auto h-10 w-10 text-blue-700" />
          <h2 className="text-lg font-bold text-slate-900">
            {activeTabMeta.label} Requires {activeTabMeta.allowedRoles.join(' / ')} Role
          </h2>
          <p className="mx-auto max-w-md text-xs text-slate-500">
            Current session: {currentUser ? `${currentUser.name} (${currentUser.role})` : 'Guest'}. Switch to the verified sandbox staff account or sign in with credentials.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => switchDemoRole(activeTabMeta.email, panel)}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Authenticate as {activeTabMeta.label}
            </button>
            <button
              type="button"
              onClick={onRequireAuth}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Login Modal
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* SELLER STUDIO */}
          {panel === 'seller' && sellerData && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handleCreateProduct} className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Plus className="h-4 w-4 text-blue-700" />
                  Add Multi-Chain SKU Listing
                </h2>
                <p className="text-xs text-slate-500">
                  Store: {sellerData.seller.store_name} · Commission: {(sellerData.seller.commission_bps / 100).toFixed(1)}%
                </p>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Product Title"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    placeholder="Brand"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="Hardware">Hardware</option>
                    <option value="Electronics">Electronics</option>
                    <option value="Audio">Audio</option>
                    <option value="Wearables">Wearables</option>
                    <option value="Home">Home</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    placeholder="SKU-001"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="Price USD"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    required
                    min={0}
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    placeholder="Stock"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button type="submit" className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                  Publish SKU & Anchor Provenance
                </button>
              </form>

              <div className="space-y-6 lg:col-span-8">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-bold text-slate-900">Catalog Inventory Synchronization</h2>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2">Product / SKU</th>
                          <th className="py-2">Zone</th>
                          <th className="py-2 text-right">Price</th>
                          <th className="py-2 text-right">Stock</th>
                          <th className="py-2 text-right">Sync</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sellerData.products.flatMap((p) =>
                          p.variants.map((v) => (
                            <tr key={v.id} className="hover:bg-slate-50">
                              <td className="py-2.5">
                                <div className="font-semibold text-slate-900">{p.title}</div>
                                <div className="font-mono text-[11px] text-slate-500">{v.sku} · {v.label}</div>
                              </td>
                              <td className="py-2.5 font-mono text-slate-600">{v.warehouse_zone}</td>
                              <td className="py-2.5 text-right font-semibold tabular-nums">${v.price_usd}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{v.stock_qty}</td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleStockBump(v.id, v.stock_qty)}
                                  className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100"
                                >
                                  +5 Units
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-bold text-slate-900">Settlement Payout Ledger</h2>
                  {sellerData.payouts.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">Payouts appear automatically when buyers confirm order delivery.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100 text-xs">
                      {sellerData.payouts.map((pay) => (
                        <div key={pay.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <span className="font-mono font-semibold text-slate-900">{pay.order_number}</span>
                            <span className="ml-2 text-slate-500">{getChainById(pay.chain_id)?.shortName} · {pay.asset}</span>
                          </div>
                          <div className="text-right tabular-nums">
                            <span className="font-bold text-emerald-700">${pay.amount_usd.toFixed(2)}</span>
                            <span className="ml-2 text-[11px] text-slate-500">{pay.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WAREHOUSE FULFILLMENT */}
          {panel === 'warehouse' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Package className="h-4 w-4 text-blue-700" />
                  Warehouse Pick, Pack & Dispatch Queue
                </h2>
                <span className="text-xs text-slate-500">{orders.length} total orders indexed</span>
              </div>
              <div className="divide-y divide-slate-100">
                {orders.map((ord) => (
                  <div key={ord.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">{ord.orderNumber}</span>
                        <span>·</span>
                        <span className="text-slate-600">{ord.items.map((i) => `${i.sku} (×${i.qty})`).join(', ')}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Status: <strong className="text-slate-800">{ord.status}</strong> · Tracking: <span className="font-mono">{ord.trackingCode}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ord.status === 'ESCROW_LOCKED' && (
                        <button
                          type="button"
                          onClick={() => advanceOrder(ord.id, 'WAREHOUSE_PICKING', 'Warehouse picked SKU from storage bin.')}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Start Picking
                        </button>
                      )}
                      {ord.status === 'WAREHOUSE_PICKING' && (
                        <button
                          type="button"
                          onClick={() => advanceOrder(ord.id, 'PACKED', 'Sealed parcel with tamper-evident provenance tag.')}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Mark Packed
                        </button>
                      )}
                      {ord.status === 'PACKED' && (
                        <button
                          type="button"
                          onClick={() => advanceOrder(ord.id, 'DISPATCHED', 'Manifested and handed over to regional carrier.')}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Dispatch Shipment
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* DELIVERY PARTNER */}
          {panel === 'delivery' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Truck className="h-4 w-4 text-blue-700" />
                Final-Mile Delivery & Proof-of-Delivery Signing
              </h2>
              <div className="divide-y divide-slate-100">
                {orders.map((ord) => (
                  <div key={ord.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        <span className="font-mono">{ord.orderNumber}</span> · {ord.shippingAddress.fullName} ({ord.shippingAddress.city} {ord.shippingAddress.postalCode})
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Tracking: <span className="font-mono">{ord.trackingCode}</span> · Stage: <strong>{ord.status}</strong>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {ord.status === 'DISPATCHED' && (
                        <button
                          type="button"
                          onClick={() => advanceOrder(ord.id, 'OUT_FOR_DELIVERY', 'Rider departed regional hub for doorstep delivery.')}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Mark Out for Delivery
                        </button>
                      )}
                      {ord.status === 'OUT_FOR_DELIVERY' && (
                        <button
                          type="button"
                          onClick={() => advanceOrder(ord.id, 'DELIVERED', 'Delivered at destination with cryptographic POD hash.')}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          Sign Proof of Delivery
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUPPORT DESK */}
          {panel === 'support' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Customer Support Ticket Queue</h2>
                {supportTickets.map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                    <div className="flex justify-between font-semibold">
                      <span>{t.subject} ({t.user_name || 'Buyer'})</span>
                      <span className="font-mono text-blue-700">{t.status}</span>
                    </div>
                    <p className="text-slate-600">{t.message}</p>
                    {t.reply && <p className="text-emerald-700">Reply: {t.reply}</p>}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[t.id] || ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="Write resolution reply..."
                        className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => replyTicket(t.id)}
                        className="rounded bg-slate-900 px-3 py-1.5 font-semibold text-white"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900">Returns & Escrow Dispute Arbitration</h2>
                {supportDisputes.length === 0 ? (
                  <p className="text-xs text-slate-500">No active returns or escrow disputes.</p>
                ) : (
                  supportDisputes.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                      <div className="flex justify-between font-semibold">
                        <span>{d.order_number} · {d.type}</span>
                        <span className="font-mono">{d.status}</span>
                      </div>
                      <p className="text-slate-600">{d.reason}</p>
                      {d.status === 'OPEN' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => resolveDispute(d.id, 'REFUND_BUYER')}
                            className="rounded bg-red-700 px-3 py-1.5 font-semibold text-white"
                          >
                            Refund Buyer (${d.refund_amount_usd.toFixed(2)})
                          </button>
                          <button
                            type="button"
                            onClick={() => resolveDispute(d.id, 'RELEASE_SELLER')}
                            className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                          >
                            Release to Seller
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ADMIN & BUSINESS INTELLIGENCE */}
          {panel === 'admin' && adminData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[
                  { label: 'Total Platform GMV', value: `$${adminData.kpis.gmvTotalUsd.toLocaleString()}` },
                  { label: 'Commission Earned', value: `$${adminData.kpis.commissionTotalUsd.toLocaleString()}` },
                  { label: 'Indexed Orders', value: String(adminData.kpis.totalOrders) },
                  { label: 'Open Disputes / Returns', value: String(adminData.kpis.activeDisputes) },
                  { label: 'Fraud Risk Flags', value: String(adminData.kpis.flaggedFraudOrders) },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <span className="text-xs text-slate-500">{kpi.label}</span>
                    <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 space-y-4">
                  <h2 className="text-base font-bold text-slate-900">Three-Chain Volume Breakdown</h2>
                  <div className="space-y-3">
                    {adminData.chainBreakdown.map((ch) => (
                      <div key={ch.chainId} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{ch.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">Chain ID {ch.chainId} · {ch.orderCount} orders</div>
                        </div>
                        <span className="text-sm font-bold text-slate-900 tabular-nums">${ch.volumeUsd.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">Platform Circuit Breaker</span>
                      <button
                        type="button"
                        onClick={toggleEmergencyPause}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                          adminData.config.emergencyPauseActive ? 'bg-emerald-700' : 'bg-red-700'
                        }`}
                      >
                        {adminData.config.emergencyPauseActive ? 'Resume Marketplace' : 'Trigger Emergency Pause'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Activity className="h-4 w-4 text-blue-700" />
                      Order-to-Ledger Reconciliation Engine
                    </h2>
                    <button
                      type="button"
                      onClick={loadPanelData}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Re-run
                    </button>
                  </div>
                  <div className="flex items-center gap-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <div>
                      <strong>
                        {adminData.reconciliation.matchedCount} / {adminData.reconciliation.totalOrdersChecked} orders reconciled cleanly
                      </strong>
                      <p className="mt-0.5 text-emerald-800">
                        Discrepancies: {adminData.reconciliation.discrepancyCount} · All escrow locks and payouts verified against ledger_entries.
                      </p>
                    </div>
                  </div>

                  <h3 className="pt-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Immutable Audit Log</h3>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {adminData.auditLogs.map((log) => (
                      <div key={log.id} className="flex items-center justify-between py-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                          <span className="ml-2 text-slate-500">[{log.actor_role}] → {log.target_type}:{log.target_id}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {new Date(log.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
