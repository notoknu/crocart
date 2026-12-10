import { useEffect, useState } from 'react';
import { Award, Bell, CheckCircle2, FileText, Heart, LifeBuoy, PackageCheck, RotateCcw, ShieldAlert } from 'lucide-react';
import type { OrderRecord, ProductItem } from '../lib/types';
import { apiFetch, type AuthUserProfile } from '../lib/api';
import { getChainById } from '../shared/chains';

interface CustomerHubViewProps {
  currentUser: AuthUserProfile | null;
  onRequireAuth: () => void;
  orders: OrderRecord[];
  products: ProductItem[];
  wishlistIds: string[];
  onRefreshOrders: () => void;
  onSelectProduct: (p: ProductItem) => void;
  initialSubTab?: 'orders' | 'wishlist' | 'loyalty' | 'notifications' | 'support';
}

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  category: string;
  read_flag: number;
  created_at: string;
}

interface TicketRow {
  id: string;
  order_id: string | null;
  subject: string;
  message: string;
  status: string;
  assignee_name: string | null;
  reply: string | null;
  created_at: string;
}

const TIMELINE_STEPS = [
  { key: 'ESCROW_LOCKED', label: 'Escrow Locked' },
  { key: 'WAREHOUSE_PICKING', label: 'Picking' },
  { key: 'PACKED', label: 'Packed' },
  { key: 'DISPATCHED', label: 'Dispatched' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'COMPLETED_SETTLED', label: 'Settled' },
];

export function CustomerHubView({
  currentUser,
  onRequireAuth,
  orders,
  products,
  wishlistIds,
  onRefreshOrders,
  onSelectProduct,
  initialSubTab = 'orders',
}: CustomerHubViewProps) {
  const [subTab, setSubTab] = useState<'orders' | 'wishlist' | 'loyalty' | 'notifications' | 'support'>(initialSubTab);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [returnTarget, setReturnTarget] = useState<{ orderId: string; orderNumber: string; type: 'RETURN' | 'DISPUTE' } | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!currentUser) return;
    apiFetch<{ notifications: NotificationRow[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
    apiFetch<{ tickets: TicketRow[] }>('/api/support/tickets')
      .then((res) => setTickets(res.tickets))
      .catch(() => {});
  }, [currentUser, orders]);

  if (!currentUser) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
        <PackageCheck className="mx-auto h-10 w-10 text-blue-700" />
        <h2 className="mt-3 text-xl font-bold text-slate-900">Sign in to Access Orders, Escrow Receipts & Support</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Track live warehouse-to-doorstep fulfillment, release seller escrow on delivery, inspect GST invoices, and manage your KART loyalty balance.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Sign In or Connect Wallet
        </button>
      </div>
    );
  }

  async function confirmDelivery(orderId: string) {
    setBusyOrderId(orderId);
    setFeedback(null);
    try {
      await apiFetch(`/api/orders/${orderId}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          nextStatus: 'COMPLETED_SETTLED',
          note: 'Buyer confirmed physical receipt; escrow released to seller.',
        }),
      });
      setFeedback('Delivery confirmed. Escrow released to seller and KART loyalty credited.');
      onRefreshOrders();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function submitReturnOrDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTarget) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/orders/${returnTarget.orderId}/return-dispute`, {
        method: 'POST',
        body: JSON.stringify({ type: returnTarget.type, reason: returnReason }),
      });
      setFeedback(`${returnTarget.type} filed for ${returnTarget.orderNumber}. Support notified.`);
      setReturnTarget(null);
      setReturnReason('');
      onRefreshOrders();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to submit request');
    }
  }

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject: ticketSubject, message: ticketMessage }),
      });
      setTicketSubject('');
      setTicketMessage('');
      const res = await apiFetch<{ tickets: TicketRow[] }>('/api/support/tickets');
      setTickets(res.tickets);
      setFeedback('Support ticket opened.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to create ticket');
    }
  }

  async function markNotificationsRead() {
    await apiFetch('/api/notifications/read', { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read_flag: 1 })));
  }

  const wishedProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customer Orders & Account Hub</h1>
          <p className="mt-1 text-xs text-slate-500">
            Signed in as {currentUser.name} · {currentUser.email} · Tier: {currentUser.loyaltyTier} ({currentUser.loyaltyPoints} KART)
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'wishlist', label: `Wishlist (${wishedProducts.length})` },
            { id: 'loyalty', label: 'Loyalty & Rewards' },
            { id: 'notifications', label: `Alerts (${notifications.filter((n) => !n.read_flag).length})` },
            { id: 'support', label: `Support (${tickets.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      {subTab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No orders found for this account yet.
            </div>
          ) : (
            orders.map((ord) => {
              const chain = getChainById(ord.chainId);
              const activeIdx = TIMELINE_STEPS.findIndex((s) => s.key === ord.status);
              return (
                <article key={ord.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                  <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono text-sm font-bold text-slate-900">{ord.orderNumber}</span>
                        <span>·</span>
                        <span>{chain?.shortName || `Chain ${ord.chainId}`}</span>
                        <span>·</span>
                        <span className="font-mono">Tracking: {ord.trackingCode}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Placed {new Date(ord.createdAt).toLocaleString()} · Escrow: <strong className="text-slate-800">{ord.escrowStatus}</strong>
                      </p>
                    </div>

                    <div className="text-left sm:text-right tabular-nums">
                      <div className="text-lg font-bold text-slate-900">
                        {ord.paymentAmount} {ord.paymentAsset}
                      </div>
                      <div className="text-xs text-slate-500">
                        Total ${ord.totalUsd.toFixed(2)} (Tax ${ord.taxUsd.toFixed(2)})
                      </div>
                    </div>
                  </div>

                  {/* Visual 7-stage Progress Bar */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const done = activeIdx >= idx;
                      return (
                        <div
                          key={step.key}
                          className={`rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
                            done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          <div className="truncate">{step.label}</div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Line items & Cryptographic Receipt */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2 lg:col-span-7">
                      {ord.items.map((item) => (
                        <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                          <div>
                            <span className="font-semibold text-slate-900">{item.title}</span>
                            <span className="ml-2 font-mono text-[11px] text-slate-500">{item.sku}</span>
                          </div>
                          <span className="tabular-nums font-medium text-slate-700">
                            {item.qty} × ${item.unit_price_usd}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs lg:col-span-5">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <FileText className="h-3.5 w-3.5 text-blue-700" />
                        Verifiable Escrow Receipt
                      </div>
                      <p className="mt-1 break-all font-mono text-[11px] text-slate-600">{ord.escrowReceiptHash}</p>
                      {ord.deliveryProofHash && (
                        <p className="mt-1.5 break-all font-mono text-[11px] text-emerald-700">
                          POD: {ord.deliveryProofHash}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Order Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="text-xs text-slate-500">
                      Status: <strong className="text-slate-900">{ord.status.replaceAll('_', ' ')}</strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ord.status === 'DELIVERED' && (
                        <button
                          type="button"
                          disabled={busyOrderId === ord.id}
                          onClick={() => confirmDelivery(ord.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Delivery & Release Escrow
                        </button>
                      )}
                      {['ESCROW_LOCKED', 'DELIVERED', 'COMPLETED_SETTLED'].includes(ord.status) && (
                        <>
                          <button
                            type="button"
                            onClick={() => setReturnTarget({ orderId: ord.id, orderNumber: ord.orderNumber, type: 'RETURN' })}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Request Return
                          </button>
                          <button
                            type="button"
                            onClick={() => setReturnTarget({ orderId: ord.id, orderNumber: ord.orderNumber, type: 'DISPUTE' })}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Raise Escrow Dispute
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {subTab === 'wishlist' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {wishedProducts.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              <Heart className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2">Your wishlist is empty. Tap the heart icon on any product in the catalog.</p>
            </div>
          ) : (
            wishedProducts.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{p.brand} · {p.category}</p>
                <h3 className="mt-1 font-semibold text-slate-900">{p.title}</h3>
                <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums">${p.minPriceUsd.toLocaleString()}</p>
                <button
                  type="button"
                  onClick={() => onSelectProduct(p)}
                  className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Inspect Product
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'loyalty' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Award className="h-8 w-8 text-blue-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Tokenised KART Loyalty Rewards</h2>
              <p className="text-xs text-slate-500">Backed by ChainLoyaltyRewards.sol epoch mint cap specification</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <span className="text-xs text-slate-500">Available Balance</span>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{currentUser.loyaltyPoints} KART</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <span className="text-xs text-slate-500">Redeemable Checkout Value</span>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                ${(currentUser.loyaltyPoints * 0.05).toFixed(2)} USD
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <span className="text-xs text-slate-500">Membership Tier</span>
              <p className="mt-1 text-2xl font-bold text-slate-900">{currentUser.loyaltyTier}</p>
            </div>
          </div>
        </div>
      )}

      {subTab === 'notifications' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Bell className="h-4 w-4 text-blue-700" />
              Order & Escrow Notifications
            </h2>
            <button
              type="button"
              onClick={markNotificationsRead}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Mark all as read
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div key={n.id} className={`py-3 ${n.read_flag ? 'opacity-70' : ''}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">{n.title}</span>
                  <span className="text-slate-400">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'support' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={submitTicket} className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <LifeBuoy className="h-4 w-4 text-blue-700" />
              Open Customer Support Ticket
            </h2>
            <div>
              <label htmlFor="tkt-subj" className="block text-xs font-medium text-slate-700">Subject</label>
              <input
                id="tkt-subj"
                type="text"
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Order delivery SLA or tax invoice inquiry"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="tkt-msg" className="block text-xs font-medium text-slate-700">Details</label>
              <textarea
                id="tkt-msg"
                rows={4}
                required
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="Include order number or chain receipt hash..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
              Submit Support Ticket
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">Your Support Tickets</h2>
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-500">No active tickets.</p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{t.subject}</span>
                    <span className="font-mono text-[11px] text-blue-700">{t.status}</span>
                  </div>
                  <p className="mt-1 text-slate-600">{t.message}</p>
                  {t.reply && (
                    <div className="mt-2 rounded border border-emerald-200 bg-white p-2.5 text-slate-800">
                      <span className="font-semibold text-emerald-700">Support Reply: </span>
                      {t.reply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Return / Dispute Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submitReturnOrDispute} className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              {returnTarget.type === 'RETURN' ? 'Request Return & Refund' : 'Raise Escrow Dispute'} — {returnTarget.orderNumber}
            </h3>
            <textarea
              required
              minLength={5}
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Describe reason for return or escrow arbitration..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white">
                Submit {returnTarget.type}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
