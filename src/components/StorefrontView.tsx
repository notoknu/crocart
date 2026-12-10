import { ArrowRight, Heart, Scale, Search, ShoppingBag, SlidersHorizontal, Star, X } from 'lucide-react';
import type { ProductItem, ProductVariant } from '../lib/types';
import { getChainById } from '../shared/chains';
import { ProductVisual } from './ProductVisual';

interface StorefrontViewProps {
  products: ProductItem[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string;
  onCategoryChange: (cat: string) => void;
  selectedChainFilter: number | null;
  onChainFilterChange: (chainId: number | null) => void;
  sortBy: string;
  onSortChange: (sort: string) => void;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  compareIds: string[];
  onToggleCompare: (productId: string) => void;
  showCompareModal: boolean;
  onSetShowCompareModal: (open: boolean) => void;
  onSelectProduct: (product: ProductItem) => void;
  onAddToCart: (product: ProductItem, variant: ProductVariant) => void;
}

const CATEGORIES = ['All', 'Audio', 'Wearables', 'Electronics', 'Home', 'Optics', 'Hardware', 'Apparel'];

export function StorefrontView({
  products,
  loading,
  error,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  selectedChainFilter,
  onChainFilterChange,
  sortBy,
  onSortChange,
  wishlistIds,
  onToggleWishlist,
  compareIds,
  onToggleCompare,
  showCompareModal,
  onSetShowCompareModal,
  onSelectProduct,
  onAddToCart,
}: StorefrontViewProps) {
  const comparedProducts = products.filter((p) => compareIds.includes(p.id));

  return (
    <div className="space-y-10">
      {/* Storefront Hero (16:9 Editorial Retail Showcase) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-8 lg:col-span-5 lg:p-10">
            <div>
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                Cronos · Robinhood Chain · Stable
              </p>
              <h1 className="headline-balance mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Verified Multi-Vendor Commerce, Settled Across Three Chains.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">
                Shop industrial-grade hardware, electronics, optics, and home engineering with non-custodial escrow protection, serialized provenance hashes, and live fulfillment tracking.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#catalog-grid"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                Explore Verified Catalog
                <ArrowRight className="h-4 w-4" />
              </a>
              <span className="text-xs text-slate-500 tabular-nums">
                Free insured shipping over $150 · 0.5 KART per $1
              </span>
            </div>
          </div>

          <div className="relative min-h-[260px] bg-slate-100 lg:col-span-7">
            <img
              src="/src/assets/images/hero_flagship_commerce_1796904738083.jpg"
              alt="Curated precision audio, smart home speaker, and titanium smartwatch collection"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Search, Category & Three-Chain Filter Toolbar */}
      <section id="catalog-grid" className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <label htmlFor="catalog-search" className="sr-only">
              Search products, brands, or SKUs
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="catalog-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search products, brands, or SKUs (e.g. Aurora, Titanium, EAL6)..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Chain:</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {[
                { id: null, label: 'All Chains' },
                { id: 25, label: 'Cronos' },
                { id: 4663, label: 'Robinhood' },
                { id: 988, label: 'Stable' },
              ].map((ch) => (
                <button
                  key={String(ch.id)}
                  type="button"
                  onClick={() => onChainFilterChange(ch.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedChainFilter === ch.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <label htmlFor="catalog-sort" className="sr-only">
              Sort products
            </label>
            <select
              id="catalog-sort"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
            </select>
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Product categories">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                onClick={() => onCategoryChange(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => onSetShowCompareModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0"
            >
              <Scale className="h-3.5 w-3.5" />
              Compare Selected ({compareIds.length})
            </button>
          )}
        </div>

        {/* Product Grid */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white p-4">
                <div className="h-56 rounded-lg bg-slate-100" />
                <div className="mt-4 h-4 w-1/3 rounded bg-slate-100" />
                <div className="mt-2 h-5 w-3/4 rounded bg-slate-100" />
                <div className="mt-4 h-8 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
            <p className="text-base font-semibold text-slate-900">No products match your current filters</p>
            <p className="mt-1 text-sm text-slate-500">Try clearing your search query or switching chain filters.</p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onCategoryChange('All');
                onChainFilterChange(null);
              }}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Reset Catalog Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const primaryVariant = product.variants[0];
              const isWished = wishlistIds.includes(product.id);
              const isCompared = compareIds.includes(product.id);
              const discountPct =
                primaryVariant && primaryVariant.mrpUsd > primaryVariant.priceUsd
                  ? Math.round(((primaryVariant.mrpUsd - primaryVariant.priceUsd) / primaryVariant.mrpUsd) * 100)
                  : 0;

              return (
                <article
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      aria-label={`Inspect ${product.title}`}
                      className="block h-full w-full text-left"
                    >
                      <ProductVisual
                        imageUrl={product.imageUrl}
                        illustrationKey={product.illustrationKey}
                        title={product.title}
                        category={product.category}
                        className="h-full w-full"
                      />
                    </button>

                    <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={isWished ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
                        className={`rounded-lg border p-2 transition-colors ${
                          isWished
                            ? 'border-red-200 bg-white text-red-600'
                            : 'border-slate-200 bg-white/95 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${isWished ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleCompare(product.id)}
                        aria-label={isCompared ? `Remove ${product.title} from compare` : `Compare ${product.title}`}
                        className={`rounded-lg border p-2 transition-colors ${
                          isCompared
                            ? 'border-blue-600 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white/95 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Scale className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate font-medium uppercase tracking-wider">
                        {product.brand} · {product.category}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 tabular-nums shrink-0">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                        {product.rating.toFixed(1)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="mt-1.5 text-left text-base font-semibold text-slate-900 hover:text-blue-700"
                    >
                      {product.title}
                    </button>

                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {product.description}
                    </p>

                    <div className="mt-3 text-xs text-slate-500">
                      <span>Seller: {product.sellerName}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{product.totalStock > 0 ? `${product.totalStock} in stock` : 'Out of stock'}</span>
                    </div>

                    <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
                      <div>
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-lg font-bold text-slate-900">
                            ${primaryVariant?.priceUsd.toLocaleString()}
                          </span>
                          {discountPct > 0 && (
                            <span className="text-xs text-slate-400 line-through">
                              ${primaryVariant.mrpUsd.toLocaleString()}
                            </span>
                          )}
                          {discountPct > 0 && (
                            <span className="text-xs font-semibold text-emerald-700">
                              {discountPct}% off
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {product.supportedChains.map((id) => getChainById(id)?.shortName).filter(Boolean).join(' · ')}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!primaryVariant || primaryVariant.stockQty <= 0}
                        onClick={() => primaryVariant && onAddToCart(product, primaryVariant)}
                        aria-label={`Add ${product.title} to cart`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-300 whitespace-nowrap shrink-0"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        Add to Cart
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Comparison Matrix Modal */}
      {showCompareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-modal-title"
        >
          <div className="max-h-[88vh] w-full max-w-5xl overflow-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 id="compare-modal-title" className="text-lg font-bold text-slate-900">
                  Side-by-Side Specification & Chain Comparison
                </h2>
                <p className="text-xs text-slate-500">Comparing {comparedProducts.length} selected items</p>
              </div>
              <button
                type="button"
                onClick={() => onSetShowCompareModal(false)}
                aria-label="Close comparison modal"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {comparedProducts.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Select products using the Compare icon on product cards.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="py-3 pr-4 text-xs font-semibold text-slate-500">Attribute</th>
                      {comparedProducts.map((p) => (
                        <th key={p.id} className="min-w-[200px] px-4 py-3 font-semibold text-slate-900">
                          <div className="flex items-center justify-between gap-2">
                            <span>{p.title}</span>
                            <button
                              type="button"
                              onClick={() => onToggleCompare(p.id)}
                              aria-label={`Remove ${p.title} from comparison`}
                              className="text-xs font-normal text-slate-400 hover:text-red-600"
                            >
                              Remove
                            </button>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Starting Price</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 font-bold text-slate-900 tabular-nums">
                          ${p.minPriceUsd.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Brand & Seller</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 text-slate-700">
                          {p.brand} · {p.sellerName}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Rating & Reviews</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 text-slate-700 tabular-nums">
                          {p.rating.toFixed(1)} / 5.0 ({p.reviewCount} reviews)
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Accepted Chains</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 text-slate-700">
                          {p.supportedChains.map((id) => getChainById(id)?.shortName).join(', ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Provenance Hash</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 font-mono text-[11px] text-slate-600">
                          {p.provenanceHash.slice(0, 14)}...{p.provenanceHash.slice(-6)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Technical Specs</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3 text-slate-700">
                          {Object.entries(p.specs)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(' · ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 pr-4 font-medium text-slate-500">Action</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (p.variants[0]) onAddToCart(p, p.variants[0]);
                              onSetShowCompareModal(false);
                            }}
                            className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                          >
                            Add Default SKU
                          </button>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
