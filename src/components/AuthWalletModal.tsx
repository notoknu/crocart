import { useState } from 'react';
import { KeyRound, ShieldCheck, Wallet, X } from 'lucide-react';
import { apiFetch, connectAndVerifyBrowserWallet, setAuthToken, type AuthUserProfile } from '../lib/api';

interface AuthWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUserProfile) => void;
  selectedChainId: number;
}

const DEMO_ROLES = [
  { label: 'Customer', email: 'customer@kartchain.io', desc: 'Shop, compare, checkout, track, loyalty' },
  { label: 'Seller', email: 'seller@kartchain.io', desc: 'Catalog SKUs, inventory, payouts' },
  { label: 'Warehouse', email: 'warehouse@kartchain.io', desc: 'Pick, pack, dispatch fulfillment' },
  { label: 'Delivery', email: 'delivery@kartchain.io', desc: 'Final-mile route & proof of delivery' },
  { label: 'Support', email: 'support@kartchain.io', desc: 'Ticket desk & return arbitration' },
  { label: 'Admin', email: 'admin@kartchain.io', desc: 'BI, reconciliation, fraud, config' },
];

export function AuthWalletModal({ isOpen, onClose, onAuthenticated, selectedChainId }: AuthWalletModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('customer@kartchain.io');
  const [password, setPassword] = useState('KartChainDemo2026!');
  const [name, setName] = useState('');
  const [regRole, setRegRole] = useState<'customer' | 'seller'>('customer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: AuthUserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
        onClose();
      } else {
        const res = await apiFetch<{ token: string; user: AuthUserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, name, role: regRole }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleWalletAuth() {
    setError(null);
    setLoading(true);
    try {
      const res = await connectAndVerifyBrowserWallet(selectedChainId);
      if (res.user) {
        onAuthenticated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function quickRoleSignIn(demoEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: 'KartChainDemo2026!' }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to KartChain Ecosystem' : 'Create Marketplace Account'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Role-based access control across Customer, Seller, Warehouse, Fleet, Support, and Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-2 border-b border-slate-100 pb-3">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              mode === 'login' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              mode === 'register' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            Register Account
          </button>
          <button
            type="button"
            onClick={handleWalletAuth}
            disabled={loading}
            className="ml-auto flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
          >
            <Wallet className="h-3.5 w-3.5" />
            Sign with EVM Wallet
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Sharma"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-role" className="block text-xs font-medium text-slate-700">
                  Account Type
                </label>
                <select
                  id="auth-role"
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value as 'customer' | 'seller')}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                >
                  <option value="customer">Customer</option>
                  <option value="seller">Merchant / Seller</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" />
            {loading ? 'Verifying Credentials...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-700">Verified Role Sandbox Accounts</span>
              <span className="font-mono text-[11px]">Pass: KartChainDemo2026!</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DEMO_ROLES.map((r) => (
                <button
                  key={r.email}
                  type="button"
                  disabled={loading}
                  onClick={() => quickRoleSignIn(r.email)}
                  className="flex flex-col items-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-blue-600 hover:bg-blue-50/40"
                >
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-900">
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-700" />
                    {r.label}
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{r.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
