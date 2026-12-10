import { useCallback, useEffect, useState } from 'react';
import { LogOut, ShoppingBag, User } from 'lucide-react';
import { apiFetch, setAuthToken, type AuthUserProfile } from './lib/api';
import type { CartEntry, OrderRecord, ProductItem, ProductVariant } from './lib/types';
import { getChainById } from './shared/chains';
import { AuthWalletModal } from './components/AuthWalletModal';
import { StorefrontView } from './components/StorefrontView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CheckoutDrawer } from './components/CheckoutDrawer';
import { CustomerHubView } from './components/CustomerHubView';
import { RoleWorkspacesView } from './components/RoleWorkspacesView';
import { NetworksContractsView } from './components/NetworksContractsView';

type ActiveTab = 'storefront' | 'orders' | 'workspaces' | 'networks' | 'support';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('storefront');
  const [currentUser, setCurrentUser] = useState<AuthUserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Storefront state
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedChainFilter, setSelectedChainFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState('featured');

  // Detail, Compare, Wishlist, Cart & Checkout
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedChainId, setSelectedChainId] = useState<number>(988);

  // Orders & Feedback
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingProducts(true);
    setProductsError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedCategory !== 'All') params.set('category', selectedCategory);
      if (selectedChainFilter) params.set('chainId', String(selectedChainFilter));
      params.set('sort', sortBy);
      const res = await apiFetch<{ products: ProductItem[] }>(`/api/catalog?${params.toString()}`);
      setProducts(res.products);
    } catch (err) {
      setProductsError(err instanceof Error ? err.message : 'Unable to load catalog');
    } finally {
      setLoadingProducts(false);
    }
  }, [searchQuery, selectedCategory, selectedChainFilter, sortBy]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const loadUserScopedData = useCallback(async (userId: string | null, refreshProfile = false) => {
    if (!userId) {
      setOrders([]);
      setWishlistIds([]);
      return;
    }
    try {
      const [ordRes, wishRes, meRes] = await Promise.all([
        apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
        apiFetch<{ productIds: string[] }>('/api/wishlist'),
        refreshProfile ? apiFetch<{ user: AuthUserProfile }>('/api/auth/me') : Promise.resolve(null),
      ]);
      setOrders(ordRes.orders);
      setWishlistIds(wishRes.productIds);
      if (meRes?.user) {
        setCurrentUser(meRes.user);
      }
    } catch {
      // ignore transient auth refresh error
    }
  }, []);

  useEffect(() => {
    loadUserScopedData(currentUser?.id ?? null, false);
  }, [currentUser?.id, loadUserScopedData]);

  function handleAddToCart(product: ProductItem, variant: ProductVariant) {
    setCart((prev) => {
      const existing = prev.find((c) => c.variant.id === variant.id);
      if (existing) {
        return prev.map((c) => (c.variant.id === variant.id ? { ...c, qty: Math.min(variant.stockQty, c.qty + 1) } : c));
      }
      return [...prev, { product, variant, qty: 1 }];
    });
    showToast(`Added ${product.title} (${variant.label}) to cart.`);
  }

  function handleBuyNow(product: ProductItem, variant: ProductVariant) {
    handleAddToCart(product, variant);
    setCheckoutOpen(true);
  }

  function handleUpdateQty(variantId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) => (c.variant.id === variantId ? { ...c, qty: Math.max(0, Math.min(c.variant.stockQty, c.qty + delta)) } : c))
        .filter((c) => c.qty > 0)
    );
  }

  function handleRemoveFromCart(variantId: string) {
    setCart((prev) => prev.filter((c) => c.variant.id !== variantId));
  }

  async function handleToggleWishlist(productId: string) {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiFetch<{ saved: boolean }>('/api/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId }),
      });
      setWishlistIds((prev) => (res.saved ? [...prev, productId] : prev.filter((id) => id !== productId)));
      showToast(res.saved ? 'Saved to wishlist.' : 'Removed from wishlist.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update wishlist');
    }
  }

  function handleToggleCompare(productId: string) {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) {
        showToast('Comparison is limited to 4 items at once.');
        return prev;
      }
      return [...prev, productId];
    });
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setCurrentUser(null);
    showToast('Signed out.');
  }

  const cartItemCount = cart.reduce((acc, c) => acc + c.qty, 0);
  const activeChain = getChainById(selectedChainId);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('storefront')}
            className="font-display text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            KartChain
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {[
              { id: 'storefront', label: 'Storefront' },
              { id: 'orders', label: 'Orders' },
              { id: 'workspaces', label: 'Workspaces' },
              { id: 'networks', label: 'Networks' },
              { id: 'support', label: 'Support' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as ActiveTab)}
                className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-blue-700 font-semibold text-slate-900'
                    : 'border-transparent hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              aria-label={`Open shopping cart with ${cartItemCount} items`}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 tabular-nums"
            >
              <ShoppingBag className="h-4 w-4" />
              Cart ({cartItemCount})
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav aria-label="Mobile navigation" className="flex items-center justify-between gap-1 border-t border-slate-100 px-3 md:hidden">
          {[
            { id: 'storefront', label: 'Storefront' },
            { id: 'orders', label: 'Orders' },
            { id: 'workspaces', label: 'Workspaces' },
            { id: 'networks', label: 'Networks' },
            { id: 'support', label: 'Support' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id as ActiveTab)}
              className={`border-b-2 px-1 py-2 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Account, Role & Active Settlement Chain Sub-Toolbar */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-2 px-4 py-2.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600">
            <span>
              Settlement Network:{' '}
              <strong className="text-slate-900">
                {activeChain?.name} (ID {activeChain?.id})
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setActiveTab('networks')}
              className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
            >
              Inspect Three-Chain RPCs
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {currentUser ? (
              <>
                <span className="text-slate-700">
                  Signed in: <strong className="text-slate-900">{currentUser.name}</strong> ({currentUser.role})
                </span>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Switch Role
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1 font-semibold text-slate-800 hover:bg-slate-100"
              >
                <User className="h-3.5 w-3.5 text-blue-700" />
                Sign In / Connect EVM Wallet
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {toast && (
          <div
            role="status"
            className="mb-6 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900"
          >
            {toast}
          </div>
        )}

        {activeTab === 'storefront' && (
          <StorefrontView
            products={products}
            loading={loadingProducts}
            error={productsError}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            selectedChainFilter={selectedChainFilter}
            onChainFilterChange={setSelectedChainFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            compareIds={compareIds}
            onToggleCompare={handleToggleCompare}
            showCompareModal={showCompareModal}
            onSetShowCompareModal={setShowCompareModal}
            onSelectProduct={setSelectedProduct}
            onAddToCart={handleAddToCart}
          />
        )}

        {activeTab === 'orders' && (
          <CustomerHubView
            currentUser={currentUser}
            onRequireAuth={() => setAuthModalOpen(true)}
            orders={orders}
            products={products}
            wishlistIds={wishlistIds}
            onRefreshOrders={() => {
              loadUserScopedData(currentUser?.id ?? null, true);
              loadCatalog();
            }}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              setActiveTab('storefront');
            }}
            initialSubTab="orders"
          />
        )}

        {activeTab === 'support' && (
          <CustomerHubView
            currentUser={currentUser}
            onRequireAuth={() => setAuthModalOpen(true)}
            orders={orders}
            products={products}
            wishlistIds={wishlistIds}
            onRefreshOrders={() => loadUserScopedData(currentUser?.id ?? null, true)}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              setActiveTab('storefront');
            }}
            initialSubTab="support"
          />
        )}

        {activeTab === 'workspaces' && (
          <RoleWorkspacesView
            currentUser={currentUser}
            onAuthenticated={(user) => {
              setCurrentUser(user);
              showToast(`Authenticated as ${user.name} (${user.role}).`);
            }}
            onRequireAuth={() => setAuthModalOpen(true)}
            orders={orders}
            onRefreshAll={() => {
              loadUserScopedData(currentUser?.id ?? null, true);
              loadCatalog();
            }}
          />
        )}

        {activeTab === 'networks' && <NetworksContractsView />}
      </main>

      <footer className="mt-16 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>KartChain Multi-Vendor Commerce · Cronos (25) · Robinhood Chain (4663) · Stable (988)</span>
          <div className="flex gap-4">
            <button type="button" onClick={() => setActiveTab('networks')} className="hover:text-slate-900">
              Network Validation
            </button>
            <button type="button" onClick={() => setActiveTab('workspaces')} className="hover:text-slate-900">
              Seller & Ops Portals
            </button>
            <button type="button" onClick={() => setActiveTab('support')} className="hover:text-slate-900">
              Customer Support
            </button>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <AuthWalletModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          showToast(`Signed in as ${user.name} (${user.role}).`);
        }}
        selectedChainId={selectedChainId}
      />

      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        currentUser={currentUser}
        onRequireAuth={() => setAuthModalOpen(true)}
      />

      <CheckoutDrawer
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        cart={cart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveFromCart}
        onClearCart={() => setCart([])}
        currentUser={currentUser}
        onRequireAuth={() => setAuthModalOpen(true)}
        selectedChainId={selectedChainId}
        onChainChange={setSelectedChainId}
        onOrderCompleted={() => {
          loadUserScopedData(currentUser?.id ?? null, true);
          loadCatalog();
          setActiveTab('orders');
        }}
      />
    </div>
  );
}
