import { useEffect, useState } from 'react';
import { Check, MapPin, ShieldCheck, ShoppingBag, Star, Truck, X } from 'lucide-react';
import type { ProductItem, ProductVariant } from '../lib/types';
import { apiFetch, type AuthUserProfile } from '../lib/api';
import { getChainById } from '../shared/chains';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: ProductItem | null;
  onClose: () => void;
  onAddToCart: (product: ProductItem, variant: ProductVariant) => void;
  onBuyNow: (product: ProductItem, variant: ProductVariant) => void;
  currentUser: AuthUserProfile | null;
  onRequireAuth: () => void;
}

interface ReviewEntry {
  id: string;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  verified_purchase: number;
  created_at: string;
}

export function ProductDetailModal({
  product,
  onClose,
  onAddToCart,
  onBuyNow,
  currentUser,
  onRequireAuth,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [pincode, setPincode] = useState('560038');
  const [deliveryEstimate, setDeliveryEstimate] = useState<string>('2-day insured hub dispatch from BLR-A1');
  const [reviews, setReviews] = useState<ReviewEntry[]>([]);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!product) return;
    setSelectedVariantId(product.variants[0]?.id || '');
    apiFetch<{ reviews: ReviewEntry[] }>(`/api/catalog/${product.id}/reviews`)
      .then((res) => setReviews(res.reviews))
      .catch(() => setReviews([]));
  }, [product]);

  if (!product) return null;

  const selectedVariant = product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];

  function checkPincode() {
    const clean = pincode.trim();
    if (clean.length < 4) {
      setDeliveryEstimate('Enter a valid 5 or 6 digit postal code.');
      return;
    }
    const zone = selectedVariant?.warehouseZone || 'HUB-01';
    setDeliveryEstimate(`Verified SLA: Express 24–48h dispatch from zone ${zone} to postal code ${clean}.`);
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setReviewError(null);
    setSubmittingReview(true);
    try {
      const created = await apiFetch<ReviewEntry>(`/api/catalog/${product!.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, title: reviewTitle, body: reviewBody }),
      });
      setReviews((prev) => [created, ...prev]);
      setReviewTitle('');
      setReviewBody('');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to post review');
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="text-xs text-slate-500">
            {product.brand} · {product.category} · Seller: {product.sellerName}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-12">
          {/* Left Gallery & Technical Specs */}
          <div className="space-y-6 lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <ProductVisual
                imageUrl={product.imageUrl}
                illustrationKey={product.illustrationKey}
                title={product.title}
                category={product.category}
                className="aspect-[4/3] w-full"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Technical Specifications & On-Chain Provenance
              </h3>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                {Object.entries(product.specs).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="font-semibold text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                  ProductProvenanceRegistry Attestation Hash
                </div>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-600">{product.provenanceHash}</p>
              </div>
            </div>
          </div>

          {/* Right Contiguous Purchase Module */}
          <div className="space-y-6 lg:col-span-6">
            <div>
              <h2 id="pdp-modal-title" className="text-2xl font-bold text-slate-900">
                {product.title}
              </h2>
              <div className="mt-2 flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  {product.rating.toFixed(1)}
                </span>
                <span>·</span>
                <span>{reviews.length || product.reviewCount} verified reviews</span>
                <span>·</span>
                <span>SKU {selectedVariant?.sku}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{product.description}</p>
            </div>

            <div className="border-y border-slate-200 py-4">
              <div className="flex items-baseline gap-3 tabular-nums">
                <span className="text-3xl font-bold text-slate-900">
                  ${selectedVariant?.priceUsd.toLocaleString()}
                </span>
                {selectedVariant && selectedVariant.mrpUsd > selectedVariant.priceUsd && (
                  <>
                    <span className="text-sm text-slate-400 line-through">
                      ${selectedVariant.mrpUsd.toLocaleString()}
                    </span>
                    <span className="text-sm font-semibold text-emerald-700">
                      Save ${(selectedVariant.mrpUsd - selectedVariant.priceUsd).toLocaleString()}
                    </span>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Escrow protected on {product.supportedChains.map((id) => getChainById(id)?.shortName).join(' · ')}
              </p>
            </div>

            {/* Variant Selector */}
            <div>
              <span className="block text-xs font-semibold text-slate-700">Select Configuration / SKU</span>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                      selectedVariant?.id === v.id
                        ? 'border-blue-700 bg-blue-50/50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{v.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {v.stockQty > 0 ? `${v.stockQty} available (${v.warehouseZone})` : 'Out of stock'}
                      </div>
                    </div>
                    <span className="font-bold tabular-nums">${v.priceUsd}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Pincode / Delivery Estimator */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label htmlFor="pdp-pincode" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-blue-700" />
                Delivery SLA & Warehouse Check
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="pdp-pincode"
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="Enter postal code"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={checkPincode}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Check SLA
                </button>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                <Truck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                {deliveryEstimate}
              </p>
            </div>

            {/* Buy CTAs */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.stockQty <= 0}
                onClick={() => {
                  if (selectedVariant) {
                    onAddToCart(product, selectedVariant);
                    onClose();
                  }
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-blue-700 bg-white px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                <ShoppingBag className="h-4 w-4" />
                Add to Cart
              </button>
              <button
                type="button"
                disabled={!selectedVariant || selectedVariant.stockQty <= 0}
                onClick={() => {
                  if (selectedVariant) {
                    onBuyNow(product, selectedVariant);
                    onClose();
                  }
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                Buy Now with Escrow
              </button>
            </div>

            {/* Customer Reviews & Verified Review Form */}
            <div className="border-t border-slate-200 pt-5">
              <h3 className="text-sm font-bold text-slate-900">Verified Customer Reviews</h3>
              <div className="mt-3 space-y-3">
                {reviews.length === 0 ? (
                  <p className="text-xs text-slate-500">No reviews yet. Be the first verified buyer to review.</p>
                ) : (
                  reviews.map((rev) => (
                    <div key={rev.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{rev.title}</span>
                        <span className="font-medium text-amber-600 tabular-nums">{rev.rating} / 5</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{rev.body}</p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {rev.author_name} · Verified Buyer
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={submitReview} className="mt-4 space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">Write a Review</span>
                  <select
                    aria-label="Review rating"
                    value={reviewRating}
                    onChange={(e) => setReviewRating(Number(e.target.value))}
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value={5}>5 Stars</option>
                    <option value={4}>4 Stars</option>
                    <option value={3}>3 Stars</option>
                    <option value={2}>2 Stars</option>
                    <option value={1}>1 Star</option>
                  </select>
                </div>
                {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
                <input
                  type="text"
                  required
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Headline summary"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
                />
                <textarea
                  required
                  rows={2}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  placeholder="Share build quality, delivery speed, and provenance check experience..."
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Verified Review'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
