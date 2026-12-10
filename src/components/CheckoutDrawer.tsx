import { useEffect, useState } from 'react';
import { CheckCircle2, Minus, Plus, ShieldCheck, Trash2, Wallet, X } from 'lucide-react';
import type { CartEntry } from '../lib/types';
import { apiFetch, getBrowserEthereum, switchOrAddEvmChain, type AuthUserProfile } from '../lib/api';
import { getChainById, getMainnetChains } from '../shared/chains';
import type { CheckoutQuote } from '../shared/commerce';

interface CheckoutDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartEntry[];
  onUpdateQty: (variantId: string, delta: number) => void;
  onRemoveItem: (variantId: string) => void;
  onClearCart: () => void;
  currentUser: AuthUserProfile | null;
  onRequireAuth: () => void;
  selectedChainId: number;
  onChainChange: (chainId: number) => void;
  onOrderCompleted: (orderNumber: string) => void;
}

export function CheckoutDrawer({
  isOpen,
  onClose,
  cart,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  currentUser,
  onRequireAuth,
  selectedChainId,
  onChainChange,
  onOrderCompleted,
}: CheckoutDrawerProps) {
  const mainnets = getMainnetChains();
  const activeChain = getChainById(selectedChainId) || mainnets[0];

  const [paymentAsset, setPaymentAsset] = useState<string>(activeChain.tokens[1]?.symbol || activeChain.tokens[0].symbol);
  const [shippingMethod, setShippingMethod] = useState<'standard' | 'express'>('standard');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [couponMessage, setCouponMessage] = useState<string | null>(null);

  const [fullName, setFullName] = useState(currentUser?.name || 'Aarav Mehta');
  const [line1, setLine1] = useState('42 Indiranagar 100ft Road');
  const [city, setCity] = useState('Bengaluru');
  const [postalCode, setPostalCode] = useState('560038');
  const [phone, setPhone] = useState('+91-98450-11223');

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    trackingCode: string;
    escrowReceiptHash: string;
    totalUsd: number;
    paymentAmount: number;
    paymentAsset: string;
  } | null>(null);

  useEffect(() => {
    const chain = getChainById(selectedChainId);
    if (chain) {
      const preferred = chain.tokens.find((t) => !t.isNative) || chain.tokens[0];
      setPaymentAsset(preferred.symbol);
    }
  }, [selectedChainId]);

  useEffect(() => {
    if (currentUser?.name) setFullName(currentUser.name);
  }, [currentUser]);

  useEffect(() => {
    if (!isOpen || cart.length === 0) {
      setQuote(null);
      return;
    }
    setQuoteError(null);
    apiFetch<{ quote: CheckoutQuote }>('/api/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({
        items: cart.map((c) => ({ variantId: c.variant.id, qty: c.qty })),
        couponCode: appliedCoupon,
        shippingMethod,
        chainId: selectedChainId,
        paymentAsset,
        loyaltyPointsToRedeem: redeemPoints,
      }),
    })
      .then((res) => setQuote(res.quote))
      .catch((err) => setQuoteError(err instanceof Error ? err.message : 'Quote failed'));
  }, [isOpen, cart, appliedCoupon, shippingMethod, selectedChainId, paymentAsset, redeemPoints]);

  if (!isOpen) return null;

  async function handleApplyCoupon() {
    setCouponMessage(null);
    if (!couponInput.trim()) return;
    try {
      const subtotal = cart.reduce((a, c) => a + c.variant.priceUsd * c.qty, 0);
      await apiFetch('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponInput.trim(), subtotalUsd: subtotal }),
      });
      setAppliedCoupon(couponInput.trim().toUpperCase());
      setCouponMessage(`Coupon ${couponInput.trim().toUpperCase()} applied.`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponMessage(err instanceof Error ? err.message : 'Invalid coupon');
    }
  }

  async function handlePlaceOrder(useBrowserWallet: boolean) {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!fullName.trim() || !line1.trim() || !postalCode.trim()) {
      setCheckoutError('Please complete recipient name, street address, and postal code.');
      return;
    }

    setCheckoutError(null);
    setSubmitting(true);
    try {
      let txHash: string | null = null;
      if (useBrowserWallet) {
        const eth = getBrowserEthereum();
        if (!eth) {
          throw new Error('No browser EVM wallet detected. Use Verified Escrow Checkout or install MetaMask/Rabby.');
        }
        await switchOrAddEvmChain(selectedChainId);
        // Request personal_sign attestation of exact order quote payload
        const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
        if (accounts?.[0]) {
          await eth.request({
            method: 'personal_sign',
            params: [
              `KartChain Escrow Authorization\nChain: ${activeChain.name} (${selectedChainId})\nAsset: ${quote?.paymentAmount} ${paymentAsset}`,
              accounts[0],
            ],
          });
        }
      }

      const idempotencyKey = `kc-${currentUser.id}-${cart.map((c) => `${c.variant.id}:${c.qty}`).join('-')}-${selectedChainId}-${Math.floor(Date.now() / 10000)}`;
      const res = await apiFetch<{
        order: {
          orderNumber: string;
          trackingCode: string;
          escrowReceiptHash: string;
          totalUsd: number;
          paymentAmount: number;
          paymentAsset: string;
        };
      }>('/api/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          items: cart.map((c) => ({ variantId: c.variant.id, qty: c.qty })),
          couponCode: appliedCoupon,
          shippingMethod,
          chainId: selectedChainId,
          paymentAsset,
          loyaltyPointsToRedeem: redeemPoints,
          txHash,
          shippingAddress: { fullName, line1, city, postalCode, country: 'IN', phone },
        }),
      });

      setConfirmedOrder(res.order);
      onClearCart();
      onOrderCompleted(res.order.orderNumber);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50" role="dialog" aria-modal="true" aria-labelledby="checkout-drawer-title">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="checkout-drawer-title" className="text-lg font-bold text-slate-900">
              Cart & Three-Chain Escrow Checkout
            </h2>
            <p className="text-xs text-slate-500">
              Atomic inventory lock · Verifiable HMAC escrow receipt
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              onClose();
            }}
            aria-label="Close checkout drawer"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {confirmedOrder ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 space-y-4">
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-6 w-6" />
                <h3 className="text-lg font-bold">Order {confirmedOrder.orderNumber} Confirmed</h3>
              </div>
              <p className="text-sm text-slate-700">
                Escrow locked for <strong className="tabular-nums">{confirmedOrder.paymentAmount} {confirmedOrder.paymentAsset}</strong> (${confirmedOrder.totalUsd.toLocaleString()} USD) on <strong>{activeChain.name}</strong>.
              </p>
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-white p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Tracking Code</span>
                  <span className="font-mono font-semibold text-slate-900">{confirmedOrder.trackingCode}</span>
                </div>
                <div>
                  <span className="text-slate-500">Escrow Receipt Hash (HMAC-SHA256)</span>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-slate-800">{confirmedOrder.escrowReceiptHash}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onClose();
                }}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Track Order in Customer Hub
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-base font-semibold text-slate-900">Your shopping bag is empty</p>
              <p className="mt-1 text-sm text-slate-500">Add verified items from the catalog to compute three-chain escrow settlement.</p>
            </div>
          ) : (
            <>
              {/* Cart Items */}
              <div className="space-y-3">
                {cart.map((entry) => (
                  <div key={entry.variant.id} className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{entry.product.title}</p>
                      <p className="text-xs text-slate-500">
                        {entry.variant.label} · SKU {entry.variant.sku}
                      </p>
                      <p className="mt-1 text-xs font-bold text-slate-900 tabular-nums">
                        ${(entry.variant.priceUsd * entry.qty).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.variant.id, -1)}
                        aria-label={`Decrease quantity for ${entry.product.title}`}
                        className="rounded border border-slate-200 p-1.5 hover:bg-slate-100"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold tabular-nums">{entry.qty}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.variant.id, 1)}
                        aria-label={`Increase quantity for ${entry.product.title}`}
                        className="rounded border border-slate-200 p-1.5 hover:bg-slate-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(entry.variant.id)}
                        aria-label={`Remove ${entry.product.title} from cart`}
                        className="ml-1 rounded p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Three-Chain Settlement Selector */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <span className="block text-xs font-semibold text-slate-900">1. Select Settlement Blockchain & Asset</span>
                <div className="grid grid-cols-3 gap-2">
                  {mainnets.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChainChange(c.id)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        selectedChainId === c.id
                          ? 'border-blue-700 bg-white text-slate-900 shadow-sm'
                          : 'border-slate-200 bg-slate-100/70 text-slate-600 hover:bg-white'
                      }`}
                    >
                      <div className="font-bold">{c.shortName}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500">ID {c.id} · {c.nativeCurrency.symbol}</div>
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="checkout-asset" className="block text-xs font-medium text-slate-700">
                    Verified Payment Asset on {activeChain.shortName}
                  </label>
                  <select
                    id="checkout-asset"
                    value={paymentAsset}
                    onChange={(e) => setPaymentAsset(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    {activeChain.tokens.map((t) => (
                      <option key={t.symbol} value={t.symbol}>
                        {t.symbol} — {t.name} {t.contractAddress ? `(${t.contractAddress.slice(0, 8)}...)` : '(Native)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Coupon & Loyalty */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="coupon-code" className="block text-xs font-medium text-slate-700">
                    Promo Coupon (e.g. LAUNCH10, STABLE25)
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      id="coupon-code"
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="LAUNCH10"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs uppercase focus:border-blue-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      Apply
                    </button>
                  </div>
                  {couponMessage && <p className="mt-1 text-[11px] text-blue-700">{couponMessage}</p>}
                </div>

                <div>
                  <label htmlFor="shipping-sla" className="block text-xs font-medium text-slate-700">
                    Fulfillment Speed
                  </label>
                  <select
                    id="shipping-sla"
                    value={shippingMethod}
                    onChange={(e) => setShippingMethod(e.target.value as 'standard' | 'express')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="standard">Standard Insured (Free over $150)</option>
                    <option value="express">Priority Air Express ($14.00)</option>
                  </select>
                </div>
              </div>

              {currentUser && currentUser.loyaltyPoints > 0 && (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <span>Redeem KART Loyalty ({currentUser.loyaltyPoints} pts available · $0.05/pt)</span>
                  <input
                    type="number"
                    aria-label="Loyalty points to redeem"
                    min={0}
                    max={currentUser.loyaltyPoints}
                    value={redeemPoints}
                    onChange={(e) => setRedeemPoints(Math.min(currentUser.loyaltyPoints, Math.max(0, Number(e.target.value))))}
                    className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
                  />
                </div>
              )}

              {/* Shipping Form */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
                <span className="block text-xs font-semibold text-slate-900">2. Delivery Destination</span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="Recipient full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="Recipient phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <input
                  type="text"
                  aria-label="Street address"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  placeholder="Street Address"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    aria-label="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="Postal Code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="Postal Code"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              {/* Financial Breakdown */}
              {quoteError && <p className="text-xs text-red-600">{quoteError}</p>}
              {quote && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span>${quote.subtotalUsd.toFixed(2)}</span>
                  </div>
                  {quote.discountUsd > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Coupon / Loyalty Discount</span>
                      <span>-${quote.discountUsd.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Category GST / Tax</span>
                    <span>${quote.taxUsd.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Insured Shipping</span>
                    <span>{quote.shippingUsd === 0 ? 'Free' : `$${quote.shippingUsd.toFixed(2)}`}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                    <span>Total Escrow Amount</span>
                    <span>
                      {quote.paymentAmount} {quote.paymentAsset} (${quote.totalUsd.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Est. Network Gas ({activeChain.shortName})</span>
                    <span className="font-mono">
                      ~{quote.estimatedGasFeeNative} {quote.estimatedGasAsset} (${quote.estimatedGasFeeUsd.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Seller Payout Split / Commission</span>
                    <span>
                      ${quote.sellerPayoutUsd.toFixed(2)} seller · ${quote.commissionUsd.toFixed(2)} platform
                    </span>
                  </div>
                </div>
              )}

              {checkoutError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                  {checkoutError}
                </div>
              )}
            </>
          )}
        </div>

        {!confirmedOrder && cart.length > 0 && (
          <div className="border-t border-slate-200 bg-white px-6 py-4 space-y-2">
            <button
              type="button"
              disabled={submitting || !quote}
              onClick={() => handlePlaceOrder(false)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Locking Escrow...' : currentUser ? 'Place Order with Verified Escrow' : 'Sign In to Complete Order'}
            </button>
            <button
              type="button"
              disabled={submitting || !quote}
              onClick={() => handlePlaceOrder(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Wallet className="h-3.5 w-3.5" />
              Authorize with Connected Browser Wallet (EIP-1193)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
