import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { isAddress } from 'viem';

import { db, initDatabase } from './src/server/db';
import {
  apiRateLimiter,
  generateHashId,
  generateSessionToken,
  generateTrackingCode,
  hashPassword,
  hashToken,
  signEscrowReceipt,
  verifyPassword,
  verifyWalletSignature,
  verifyWebhookSignature,
} from './src/server/security';
import {
  fetchWalletNativeBalance,
  runLiveChainAudit,
  runReconciliationReport,
} from './src/server/chainService';
import {
  assessOrderFraudRisk,
  calculateCheckoutQuote,
  canTransitionOrderStatus,
  estimateBridgeRoute,
  type CartItemInput,
  type CouponSpec,
  type OrderStatus,
  type UserRole,
} from './src/shared/commerce';
import {
  BRIDGE_ROUTES,
  CANONICAL_L1_CONTRACTS,
  VERIFIED_CHAINS,
  getChainById,
} from './src/shared/chains';
import { MARKETPLACE_CONTRACT_SPECS } from './src/shared/contractSpecs';

initDatabase();

interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  wallet_address: string | null;
  loyalty_points: number;
  loyalty_tier: string;
  kyc_status: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function logAudit(actorId: string, actorRole: string, action: string, targetType: string, targetId: string, detail: unknown) {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(generateHashId('aud'), actorId, actorRole, action, targetType, targetId, JSON.stringify(detail ?? {}), new Date().toISOString());
}

function createNotification(userId: string, title: string, body: string, category: string) {
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, category, read_flag, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(generateHashId('notif'), userId, title, body, category, new Date().toISOString());
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const raw = authHeader.slice(7).trim();
    if (raw) {
      const tokenHash = hashToken(raw);
      const row = db
        .prepare(
          `SELECT u.id, u.email, u.name, u.role, u.wallet_address, u.loyalty_points, u.loyalty_tier, u.kyc_status, s.expires_at
           FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token_hash = ?`
        )
        .get(tokenHash) as (AuthUser & { expires_at: string }) | undefined;
      if (row && new Date(row.expires_at).getTime() > Date.now()) {
        req.user = {
          id: row.id,
          email: row.email,
          name: row.name,
          role: row.role,
          wallet_address: row.wallet_address,
          loyalty_points: row.loyalty_points,
          loyalty_tier: row.loyalty_tier,
          kyc_status: row.kyc_status,
        };
      }
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Role '${req.user.role}' is not permitted for this action.` });
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRateLimiter(240, 60_000));
  app.use('/api', attachUser);

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // --- AUTHENTICATION & WALLET VERIFICATION ---
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const row = db
      .prepare('SELECT id, email, name, role, password_hash, wallet_address, loyalty_points, loyalty_tier, kyc_status FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as (AuthUser & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(tokenHash, row.id, expiresAt);

    logAudit(row.id, row.role, 'USER_LOGIN', 'user', row.id, { method: 'password' });

    res.json({
      token: rawToken,
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        walletAddress: row.wallet_address,
        loyaltyPoints: row.loyalty_points,
        loyaltyTier: row.loyalty_tier,
        kycStatus: row.kyc_status,
      },
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { email, password, name, role } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || password.length < 8 || name.trim().length < 2) {
      return res.status(400).json({ error: 'Provide a valid email, name (>=2 chars), and password (>=8 chars).' });
    }
    const allowedSelfRole: UserRole = role === 'seller' ? 'seller' : 'customer';
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'Account already exists with this email.' });
    }

    const userId = generateHashId('usr');
    const now = new Date().toISOString();
    const passHash = hashPassword(password);
    db.prepare(
      `INSERT INTO users (id, email, name, role, password_hash, wallet_address, loyalty_points, loyalty_tier, kyc_status, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, 100, 'Silver', 'verified', ?)`
    ).run(userId, cleanEmail, name.trim(), allowedSelfRole, passHash, now);

    if (allowedSelfRole === 'seller') {
      db.prepare(
        `INSERT INTO sellers (id, user_id, store_name, verified, commission_bps, payout_chain_id, payout_address, rating)
         VALUES (?, ?, ?, 1, 650, 988, ?, 4.8)`
      ).run(generateHashId('sel'), userId, `${name.trim()} Store`, '0x0000000000000000000000000000000000000000');
    }

    const { rawToken, tokenHash } = generateSessionToken();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      tokenHash,
      userId,
      new Date(Date.now() + 7 * 86400_000).toISOString()
    );
    logAudit(userId, allowedSelfRole, 'USER_REGISTER', 'user', userId, { role: allowedSelfRole });

    res.status(201).json({
      token: rawToken,
      user: {
        id: userId,
        email: cleanEmail,
        name: name.trim(),
        role: allowedSelfRole,
        walletAddress: null,
        loyaltyPoints: 100,
        loyaltyTier: 'Silver',
        kycStatus: 'verified',
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const raw = req.headers.authorization?.slice(7).trim() || '';
    if (raw) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(raw));
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const u = req.user!;
    res.json({
      user: {
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        walletAddress: u.wallet_address,
        loyaltyPoints: u.loyalty_points,
        loyaltyTier: u.loyalty_tier,
        kycStatus: u.kyc_status,
      },
    });
  });

  app.post('/api/auth/wallet/nonce', (req: Request, res: Response) => {
    const { address, chainId } = req.body ?? {};
    if (typeof address !== 'string' || !isAddress(address)) {
      return res.status(400).json({ error: 'Valid EVM wallet address is required.' });
    }
    const numChain = Number(chainId) || 25;
    if (!getChainById(numChain)) {
      return res.status(400).json({ error: 'Unsupported chain ID.' });
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    db.prepare('INSERT INTO wallet_nonces (nonce, address, chain_id, expires_at, used) VALUES (?, ?, ?, ?, 0)').run(
      nonce,
      address.toLowerCase(),
      numChain,
      expiresAt
    );
    const message = `KartChain Wallet Verification\nAddress: ${address}\nChain ID: ${numChain}\nNonce: ${nonce}\nIssued: ${new Date().toISOString()}`;
    res.json({ nonce, message });
  });

  app.post('/api/auth/wallet/verify', async (req: AuthedRequest, res: Response) => {
    const { address, message, signature, nonce } = req.body ?? {};
    if (typeof address !== 'string' || typeof message !== 'string' || typeof signature !== 'string' || typeof nonce !== 'string') {
      return res.status(400).json({ error: 'address, message, signature, and nonce are required.' });
    }
    const row = db
      .prepare('SELECT nonce, address, chain_id, expires_at, used FROM wallet_nonces WHERE nonce = ?')
      .get(nonce) as { nonce: string; address: string; chain_id: number; expires_at: string; used: number } | undefined;

    if (!row || row.used === 1 || row.address !== address.toLowerCase() || new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Invalid or expired wallet verification nonce.' });
    }

    const valid = await verifyWalletSignature({ address, message, signature });
    if (!valid) {
      return res.status(401).json({ error: 'EIP-191 wallet signature verification failed.' });
    }

    db.prepare('UPDATE wallet_nonces SET used = 1 WHERE nonce = ?').run(nonce);

    if (req.user) {
      db.prepare('UPDATE users SET wallet_address = ? WHERE id = ?').run(address, req.user.id);
      logAudit(req.user.id, req.user.role, 'WALLET_LINKED', 'user', req.user.id, { address, chainId: row.chain_id });
      return res.json({ verified: true, walletAddress: address });
    }

    // Passwordless wallet sign-in or account creation for customer
    let userRow = db
      .prepare('SELECT id, email, name, role, wallet_address, loyalty_points, loyalty_tier, kyc_status FROM users WHERE LOWER(wallet_address) = ?')
      .get(address.toLowerCase()) as AuthUser | undefined;

    if (!userRow) {
      const uid = generateHashId('usr');
      const now = new Date().toISOString();
      const short = `${address.slice(0, 6)}...${address.slice(-4)}`;
      db.prepare(
        `INSERT INTO users (id, email, name, role, password_hash, wallet_address, loyalty_points, loyalty_tier, kyc_status, created_at)
         VALUES (?, ?, ?, 'customer', ?, ?, 250, 'Silver', 'verified', ?)`
      ).run(uid, `${address.toLowerCase()}@wallet.kartchain.io`, `Wallet ${short}`, hashPassword(crypto.randomBytes(24).toString('hex')), address, now);
      userRow = db
        .prepare('SELECT id, email, name, role, wallet_address, loyalty_points, loyalty_tier, kyc_status FROM users WHERE id = ?')
        .get(uid) as unknown as AuthUser;
    }

    const { rawToken, tokenHash } = generateSessionToken();
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      tokenHash,
      userRow.id,
      new Date(Date.now() + 7 * 86400_000).toISOString()
    );
    logAudit(userRow.id, userRow.role, 'WALLET_LOGIN', 'user', userRow.id, { address, chainId: row.chain_id });

    res.json({
      verified: true,
      token: rawToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
        walletAddress: userRow.wallet_address,
        loyaltyPoints: userRow.loyalty_points,
        loyaltyTier: userRow.loyalty_tier,
        kycStatus: userRow.kyc_status,
      },
    });
  });

  // --- CATALOG, SEARCH, FILTERS & REVIEWS ---
  app.get('/api/catalog', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const chainFilter = req.query.chainId ? Number(req.query.chainId) : null;
    const minRating = req.query.minRating ? Number(req.query.minRating) : 0;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : Infinity;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'featured';

    const products = db
      .prepare(
        `SELECT p.*, s.store_name, s.verified as seller_verified, s.commission_bps, s.payout_chain_id
         FROM products p JOIN sellers s ON p.seller_id = s.id`
      )
      .all() as Array<Record<string, unknown>>;

    const variants = db.prepare('SELECT * FROM product_variants').all() as Array<Record<string, unknown>>;

    let enriched = products.map((p) => {
      const pVars = variants.filter((v) => v.product_id === p.id);
      const minPrice = pVars.length ? Math.min(...pVars.map((v) => Number(v.price_usd))) : 0;
      const totalStock = pVars.reduce((acc, v) => acc + Number(v.stock_qty), 0);
      const chains = JSON.parse(String(p.supported_chains_json || '[]')) as number[];
      return {
        id: String(p.id),
        sellerId: String(p.seller_id),
        sellerName: String(p.store_name),
        sellerVerified: Boolean(p.seller_verified),
        commissionBps: Number(p.commission_bps),
        title: String(p.title),
        slug: String(p.slug),
        brand: String(p.brand),
        category: String(p.category),
        description: String(p.description),
        imageUrl: String(p.image_url || ''),
        illustrationKey: p.illustration_key ? String(p.illustration_key) : null,
        specs: JSON.parse(String(p.specs_json || '{}')) as Record<string, string>,
        provenanceHash: String(p.provenance_hash),
        rating: Number(p.rating),
        reviewCount: Number(p.review_count),
        isFeatured: Boolean(p.is_featured),
        supportedChains: chains,
        minPriceUsd: minPrice,
        totalStock,
        variants: pVars.map((v) => ({
          id: String(v.id),
          sku: String(v.sku),
          label: String(v.label),
          priceUsd: Number(v.price_usd),
          mrpUsd: Number(v.mrp_usd),
          stockQty: Number(v.stock_qty),
          warehouseZone: String(v.warehouse_zone),
          weightKg: Number(v.weight_kg),
        })),
      };
    });

    if (q) {
      enriched = enriched.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    }
    if (category && category !== 'All') {
      enriched = enriched.filter((p) => p.category === category);
    }
    if (chainFilter) {
      enriched = enriched.filter((p) => p.supportedChains.includes(chainFilter));
    }
    if (minRating > 0) {
      enriched = enriched.filter((p) => p.rating >= minRating);
    }
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      enriched = enriched.filter((p) => p.minPriceUsd <= maxPrice);
    }

    if (sort === 'price_asc') enriched.sort((a, b) => a.minPriceUsd - b.minPriceUsd);
    else if (sort === 'price_desc') enriched.sort((a, b) => b.minPriceUsd - a.minPriceUsd);
    else if (sort === 'rating') enriched.sort((a, b) => b.rating - a.rating);
    else enriched.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));

    res.json({ products: enriched });
  });

  app.get('/api/catalog/:id/reviews', (req: Request, res: Response) => {
    const reviews = db
      .prepare('SELECT id, author_name, rating, title, body, verified_purchase, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC')
      .all(req.params.id);
    res.json({ reviews });
  });

  app.post('/api/catalog/:id/reviews', requireAuth, (req: AuthedRequest, res: Response) => {
    const { rating, title, body } = req.body ?? {};
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5 || typeof title !== 'string' || typeof body !== 'string' || !title.trim() || !body.trim()) {
      return res.status(400).json({ error: 'Valid rating (1-5), title, and review body are required.' });
    }
    const product = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const id = generateHashId('rev');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, body, verified_purchase, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, req.params.id, req.user!.id, req.user!.name, numRating, title.trim(), body.trim(), now);

    const stats = db
      .prepare('SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE product_id = ?')
      .get(req.params.id) as { avg_r: number; cnt: number };
    db.prepare('UPDATE products SET rating = ?, review_count = ? WHERE id = ?').run(
      Number(Number(stats.avg_r).toFixed(1)),
      stats.cnt,
      req.params.id
    );

    res.status(201).json({ id, rating: numRating, title: title.trim(), body: body.trim(), author_name: req.user!.name, created_at: now });
  });

  // --- WISHLIST & NOTIFICATIONS ---
  app.get('/api/wishlist', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT product_id FROM wishlist WHERE user_id = ?').all(req.user!.id) as Array<{ product_id: string }>;
    res.json({ productIds: rows.map((r) => r.product_id) });
  });

  app.post('/api/wishlist/toggle', requireAuth, (req: AuthedRequest, res: Response) => {
    const { productId } = req.body ?? {};
    if (typeof productId !== 'string') return res.status(400).json({ error: 'productId required' });
    const exists = db.prepare('SELECT 1 FROM wishlist WHERE user_id = ? AND product_id = ?').get(req.user!.id, productId);
    if (exists) {
      db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?').run(req.user!.id, productId);
      return res.json({ saved: false });
    }
    db.prepare('INSERT INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)').run(req.user!.id, productId, new Date().toISOString());
    res.json({ saved: true });
  });

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(req.user!.id);
    res.json({ notifications: rows });
  });

  app.patch('/api/notifications/read', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET read_flag = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // --- COUPONS & CHECKOUT QUOTE ---
  app.post('/api/coupons/validate', (req: Request, res: Response) => {
    const { code, subtotalUsd } = req.body ?? {};
    if (typeof code !== 'string') return res.status(400).json({ error: 'Coupon code required' });
    const row = db
      .prepare('SELECT code, discount_type, value, min_order_usd, max_discount_usd, active FROM coupons WHERE code = ?')
      .get(code.trim().toUpperCase()) as { code: string; discount_type: 'PERCENT' | 'FLAT'; value: number; min_order_usd: number; max_discount_usd: number; active: number } | undefined;
    if (!row || !row.active) return res.status(404).json({ error: 'Invalid or expired coupon code.' });
    if (Number(subtotalUsd || 0) < row.min_order_usd) {
      return res.status(400).json({ error: `Minimum order of $${row.min_order_usd} required for ${row.code}.` });
    }
    res.json({
      coupon: {
        code: row.code,
        discountType: row.discount_type,
        value: row.value,
        minOrderUsd: row.min_order_usd,
        maxDiscountUsd: row.max_discount_usd,
        active: Boolean(row.active),
      },
    });
  });

  app.post('/api/checkout/quote', (req: Request, res: Response) => {
    try {
      const { items, couponCode, shippingMethod, chainId, paymentAsset, loyaltyPointsToRedeem } = req.body ?? {};
      if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'Cart items are required.' });
      }

      const resolvedItems: CartItemInput[] = items.map((i: { variantId: string; qty: number }) => {
        const v = db
          .prepare(
            `SELECT v.id as variant_id, v.sku, v.price_usd, v.stock_qty, p.id as product_id, p.title, p.category, p.seller_id, s.commission_bps
             FROM product_variants v
             JOIN products p ON v.product_id = p.id
             JOIN sellers s ON p.seller_id = s.id
             WHERE v.id = ?`
          )
          .get(i.variantId) as Record<string, unknown> | undefined;
        if (!v) throw new Error(`SKU variant ${i.variantId} not found`);
        if (Number(v.stock_qty) < Number(i.qty)) throw new Error(`Insufficient stock for ${v.sku}`);
        return {
          productId: String(v.product_id),
          variantId: String(v.variant_id),
          sellerId: String(v.seller_id),
          title: String(v.title),
          category: String(v.category),
          sku: String(v.sku),
          unitPriceUsd: Number(v.price_usd),
          qty: Number(i.qty),
          commissionBps: Number(v.commission_bps),
        };
      });

      let coupon: CouponSpec | null = null;
      if (typeof couponCode === 'string' && couponCode.trim()) {
        const c = db
          .prepare('SELECT * FROM coupons WHERE code = ? AND active = 1')
          .get(couponCode.trim().toUpperCase()) as Record<string, unknown> | undefined;
        if (c) {
          coupon = {
            code: String(c.code),
            discountType: c.discount_type as 'PERCENT' | 'FLAT',
            value: Number(c.value),
            minOrderUsd: Number(c.min_order_usd),
            maxDiscountUsd: Number(c.max_discount_usd),
            active: Boolean(c.active),
          };
        }
      }

      const quote = calculateCheckoutQuote({
        items: resolvedItems,
        coupon,
        shippingMethod: shippingMethod === 'express' ? 'express' : 'standard',
        chainId: Number(chainId),
        paymentAsset: String(paymentAsset),
        loyaltyPointsToRedeem: Number(loyaltyPointsToRedeem || 0),
      });

      res.json({ quote });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to compute quote' });
    }
  });

  // --- CREATE ORDER (WITH IDEMPOTENCY, ATOMIC STOCK, ESCROW RECEIPT & ANTI-FRAUD) ---
  app.post('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const idempotencyKey = (req.headers['idempotency-key'] as string) || req.body?.idempotencyKey;
    if (typeof idempotencyKey === 'string' && idempotencyKey.trim()) {
      const existingIdem = db
        .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
        .get(idempotencyKey.trim()) as { response_json: string } | undefined;
      if (existingIdem) {
        return res.status(200).json(JSON.parse(existingIdem.response_json));
      }
    }

    const { items, couponCode, shippingMethod, chainId, paymentAsset, shippingAddress, loyaltyPointsToRedeem, txHash } = req.body ?? {};
    if (!Array.isArray(items) || !items.length || !shippingAddress?.fullName || !shippingAddress?.line1 || !shippingAddress?.postalCode) {
      return res.status(400).json({ error: 'Cart items and complete shipping address (fullName, line1, postalCode) are required.' });
    }

    try {
      db.exec('BEGIN IMMEDIATE;');

      const resolvedItems: CartItemInput[] = [];
      for (const item of items) {
        const v = db
          .prepare(
            `SELECT v.id as variant_id, v.sku, v.price_usd, v.stock_qty, p.id as product_id, p.title, p.category, p.seller_id, s.commission_bps
             FROM product_variants v
             JOIN products p ON v.product_id = p.id
             JOIN sellers s ON p.seller_id = s.id
             WHERE v.id = ?`
          )
          .get(item.variantId) as Record<string, unknown> | undefined;
        if (!v) throw new Error(`Variant ${item.variantId} not found`);
        const qty = Number(item.qty);
        if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid quantity');
        if (Number(v.stock_qty) < qty) throw new Error(`Insufficient inventory for ${v.sku}`);

        resolvedItems.push({
          productId: String(v.product_id),
          variantId: String(v.variant_id),
          sellerId: String(v.seller_id),
          title: String(v.title),
          category: String(v.category),
          sku: String(v.sku),
          unitPriceUsd: Number(v.price_usd),
          qty,
          commissionBps: Number(v.commission_bps),
        });
      }

      let coupon: CouponSpec | null = null;
      if (typeof couponCode === 'string' && couponCode.trim()) {
        const c = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(couponCode.trim().toUpperCase()) as Record<string, unknown> | undefined;
        if (c) {
          coupon = {
            code: String(c.code),
            discountType: c.discount_type as 'PERCENT' | 'FLAT',
            value: Number(c.value),
            minOrderUsd: Number(c.min_order_usd),
            maxDiscountUsd: Number(c.max_discount_usd),
            active: Boolean(c.active),
          };
        }
      }

      const redeemPts = Math.min(req.user!.loyalty_points, Math.max(0, Number(loyaltyPointsToRedeem || 0)));
      const quote = calculateCheckoutQuote({
        items: resolvedItems,
        coupon,
        shippingMethod: shippingMethod === 'express' ? 'express' : 'standard',
        chainId: Number(chainId),
        paymentAsset: String(paymentAsset),
        loyaltyPointsToRedeem: redeemPts,
      });

      // Decrement inventory atomically
      const decStock = db.prepare('UPDATE product_variants SET stock_qty = stock_qty - ? WHERE id = ? AND stock_qty >= ?');
      for (const item of resolvedItems) {
        const info = decStock.run(item.qty, item.variantId, item.qty);
        if (info.changes === 0) throw new Error(`Concurrent stock depletion for ${item.sku}`);
      }

      const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
      const recentCountRow = db
        .prepare('SELECT COUNT(*) as cnt FROM orders WHERE buyer_id = ? AND created_at >= ?')
        .get(req.user!.id, oneHourAgo) as { cnt: number };

      const fraud = assessOrderFraudRisk({
        totalUsd: quote.totalUsd,
        recentOrdersLastHour: recentCountRow.cnt,
        isNewWallet: !req.user!.wallet_address,
      });

      const orderId = generateHashId('ord');
      const orderNumber = `ORD-2026-${Math.floor(1050 + Math.random() * 8900)}`;
      const chain = getChainById(quote.chainId)!;
      const trackingCode = generateTrackingCode(chain.slug);
      const now = new Date().toISOString();
      const cleanTxHash = typeof txHash === 'string' && /^0x[a-fA-F0-9]{64}$/.test(txHash) ? txHash : null;

      const receiptHash = signEscrowReceipt({
        orderId,
        orderNumber,
        buyerId: req.user!.id,
        chainId: quote.chainId,
        paymentAsset: quote.paymentAsset,
        totalUsd: quote.totalUsd,
      });

      db.prepare(
        `INSERT INTO orders (id, order_number, buyer_id, chain_id, payment_asset, payment_amount, subtotal_usd, discount_usd, tax_usd, shipping_usd, total_usd, commission_usd, seller_payout_usd, loyalty_earned, status, escrow_status, escrow_receipt_hash, tx_hash, shipping_method, shipping_address_json, tracking_code, delivery_proof_hash, fraud_score, fraud_level, idempotency_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ESCROW_LOCKED', 'LOCKED', ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
      ).run(
        orderId,
        orderNumber,
        req.user!.id,
        quote.chainId,
        quote.paymentAsset,
        quote.paymentAmount,
        quote.subtotalUsd,
        quote.discountUsd,
        quote.taxUsd,
        quote.shippingUsd,
        quote.totalUsd,
        quote.commissionUsd,
        quote.sellerPayoutUsd,
        quote.loyaltyEarnedPoints,
        receiptHash,
        cleanTxHash,
        shippingMethod === 'express' ? 'express' : 'standard',
        JSON.stringify(shippingAddress),
        trackingCode,
        fraud.score,
        fraud.level,
        typeof idempotencyKey === 'string' ? idempotencyKey : null,
        now,
        now
      );

      const insertOrderItem = db.prepare(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, seller_id, title, sku, qty, unit_price_usd)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of resolvedItems) {
        insertOrderItem.run(generateHashId('oi'), orderId, item.productId, item.variantId, item.sellerId, item.title, item.sku, item.qty, item.unitPriceUsd);
      }

      db.prepare(
        `INSERT INTO order_events (id, order_id, status, actor_role, actor_name, note, proof_hash, created_at)
         VALUES (?, ?, 'ESCROW_LOCKED', ?, ?, ?, ?, ?)`
      ).run(
        generateHashId('ev'),
        orderId,
        req.user!.role,
        req.user!.name,
        `Escrow locked in ${quote.paymentAsset} on ${chain.name}.`,
        cleanTxHash || receiptHash,
        now
      );

      db.prepare(
        `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
         VALUES (?, ?, ?, ?, 'ESCROW_LOCK', ?, ?, ?, ?, 'CONFIRMED', ?)`
      ).run(
        generateHashId('led'),
        orderId,
        quote.chainId,
        quote.paymentAsset,
        quote.totalUsd,
        quote.paymentAmount,
        `ESCROW_VAULT_${chain.slug.toUpperCase()}`,
        receiptHash,
        now
      );

      if (redeemPts > 0) {
        db.prepare('UPDATE users SET loyalty_points = loyalty_points - ? WHERE id = ?').run(redeemPts, req.user!.id);
      }

      createNotification(
        req.user!.id,
        `Order ${orderNumber} Confirmed`,
        `Escrow locked (${quote.paymentAmount} ${quote.paymentAsset} on ${chain.shortName}). Tracking: ${trackingCode}.`,
        'ORDERS'
      );
      logAudit(req.user!.id, req.user!.role, 'ORDER_CREATED', 'order', orderId, {
        orderNumber,
        chainId: quote.chainId,
        totalUsd: quote.totalUsd,
        fraudLevel: fraud.level,
      });

      const responsePayload = {
        order: {
          id: orderId,
          orderNumber,
          trackingCode,
          chainId: quote.chainId,
          paymentAsset: quote.paymentAsset,
          paymentAmount: quote.paymentAmount,
          totalUsd: quote.totalUsd,
          status: 'ESCROW_LOCKED',
          escrowStatus: 'LOCKED',
          escrowReceiptHash: receiptHash,
          txHash: cleanTxHash,
          fraudScore: fraud.score,
          fraudLevel: fraud.level,
        },
      };

      if (typeof idempotencyKey === 'string' && idempotencyKey.trim()) {
        db.prepare('INSERT OR REPLACE INTO idempotency_keys (key, route, response_json, created_at) VALUES (?, ?, ?, ?)').run(
          idempotencyKey.trim(),
          '/api/orders',
          JSON.stringify(responsePayload),
          now
        );
      }

      db.exec('COMMIT;');
      res.status(201).json(responsePayload);
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Checkout failed' });
    }
  });

  // --- ORDERS LIST & LIFECYCLE TRANSITIONS ---
  app.get('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const role = req.user!.role;
    let orders: Array<Record<string, unknown>>;

    if (role === 'customer') {
      orders = db.prepare('SELECT * FROM orders WHERE buyer_id = ? ORDER BY created_at DESC').all(req.user!.id) as Array<Record<string, unknown>>;
    } else if (role === 'seller') {
      const seller = db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.user!.id) as { id: string } | undefined;
      if (!seller) return res.json({ orders: [] });
      orders = db
        .prepare(
          `SELECT DISTINCT o.* FROM orders o JOIN order_items oi ON o.id = oi.order_id WHERE oi.seller_id = ? ORDER BY o.created_at DESC`
        )
        .all(seller.id) as Array<Record<string, unknown>>;
    } else {
      // warehouse, delivery, support, admin
      orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    }

    const items = db.prepare('SELECT * FROM order_items').all() as Array<Record<string, unknown>>;
    const events = db.prepare('SELECT * FROM order_events ORDER BY created_at ASC').all() as Array<Record<string, unknown>>;
    const users = db.prepare('SELECT id, name, email FROM users').all() as Array<{ id: string; name: string; email: string }>;

    const enriched = orders.map((o) => {
      const buyer = users.find((u) => u.id === o.buyer_id);
      return {
        id: String(o.id),
        orderNumber: String(o.order_number),
        buyerId: String(o.buyer_id),
        buyerName: buyer?.name || 'Customer',
        chainId: Number(o.chain_id),
        paymentAsset: String(o.payment_asset),
        paymentAmount: Number(o.payment_amount),
        subtotalUsd: Number(o.subtotal_usd),
        discountUsd: Number(o.discount_usd),
        taxUsd: Number(o.tax_usd),
        shippingUsd: Number(o.shipping_usd),
        totalUsd: Number(o.total_usd),
        commissionUsd: Number(o.commission_usd),
        sellerPayoutUsd: Number(o.seller_payout_usd),
        loyaltyEarned: Number(o.loyalty_earned),
        status: String(o.status) as OrderStatus,
        escrowStatus: String(o.escrow_status),
        escrowReceiptHash: String(o.escrow_receipt_hash),
        txHash: o.tx_hash ? String(o.tx_hash) : null,
        trackingCode: String(o.tracking_code),
        deliveryProofHash: o.delivery_proof_hash ? String(o.delivery_proof_hash) : null,
        fraudScore: Number(o.fraud_score),
        fraudLevel: String(o.fraud_level),
        shippingMethod: String(o.shipping_method),
        shippingAddress: JSON.parse(String(o.shipping_address_json || '{}')),
        createdAt: String(o.created_at),
        updatedAt: String(o.updated_at),
        items: items.filter((i) => i.order_id === o.id),
        events: events.filter((e) => e.order_id === o.id),
      };
    });

    res.json({ orders: enriched });
  });

  app.post('/api/orders/:id/transition', requireAuth, (req: AuthedRequest, res: Response) => {
    const { nextStatus, note } = req.body ?? {};
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const currentStatus = String(order.status) as OrderStatus;
    const targetStatus = String(nextStatus) as OrderStatus;

    if (!canTransitionOrderStatus(currentStatus, targetStatus)) {
      return res.status(400).json({ error: `Cannot transition order from ${currentStatus} to ${targetStatus}.` });
    }

    // RBAC per transition
    const role = req.user!.role;
    const warehouseStages: OrderStatus[] = ['WAREHOUSE_PICKING', 'PACKED', 'DISPATCHED'];
    const deliveryStages: OrderStatus[] = ['OUT_FOR_DELIVERY', 'DELIVERED'];

    if (warehouseStages.includes(targetStatus) && !['warehouse', 'admin', 'seller'].includes(role)) {
      return res.status(403).json({ error: 'Only Warehouse, Seller, or Admin staff can advance fulfillment stages.' });
    }
    if (deliveryStages.includes(targetStatus) && !['delivery', 'admin'].includes(role)) {
      return res.status(403).json({ error: 'Only Delivery Partners or Admin can advance transit/delivery stages.' });
    }
    if (targetStatus === 'COMPLETED_SETTLED') {
      if (role === 'customer' && order.buyer_id !== req.user!.id) {
        return res.status(403).json({ error: 'Only the order buyer or Admin can confirm delivery release.' });
      }
      if (!['customer', 'admin'].includes(role)) {
        return res.status(403).json({ error: 'Only the buyer or Admin can release escrow settlement.' });
      }
    }
    if (targetStatus === 'REFUNDED' && !['support', 'admin'].includes(role)) {
      return res.status(403).json({ error: 'Only Support or Admin can authorize refunds.' });
    }

    const now = new Date().toISOString();
    let proofHash: string | null = null;
    let escrowStatus = String(order.escrow_status);

    try {
      db.exec('BEGIN IMMEDIATE;');

      if (targetStatus === 'DELIVERED') {
        proofHash = signEscrowReceipt({ orderId: String(order.id), tracking: String(order.tracking_code), deliveredAt: now, rider: req.user!.name });
        db.prepare('UPDATE orders SET delivery_proof_hash = ? WHERE id = ?').run(proofHash, String(order.id));
      }

      if (targetStatus === 'COMPLETED_SETTLED') {
        escrowStatus = 'RELEASED';
        const chainId = Number(order.chain_id);
        const asset = String(order.payment_asset);
        const sellerItem = db.prepare('SELECT seller_id FROM order_items WHERE order_id = ? LIMIT 1').get(String(order.id)) as { seller_id: string } | undefined;
        const seller = sellerItem
          ? (db.prepare('SELECT payout_address FROM sellers WHERE id = ?').get(sellerItem.seller_id) as { payout_address: string } | undefined)
          : undefined;
        const payoutAddr = seller?.payout_address || '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE';
        const payoutReceipt = signEscrowReceipt({ orderId: String(order.id), action: 'SETTLE', settledAt: now });

        db.prepare(
          `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
           VALUES (?, ?, ?, ?, 'SELLER_PAYOUT', ?, ?, ?, ?, 'SETTLED', ?)`
        ).run(
          generateHashId('led'),
          String(order.id),
          chainId,
          asset,
          Number(order.seller_payout_usd),
          Number(order.seller_payout_usd),
          payoutAddr,
          payoutReceipt,
          now
        );
        db.prepare(
          `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
           VALUES (?, ?, ?, ?, 'COMMISSION_FEE', ?, ?, 'PLATFORM_TREASURY', ?, 'SETTLED', ?)`
        ).run(
          generateHashId('led'),
          String(order.id),
          chainId,
          asset,
          Number(order.commission_usd),
          Number(order.commission_usd),
          payoutReceipt,
          now
        );
        db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(Number(order.loyalty_earned), String(order.buyer_id));
        createNotification(
          String(order.buyer_id),
          `${order.loyalty_earned} KART Loyalty Credited`,
          `Escrow settled for ${order.order_number}.`,
          'LOYALTY'
        );
      }

      if (targetStatus === 'REFUNDED') {
        escrowStatus = 'REFUNDED';
        const refundReceipt = signEscrowReceipt({ orderId: String(order.id), action: 'REFUND', refundedAt: now });
        db.prepare(
          `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
           VALUES (?, ?, ?, ?, 'BUYER_REFUND', ?, ?, ?, ?, 'REFUNDED', ?)`
        ).run(
          generateHashId('led'),
          String(order.id),
          Number(order.chain_id),
          String(order.payment_asset),
          Number(order.total_usd),
          Number(order.payment_amount),
          String(order.buyer_id),
          refundReceipt,
          now
        );
      }

      db.prepare('UPDATE orders SET status = ?, escrow_status = ?, updated_at = ? WHERE id = ?').run(
        targetStatus,
        escrowStatus,
        now,
        String(order.id)
      );

      db.prepare(
        `INSERT INTO order_events (id, order_id, status, actor_role, actor_name, note, proof_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateHashId('ev'),
        String(order.id),
        targetStatus,
        role,
        req.user!.name,
        typeof note === 'string' && note.trim() ? note.trim() : `Order moved to ${targetStatus}.`,
        proofHash,
        now
      );

      createNotification(
        String(order.buyer_id),
        `Order ${order.order_number} Update`,
        `Status changed to ${targetStatus.replaceAll('_', ' ')}.`,
        'LOGISTICS'
      );
      logAudit(req.user!.id, role, 'ORDER_TRANSITION', 'order', String(order.id), { from: currentStatus, to: targetStatus });

      db.exec('COMMIT;');
      res.json({ ok: true, status: targetStatus, escrowStatus, proofHash });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Transition failed' });
    }
  });

  app.post('/api/orders/:id/return-dispute', requireAuth, (req: AuthedRequest, res: Response) => {
    const { type, reason } = req.body ?? {};
    if (!['RETURN', 'DISPUTE'].includes(type) || typeof reason !== 'string' || reason.trim().length < 5) {
      return res.status(400).json({ error: 'Valid type (RETURN or DISPUTE) and reason (>=5 chars) required.' });
    }
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (req.user!.role === 'customer' && order.buyer_id !== req.user!.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const nextStatus: OrderStatus = type === 'RETURN' ? 'RETURN_REQUESTED' : 'DISPUTED';
    if (!canTransitionOrderStatus(String(order.status) as OrderStatus, nextStatus)) {
      return res.status(400).json({ error: `Order in status ${order.status} cannot be moved to ${nextStatus}.` });
    }

    const now = new Date().toISOString();
    const rdId = generateHashId('rd');
    db.prepare(
      `INSERT INTO returns_disputes (id, order_id, user_id, type, reason, status, resolution_note, refund_amount_usd, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`
    ).run(rdId, String(order.id), req.user!.id, type, reason.trim(), Number(order.total_usd), now);

    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, String(order.id));
    db.prepare(
      `INSERT INTO order_events (id, order_id, status, actor_role, actor_name, note, proof_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
    ).run(generateHashId('ev'), String(order.id), nextStatus, req.user!.role, req.user!.name, `${type}: ${reason.trim()}`, now);

    logAudit(req.user!.id, req.user!.role, `${type}_OPENED`, 'order', String(order.id), { reason: reason.trim() });
    res.status(201).json({ id: rdId, status: nextStatus });
  });

  // --- SELLER STUDIO ROUTES ---
  app.get('/api/seller/dashboard', requireRole('seller', 'admin'), (req: AuthedRequest, res: Response) => {
    const seller =
      req.user!.role === 'admin'
        ? (db.prepare('SELECT * FROM sellers LIMIT 1').get() as Record<string, unknown>)
        : (db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.user!.id) as Record<string, unknown> | undefined);

    if (!seller) return res.status(404).json({ error: 'Seller profile not found' });

    const products = db.prepare('SELECT * FROM products WHERE seller_id = ?').all(String(seller.id)) as Array<Record<string, unknown>>;
    const variants = db.prepare('SELECT * FROM product_variants').all() as Array<Record<string, unknown>>;
    const payouts = db
      .prepare(
        `SELECT l.*, o.order_number FROM ledger_entries l
         JOIN orders o ON l.order_id = o.id
         JOIN order_items oi ON oi.order_id = o.id
         WHERE oi.seller_id = ? AND l.entry_type = 'SELLER_PAYOUT'
         ORDER BY l.created_at DESC`
      )
      .all(String(seller.id));

    res.json({
      seller,
      products: products.map((p) => ({
        ...p,
        variants: variants.filter((v) => v.product_id === p.id),
      })),
      payouts,
    });
  });

  app.post('/api/seller/products', requireRole('seller', 'admin'), (req: AuthedRequest, res: Response) => {
    const { title, brand, category, description, sku, variantLabel, priceUsd, stockQty, warehouseZone } = req.body ?? {};
    if (!title || !brand || !category || !sku || Number(priceUsd) <= 0 || Number(stockQty) < 0) {
      return res.status(400).json({ error: 'Valid title, brand, category, SKU, price, and stock are required.' });
    }
    const seller =
      (db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.user!.id) as { id: string } | undefined) ||
      (db.prepare('SELECT id FROM sellers LIMIT 1').get() as { id: string });

    const pid = generateHashId('prod');
    const vid = generateHashId('var');
    const slug = `${String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${pid.slice(-4)}`;
    const now = new Date().toISOString();
    const provHash = '0x' + crypto.createHash('sha256').update(`${sku}:${now}`).digest('hex');

    db.prepare(
      `INSERT INTO products (id, seller_id, title, slug, brand, category, description, image_url, illustration_key, specs_json, provenance_hash, rating, review_count, is_featured, supported_chains_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', 'hardware_wallet', ?, ?, 4.8, 0, 0, '[25,4663,988]', ?)`
    ).run(
      pid,
      seller.id,
      String(title).trim(),
      slug,
      String(brand).trim(),
      String(category),
      String(description || 'Verified multi-vendor product listing with on-chain provenance.').trim(),
      JSON.stringify({ SKU: String(sku), Warranty: '12 Months', Provenance: 'Verified Hash' }),
      provHash,
      now
    );

    db.prepare(
      `INSERT INTO product_variants (id, product_id, sku, label, price_usd, mrp_usd, stock_qty, warehouse_zone, weight_kg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1.0)`
    ).run(
      vid,
      pid,
      String(sku).trim().toUpperCase(),
      String(variantLabel || 'Standard Edition'),
      Number(priceUsd),
      Math.round(Number(priceUsd) * 1.15),
      Number(stockQty),
      String(warehouseZone || 'BLR-A1')
    );

    logAudit(req.user!.id, req.user!.role, 'PRODUCT_CREATED', 'product', pid, { sku, priceUsd });
    res.status(201).json({ productId: pid, variantId: vid, provenanceHash: provHash });
  });

  app.patch('/api/seller/variants/:id/stock', requireRole('seller', 'warehouse', 'admin'), (req: AuthedRequest, res: Response) => {
    const { stockQty, priceUsd } = req.body ?? {};
    const existing = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Variant not found' });

    const newStock = stockQty !== undefined ? Math.max(0, Math.floor(Number(stockQty))) : Number(existing.stock_qty);
    const newPrice = priceUsd !== undefined && Number(priceUsd) > 0 ? Number(priceUsd) : Number(existing.price_usd);

    db.prepare('UPDATE product_variants SET stock_qty = ?, price_usd = ? WHERE id = ?').run(newStock, newPrice, req.params.id);
    logAudit(req.user!.id, req.user!.role, 'INVENTORY_SYNC', 'variant', req.params.id, { stockQty: newStock, priceUsd: newPrice });
    res.json({ ok: true, stockQty: newStock, priceUsd: newPrice });
  });

  // --- SUPPORT TICKETS & DISPUTES ---
  app.get('/api/support/tickets', requireAuth, (req: AuthedRequest, res: Response) => {
    const tickets = ['support', 'admin'].includes(req.user!.role)
      ? db.prepare('SELECT t.*, u.name as user_name, u.email as user_email FROM support_tickets t JOIN users u ON t.user_id = u.id ORDER BY t.created_at DESC').all()
      : db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').all(req.user!.id);

    const disputes = ['support', 'admin'].includes(req.user!.role)
      ? db.prepare('SELECT rd.*, o.order_number, o.chain_id, o.payment_asset FROM returns_disputes rd JOIN orders o ON rd.order_id = o.id ORDER BY rd.created_at DESC').all()
      : db.prepare('SELECT rd.*, o.order_number FROM returns_disputes rd JOIN orders o ON rd.order_id = o.id WHERE rd.user_id = ? ORDER BY rd.created_at DESC').all(req.user!.id);

    res.json({ tickets, disputes });
  });

  app.post('/api/support/tickets', requireAuth, (req: AuthedRequest, res: Response) => {
    const { subject, message, orderId } = req.body ?? {};
    if (typeof subject !== 'string' || typeof message !== 'string' || subject.trim().length < 3 || message.trim().length < 5) {
      return res.status(400).json({ error: 'Subject and detailed message are required.' });
    }
    const id = generateHashId('tkt');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO support_tickets (id, user_id, order_id, subject, message, status, assignee_name, reply, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', 'Support Queue', NULL, ?)`
    ).run(id, req.user!.id, orderId || null, subject.trim(), message.trim(), now);
    res.status(201).json({ id, status: 'OPEN', created_at: now });
  });

  app.patch('/api/support/tickets/:id', requireRole('support', 'admin'), (req: AuthedRequest, res: Response) => {
    const { reply, status } = req.body ?? {};
    if (typeof reply !== 'string' || !reply.trim()) {
      return res.status(400).json({ error: 'Reply text is required.' });
    }
    const nextStatus = status === 'RESOLVED' ? 'RESOLVED' : 'IN_PROGRESS';
    db.prepare('UPDATE support_tickets SET reply = ?, status = ?, assignee_name = ? WHERE id = ?').run(
      reply.trim(),
      nextStatus,
      req.user!.name,
      req.params.id
    );
    logAudit(req.user!.id, req.user!.role, 'TICKET_UPDATED', 'ticket', req.params.id, { status: nextStatus });
    res.json({ ok: true, status: nextStatus });
  });

  app.post('/api/support/disputes/:id/resolve', requireRole('support', 'admin'), (req: AuthedRequest, res: Response) => {
    const { action, note } = req.body ?? {}; // 'REFUND_BUYER' | 'RELEASE_SELLER'
    const rd = db.prepare('SELECT * FROM returns_disputes WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!rd) return res.status(404).json({ error: 'Return/Dispute record not found.' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(String(rd.order_id)) as Record<string, unknown> | undefined;
    if (!order) return res.status(404).json({ error: 'Associated order not found.' });

    const now = new Date().toISOString();
    const refundBuyer = action === 'REFUND_BUYER';
    const nextOrderStatus: OrderStatus = refundBuyer ? 'REFUNDED' : 'COMPLETED_SETTLED';

    db.prepare('UPDATE returns_disputes SET status = ?, resolution_note = ? WHERE id = ?').run(
      'RESOLVED',
      String(note || (refundBuyer ? 'Refunded to buyer' : 'Released to seller')),
      String(rd.id)
    );
    db.prepare('UPDATE orders SET status = ?, escrow_status = ?, updated_at = ? WHERE id = ?').run(
      nextOrderStatus,
      refundBuyer ? 'REFUNDED' : 'RELEASED',
      now,
      String(order.id)
    );
    db.prepare(
      `INSERT INTO order_events (id, order_id, status, actor_role, actor_name, note, proof_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateHashId('ev'),
      String(order.id),
      nextOrderStatus,
      req.user!.role,
      req.user!.name,
      `Arbitration resolved: ${note || nextOrderStatus}`,
      signEscrowReceipt({ disputeId: String(rd.id), action, resolvedAt: now }),
      now
    );

    logAudit(req.user!.id, req.user!.role, 'DISPUTE_RESOLVED', 'dispute', String(rd.id), { action, orderId: String(order.id) });
    res.json({ ok: true, orderStatus: nextOrderStatus });
  });

  // --- THREE-CHAIN VALIDATION, GAS ESTIMATE, BALANCE & BRIDGE ROUTES ---
  app.get('/api/chains/status', async (_req, res) => {
    let rpcs = db.prepare('SELECT * FROM rpc_validations ORDER BY chain_id ASC').all() as Array<Record<string, unknown>>;
    let contracts = db.prepare('SELECT * FROM contract_verifications ORDER BY chain_id ASC').all() as Array<Record<string, unknown>>;

    if (rpcs.length === 0) {
      const live = await runLiveChainAudit();
      return res.json({
        chains: VERIFIED_CHAINS,
        rpcs: live.rpcs,
        contracts: live.contracts,
        bridgeRoutes: BRIDGE_ROUTES,
        canonicalL1: CANONICAL_L1_CONTRACTS,
        marketplaceContracts: MARKETPLACE_CONTRACT_SPECS,
      });
    }

    res.json({
      chains: VERIFIED_CHAINS,
      rpcs: rpcs.map((r) => ({
        chainId: r.chain_id,
        name: r.name,
        rpcUrl: r.rpc_url,
        expectedChainId: r.expected_chain_id,
        actualChainId: r.actual_chain_id,
        blockNumber: r.block_number,
        gasPriceGwei: r.gas_price_gwei,
        latencyMs: r.latency_ms,
        status: r.status,
        errorMessage: r.error_message,
        checkedAt: r.checked_at,
      })),
      contracts: contracts.map((c) => ({
        id: c.id,
        chainId: c.chain_id,
        address: c.address,
        label: c.label,
        category: c.category,
        status: c.status,
        codeBytes: c.code_bytes,
        explorerUrl: c.explorer_url,
        checkedAt: c.checked_at,
      })),
      bridgeRoutes: BRIDGE_ROUTES,
      canonicalL1: CANONICAL_L1_CONTRACTS,
      marketplaceContracts: MARKETPLACE_CONTRACT_SPECS,
    });
  });

  app.post('/api/chains/audit', async (_req, res) => {
    const live = await runLiveChainAudit();
    res.json({
      ...live,
      bridgeRoutes: BRIDGE_ROUTES,
      marketplaceContracts: MARKETPLACE_CONTRACT_SPECS,
    });
  });

  app.get('/api/chains/balance', async (req: Request, res: Response) => {
    const chainId = Number(req.query.chainId);
    const address = String(req.query.address || '');
    if (!isAddress(address)) return res.status(400).json({ error: 'Invalid wallet address' });
    try {
      const bal = await fetchWalletNativeBalance(chainId, address);
      res.json(bal);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Balance lookup failed' });
    }
  });

  app.post('/api/chains/bridge-quote', (req: Request, res: Response) => {
    const { fromChainId, toChainId, fromAsset, amount } = req.body ?? {};
    const quote = estimateBridgeRoute({
      fromChainId: Number(fromChainId),
      toChainId: Number(toChainId),
      fromAsset: String(fromAsset),
      amount: Number(amount),
    });
    res.json(quote);
  });

  // --- ADMIN BI, RECONCILIATION, AUDIT & CONFIG ---
  app.get('/api/admin/overview', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    const users = db.prepare('SELECT id, email, name, role, wallet_address, loyalty_points, kyc_status, created_at FROM users').all();
    const sellers = db.prepare('SELECT * FROM sellers').all();
    const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40').all();
    const webhookEvents = db.prepare('SELECT * FROM webhook_events ORDER BY created_at DESC LIMIT 20').all();
    const ledgerEntries = db.prepare('SELECT * FROM ledger_entries ORDER BY created_at DESC LIMIT 40').all();
    const configRow = db.prepare("SELECT value_json FROM platform_config WHERE key = 'marketplace_settings'").get() as { value_json: string } | undefined;

    const gmvTotalUsd = orders.reduce((acc, o) => acc + Number(o.total_usd), 0);
    const commissionTotalUsd = orders.reduce((acc, o) => acc + Number(o.commission_usd), 0);
    const chainBreakdown = [25, 4663, 988].map((cid) => {
      const chainOrders = orders.filter((o) => Number(o.chain_id) === cid);
      const chain = getChainById(cid)!;
      return {
        chainId: cid,
        name: chain.shortName,
        orderCount: chainOrders.length,
        volumeUsd: Number(chainOrders.reduce((a, o) => a + Number(o.total_usd), 0).toFixed(2)),
      };
    });

    const reconciliation = runReconciliationReport();

    res.json({
      kpis: {
        gmvTotalUsd: Number(gmvTotalUsd.toFixed(2)),
        commissionTotalUsd: Number(commissionTotalUsd.toFixed(2)),
        totalOrders: orders.length,
        activeDisputes: orders.filter((o) => o.status === 'DISPUTED' || o.status === 'RETURN_REQUESTED').length,
        flaggedFraudOrders: orders.filter((o) => Number(o.fraud_score) >= 30).length,
      },
      chainBreakdown,
      reconciliation,
      users,
      sellers,
      auditLogs,
      webhookEvents,
      ledgerEntries,
      config: configRow ? JSON.parse(configRow.value_json) : {},
    });
  });

  app.patch('/api/admin/config', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const current = db.prepare("SELECT value_json FROM platform_config WHERE key = 'marketplace_settings'").get() as { value_json: string } | undefined;
    const merged = { ...(current ? JSON.parse(current.value_json) : {}), ...(req.body ?? {}) };
    const now = new Date().toISOString();
    db.prepare("INSERT OR REPLACE INTO platform_config (key, value_json, updated_at) VALUES ('marketplace_settings', ?, ?)").run(
      JSON.stringify(merged),
      now
    );
    logAudit(req.user!.id, 'admin', 'PLATFORM_CONFIG_UPDATED', 'config', 'marketplace_settings', merged);
    res.json({ config: merged });
  });

  // Relayer Webhook Endpoint (HMAC-SHA256 verified)
  app.post('/api/webhooks/relayer', (req: Request, res: Response) => {
    const raw = JSON.stringify(req.body ?? {});
    const sig = req.headers['x-kartchain-signature'] as string | undefined;
    const valid = verifyWebhookSignature(raw, sig);
    const payloadHash = '0x' + crypto.createHash('sha256').update(raw).digest('hex');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO webhook_events (id, source, event_type, payload_hash, signature_valid, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateHashId('wh'),
      String(req.body?.source || 'relayer'),
      String(req.body?.eventType || 'unknown'),
      payloadHash,
      valid ? 1 : 0,
      valid ? 'PROCESSED' : 'REJECTED_INVALID_HMAC',
      now
    );
    if (!valid) {
      return res.status(401).json({ error: 'Invalid webhook HMAC signature' });
    }
    res.json({ received: true, payloadHash });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('KartChain server listening on http://localhost:3000');
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
