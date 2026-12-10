import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, signEscrowReceipt } from './security';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'kartchain.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'seller', 'warehouse', 'delivery', 'support', 'admin')),
      password_hash TEXT NOT NULL,
      wallet_address TEXT,
      loyalty_points INTEGER NOT NULL DEFAULT 0,
      loyalty_tier TEXT NOT NULL DEFAULT 'Silver',
      kyc_status TEXT NOT NULL DEFAULT 'verified',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wallet_nonces (
      nonce TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sellers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      store_name TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      commission_bps INTEGER NOT NULL DEFAULT 650,
      payout_chain_id INTEGER NOT NULL DEFAULT 988,
      payout_address TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.8,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      brand TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT NOT NULL,
      illustration_key TEXT,
      specs_json TEXT NOT NULL,
      provenance_hash TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.7,
      review_count INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      supported_chains_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (seller_id) REFERENCES sellers(id)
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      sku TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      price_usd REAL NOT NULL,
      mrp_usd REAL NOT NULL,
      stock_qty INTEGER NOT NULL,
      warehouse_zone TEXT NOT NULL,
      weight_kg REAL NOT NULL DEFAULT 1.0,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENT', 'FLAT')),
      value REAL NOT NULL,
      min_order_usd REAL NOT NULL,
      max_discount_usd REAL NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      buyer_id TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      payment_asset TEXT NOT NULL,
      payment_amount REAL NOT NULL,
      subtotal_usd REAL NOT NULL,
      discount_usd REAL NOT NULL,
      tax_usd REAL NOT NULL,
      shipping_usd REAL NOT NULL,
      total_usd REAL NOT NULL,
      commission_usd REAL NOT NULL,
      seller_payout_usd REAL NOT NULL,
      loyalty_earned INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      escrow_status TEXT NOT NULL,
      escrow_receipt_hash TEXT NOT NULL,
      tx_hash TEXT,
      shipping_method TEXT NOT NULL,
      shipping_address_json TEXT NOT NULL,
      tracking_code TEXT NOT NULL,
      delivery_proof_hash TEXT,
      fraud_score INTEGER NOT NULL DEFAULT 8,
      fraud_level TEXT NOT NULL DEFAULT 'LOW',
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (buyer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      seller_id TEXT NOT NULL,
      title TEXT NOT NULL,
      sku TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price_usd REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      status TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      note TEXT NOT NULL,
      proof_hash TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS returns_disputes (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('RETURN', 'DISPUTE')),
      reason TEXT NOT NULL,
      status TEXT NOT NULL,
      resolution_note TEXT,
      refund_amount_usd REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      verified_purchase INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wishlist (
      user_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL,
      read_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      order_id TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL,
      assignee_name TEXT,
      reply TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      asset TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      amount_usd REAL NOT NULL,
      amount_asset REAL NOT NULL,
      to_address TEXT NOT NULL,
      receipt_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      signature_valid INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      route TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rpc_validations (
      chain_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      rpc_url TEXT NOT NULL,
      expected_chain_id INTEGER NOT NULL,
      actual_chain_id INTEGER,
      block_number INTEGER,
      gas_price_gwei TEXT,
      latency_ms INTEGER NOT NULL,
      status TEXT NOT NULL,
      error_message TEXT,
      checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contract_verifications (
      id TEXT PRIMARY KEY,
      chain_id INTEGER NOT NULL,
      address TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      code_bytes INTEGER NOT NULL,
      explorer_url TEXT NOT NULL,
      checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  const existingUser = db.prepare('SELECT id FROM users LIMIT 1').get();
  if (existingUser) return;

  const now = new Date().toISOString();
  const demoPassHash = hashPassword('KartChainDemo2026!');

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, name, role, password_hash, wallet_address, loyalty_points, loyalty_tier, kyc_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const users = [
    ['u_cust_1', 'customer@kartchain.io', 'Aarav Mehta', 'customer', demoPassHash, '0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 1420, 'Gold', 'verified', now],
    ['u_sell_1', 'seller@kartchain.io', 'Aurora Precision Goods', 'seller', demoPassHash, '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE', 0, 'Merchant', 'verified', now],
    ['u_sell_2', 'studio@kartchain.io', 'Atelier Foundry', 'seller', demoPassHash, '0x28C6c06298d514Db089934071355E5743bf21d60', 0, 'Merchant', 'verified', now],
    ['u_ware_1', 'warehouse@kartchain.io', 'Priya Nair (Hub Lead)', 'warehouse', demoPassHash, null, 0, 'Staff', 'verified', now],
    ['u_deliv_1', 'delivery@kartchain.io', 'Vikram Rao (Fleet)', 'delivery', demoPassHash, null, 0, 'Staff', 'verified', now],
    ['u_supp_1', 'support@kartchain.io', 'Neha Kapoor (Support)', 'support', demoPassHash, null, 0, 'Staff', 'verified', now],
    ['u_admin_1', 'admin@kartchain.io', 'Rohan Verma (Ops Admin)', 'admin', demoPassHash, '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8', 0, 'Admin', 'verified', now],
  ];
  for (const u of users) insertUser.run(...u);

  const insertSeller = db.prepare(
    `INSERT INTO sellers (id, user_id, store_name, verified, commission_bps, payout_chain_id, payout_address, rating)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertSeller.run('sel_aurora', 'u_sell_1', 'Aurora Precision Goods', 1, 600, 988, '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE', 4.9);
  insertSeller.run('sel_atelier', 'u_sell_2', 'Atelier Foundry', 1, 650, 25, '0x28C6c06298d514Db089934071355E5743bf21d60', 4.8);
  insertSeller.run('sel_kinetix', 'u_admin_1', 'KartChain Direct Labs', 1, 500, 4663, '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8', 4.9);

  const insertProduct = db.prepare(
    `INSERT INTO products (id, seller_id, title, slug, brand, category, description, image_url, illustration_key, specs_json, provenance_hash, rating, review_count, is_featured, supported_chains_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertVariant = db.prepare(
    `INSERT INTO product_variants (id, product_id, sku, label, price_usd, mrp_usd, stock_qty, warehouse_zone, weight_kg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const catalogSeed = [
    {
      id: 'prod_headphones',
      sellerId: 'sel_aurora',
      title: 'Aurora ST-500 Reference Headphones',
      slug: 'aurora-st-500-headphones',
      brand: 'Aurora Audio',
      category: 'Audio',
      description: 'CNC-milled brushed aluminum yokes, 50mm planar magnetic drivers, and balanced braided cable with lossless USB-C DAC pass-through.',
      imageUrl: '/src/assets/images/prod_audio_headphones_1796904740491.jpg',
      illustrationKey: null,
      specs: { Driver: '50mm Planar Magnetic', Impedance: '32 Ohm', Chassis: 'Anodized Aluminum', Warranty: '24 Months On-Chain' },
      provenance: '0x9a4f8b21c3e0d712a98401f4c762e11805d902b3a41e77c9102d8e44b190f201',
      rating: 4.9,
      reviewCount: 2,
      featured: 1,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_hp_slate', sku: 'AUR-ST500-SLT', label: 'Matte Slate / Balanced 4.4mm', price: 349, mrp: 429, stock: 28, zone: 'BLR-A1' },
        { id: 'var_hp_ti', sku: 'AUR-ST500-TIT', label: 'Brushed Titanium / Studio Kit', price: 399, mrp: 479, stock: 14, zone: 'BLR-A2' },
      ],
    },
    {
      id: 'prod_watch',
      sellerId: 'sel_atelier',
      title: 'Atlas Titanium Smart Chronograph',
      slug: 'atlas-titanium-chronograph',
      brand: 'Atlas Horology',
      category: 'Wearables',
      description: 'Grade-5 titanium case, domed sapphire crystal, dual-frequency GNSS, and 14-day battery autonomy with hardware-signed tap verification.',
      imageUrl: '/src/assets/images/prod_watch_chronograph_1796904739932.jpg',
      illustrationKey: null,
      specs: { Case: '42mm Grade-5 Titanium', Crystal: 'Sapphire AR', WaterRating: '100m / 10 ATM', Battery: '14 Days' },
      provenance: '0x4c1d9032e8a7f411b2049e8d31a5f0029e73b644c118d9203a4b551c7800d912',
      rating: 4.8,
      reviewCount: 1,
      featured: 1,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_wt_slate', sku: 'ATL-CHR-WVN', label: '42mm Woven Slate Strap', price: 485, mrp: 560, stock: 19, zone: 'MUM-B4' },
        { id: 'var_wt_link', sku: 'ATL-CHR-LNK', label: '42mm Titanium Link Bracelet', price: 575, mrp: 650, stock: 9, zone: 'MUM-B4' },
      ],
    },
    {
      id: 'prod_laptop',
      sellerId: 'sel_kinetix',
      title: 'Vektor Pro 16" Workstation',
      slug: 'vektor-pro-16-workstation',
      brand: 'Vektor Computing',
      category: 'Electronics',
      description: 'Unibody anodized aluminum developer workstation with 120Hz matte Mini-LED display, 64GB unified memory, and dual Thunderbolt 5 ports.',
      imageUrl: '/src/assets/images/prod_laptop_workstation_1796904741837.jpg',
      illustrationKey: null,
      specs: { Display: '16.2" 120Hz Mini-LED', Memory: '64GB LPDDR5X', Storage: '2TB NVMe Gen5', Chassis: '1.68kg Unibody' },
      provenance: '0x71e8a204f9c2d110a5e8c331b04d9821f662a3c9e0184b772d1f904c33a1e845',
      rating: 4.9,
      reviewCount: 1,
      featured: 1,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_lt_32', sku: 'VEK-P16-32G', label: 'Space Gray / 32GB / 1TB SSD', price: 1899, mrp: 2150, stock: 11, zone: 'DEL-C1' },
        { id: 'var_lt_64', sku: 'VEK-P16-64G', label: 'Space Gray / 64GB / 2TB SSD', price: 2349, mrp: 2599, stock: 7, zone: 'DEL-C1' },
      ],
    },
    {
      id: 'prod_espresso',
      sellerId: 'sel_atelier',
      title: 'Aurora Precision Dual-Boiler Espresso',
      slug: 'aurora-precision-espresso',
      brand: 'Aurora Home',
      category: 'Home',
      description: 'PID-regulated stainless steel dual-boiler machine with rotary vane pump, walnut paddles, and real-time grouphead pressure gauge.',
      imageUrl: '/src/assets/images/prod_espresso_machine_1796904740400.jpg',
      illustrationKey: null,
      specs: { Boilers: 'Dual Stainless PID', Pump: '9-Bar Rotary Vane', Trim: 'American Walnut', Power: '1850W 220V/110V' },
      provenance: '0x18b3c442d901a7e2f85109c3b642e8901d773c41a029f58e6612b80c44d1f309',
      rating: 4.9,
      reviewCount: 1,
      featured: 1,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_esp_chr', sku: 'AUR-ESP-CHR', label: 'Matte Charcoal & Walnut', price: 1420, mrp: 1650, stock: 6, zone: 'BLR-D3' },
      ],
    },
    {
      id: 'prod_camera',
      sellerId: 'sel_aurora',
      title: 'Monolith M-Series Digital Rangefinder',
      slug: 'monolith-digital-rangefinder',
      brand: 'Monolith Optics',
      category: 'Optics',
      description: 'Full-frame 60MP BSI sensor housed in a milled magnesium body with solid brass tactile dials and optical viewfinder.',
      imageUrl: '/src/assets/images/prod_camera_rangefinder_1796904742981.jpg',
      illustrationKey: null,
      specs: { Sensor: '60MP Full-Frame BSI', Mount: 'M-Bayonet Brass', Body: 'Magnesium Alloy', Storage: '256GB Internal + SD' },
      provenance: '0x62f1a890b4c7e312d09854a1f773b290e541c802d394a11b77c209f5e881d432',
      rating: 5.0,
      reviewCount: 1,
      featured: 1,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_cam_body', sku: 'MNL-RF-BODY', label: 'Body Only (Matte Black)', price: 2890, mrp: 3100, stock: 4, zone: 'MUM-E1' },
        { id: 'var_cam_kit', sku: 'MNL-RF-35F2', label: 'With 35mm f/2 Brass Lens', price: 3490, mrp: 3850, stock: 3, zone: 'MUM-E1' },
      ],
    },
    {
      id: 'prod_vault',
      sellerId: 'sel_kinetix',
      title: 'Aegis EAL6+ Multi-Chain Cold Signer',
      slug: 'aegis-cold-signer',
      brand: 'Aegis Security',
      category: 'Hardware',
      description: 'Air-gapped EAL6+ secure element hardware wallet supporting Cronos, Robinhood Chain, and Stable clear-signing via QR and USB-C.',
      imageUrl: '',
      illustrationKey: 'hardware_wallet',
      specs: { SecureElement: 'CC EAL6+', Display: '3.2" E-Ink Touch', Connectivity: 'Air-Gapped QR + USB-C', Chains: 'Cronos · Robinhood · Stable' },
      provenance: '0x88c0d319e7a2f604b12809c5a371e490d821f603c749b22e1085a44d9120c773',
      rating: 4.8,
      reviewCount: 1,
      featured: 0,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_hw_std', sku: 'AEG-EAL6-OBS', label: 'Obsidian Anodized', price: 169, mrp: 199, stock: 64, zone: 'BLR-A1' },
        { id: 'var_hw_steel', sku: 'AEG-EAL6-PRO', label: 'Obsidian + Titanium Seed Plate', price: 229, mrp: 269, stock: 31, zone: 'BLR-A1' },
      ],
    },
    {
      id: 'prod_keyboard',
      sellerId: 'sel_kinetix',
      title: 'Keycraft 75% Gasket Mechanical Board',
      slug: 'keycraft-75-mechanical',
      brand: 'Keycraft Labs',
      category: 'Electronics',
      description: 'Machined 6063 aluminum chassis, hot-swap PCB, PBT dye-sub keycaps, and tri-mode 2.4GHz wireless.',
      imageUrl: '',
      illustrationKey: 'mechanical_keyboard',
      specs: { Layout: '75% Compact', Mount: 'Silicone Gasket', Keycaps: '1.6mm PBT', Battery: '4000mAh' },
      provenance: '0x53d7e201a9c4b812f60394e1c285d790b412a603f891c33e7042b91a55c0d618',
      rating: 4.7,
      reviewCount: 0,
      featured: 0,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_kb_tact', sku: 'KYC-75-TAC', label: 'Chalk White / Tactile Switches', price: 215, mrp: 249, stock: 42, zone: 'DEL-C2' },
        { id: 'var_kb_lin', sku: 'KYC-75-LIN', label: 'Graphite / Linear Switches', price: 215, mrp: 249, stock: 24, zone: 'DEL-C2' },
      ],
    },
    {
      id: 'prod_lamp',
      sellerId: 'sel_atelier',
      title: 'Lumen Linear Architectural Desk Lamp',
      slug: 'lumen-linear-desk-lamp',
      brand: 'Atelier Living',
      category: 'Home',
      description: 'CRI 98+ asymmetric glare-free LED bar in solid brushed aluminum with stepless capacitive rotary dimmer.',
      imageUrl: '',
      illustrationKey: 'architectural_lamp',
      specs: { CRI: '98+ Full Spectrum', Temp: '2700K–5500K', Material: 'Extruded Aluminum', Output: '1100 Lumens' },
      provenance: '0x29a4f781c0d3e512b80941a6c372e901d548b203a791c66e4012d85b99a3f721',
      rating: 4.7,
      reviewCount: 0,
      featured: 0,
      chains: [25, 988],
      variants: [
        { id: 'var_lmp_brz', sku: 'LUM-BAR-BRZ', label: 'Brushed Bronze / 60cm', price: 185, mrp: 220, stock: 18, zone: 'MUM-B2' },
      ],
    },
    {
      id: 'prod_jacket',
      sellerId: 'sel_atelier',
      title: 'Meridian 3L Technical Field Shell',
      slug: 'meridian-technical-shell',
      brand: 'Meridian Apparel',
      category: 'Apparel',
      description: 'Seam-taped 3-layer Japanese breathable membrane jacket with storm hood and NFC garment provenance tag.',
      imageUrl: '',
      illustrationKey: 'technical_apparel',
      specs: { Membrane: '3L 28,000mm Waterproof', Seams: '13mm Micro-Taped', Weight: '410g', Provenance: 'NFC + On-Chain' },
      provenance: '0x31b8c604e2a9d712f40581c9b362e701a948d302c619f55e8024a71c33b8e910',
      rating: 4.8,
      reviewCount: 0,
      featured: 0,
      chains: [25, 4663, 988],
      variants: [
        { id: 'var_jkt_m', sku: 'MRD-3L-SLT-M', label: 'Slate Charcoal / Size M', price: 320, mrp: 380, stock: 15, zone: 'BLR-F1' },
        { id: 'var_jkt_l', sku: 'MRD-3L-SLT-L', label: 'Slate Charcoal / Size L', price: 320, mrp: 380, stock: 12, zone: 'BLR-F1' },
      ],
    },
  ];

  for (const p of catalogSeed) {
    insertProduct.run(
      p.id,
      p.sellerId,
      p.title,
      p.slug,
      p.brand,
      p.category,
      p.description,
      p.imageUrl,
      p.illustrationKey,
      JSON.stringify(p.specs),
      p.provenance,
      p.rating,
      p.reviewCount,
      p.featured,
      JSON.stringify(p.chains),
      now
    );
    for (const v of p.variants) {
      insertVariant.run(v.id, p.id, v.sku, v.label, v.price, v.mrp, v.stock, v.zone, 1.2);
    }
  }

  // Coupons
  const insertCoupon = db.prepare(
    `INSERT INTO coupons (code, discount_type, value, min_order_usd, max_discount_usd, active) VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertCoupon.run('LAUNCH10', 'PERCENT', 10, 100, 150, 1);
  insertCoupon.run('STABLE25', 'FLAT', 25, 150, 25, 1);
  insertCoupon.run('CRONOS15', 'PERCENT', 15, 250, 120, 1);

  // Seed 2 realistic historical orders across Stable & Cronos so Customer/Seller/Warehouse/Delivery/Admin views are populated immediately
  const order1Receipt = signEscrowReceipt({ orderNumber: 'ORD-2026-1041', chainId: 988, totalUsd: 390.88 });
  db.prepare(
    `INSERT INTO orders (id, order_number, buyer_id, chain_id, payment_asset, payment_amount, subtotal_usd, discount_usd, tax_usd, shipping_usd, total_usd, commission_usd, seller_payout_usd, loyalty_earned, status, escrow_status, escrow_receipt_hash, tx_hash, shipping_method, shipping_address_json, tracking_code, delivery_proof_hash, fraud_score, fraud_level, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'ord_1041',
    'ORD-2026-1041',
    'u_cust_1',
    988,
    'USDT0-ERC20',
    390.88,
    349,
    0,
    41.88,
    0,
    390.88,
    20.94,
    328.06,
    195,
    'OUT_FOR_DELIVERY',
    'LOCKED',
    order1Receipt,
    null,
    'standard',
    JSON.stringify({ fullName: 'Aarav Mehta', line1: '42 Indiranagar 100ft Rd', city: 'Bengaluru', postalCode: '560038', country: 'IN', phone: '+91-98450-11223' }),
    'KC-STA-88F2A10C',
    null,
    10,
    'LOW',
    'seed-order-1041',
    new Date(Date.now() - 86400_000 * 2).toISOString(),
    new Date(Date.now() - 3600_000 * 4).toISOString()
  );

  db.prepare(
    `INSERT INTO order_items (id, order_id, product_id, variant_id, seller_id, title, sku, qty, unit_price_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('oi_1041_1', 'ord_1041', 'prod_headphones', 'var_hp_slate', 'sel_aurora', 'Aurora ST-500 Reference Headphones', 'AUR-ST500-SLT', 1, 349);

  const insertEvent = db.prepare(
    `INSERT INTO order_events (id, order_id, status, actor_role, actor_name, note, proof_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertEvent.run('ev_1', 'ord_1041', 'ESCROW_LOCKED', 'customer', 'Aarav Mehta', 'Escrow locked in USDT0 on Stable Mainnet (988).', order1Receipt, new Date(Date.now() - 86400_000 * 2).toISOString());
  insertEvent.run('ev_2', 'ord_1041', 'WAREHOUSE_PICKING', 'warehouse', 'Priya Nair (Hub Lead)', 'Picked from zone BLR-A1; serial provenance verified.', null, new Date(Date.now() - 86400_000 * 1.5).toISOString());
  insertEvent.run('ev_3', 'ord_1041', 'PACKED', 'warehouse', 'Priya Nair (Hub Lead)', 'Tamper-evident parcel sealed.', null, new Date(Date.now() - 86400_000).toISOString());
  insertEvent.run('ev_4', 'ord_1041', 'DISPATCHED', 'warehouse', 'Priya Nair (Hub Lead)', 'Handed to Bengaluru Metro Fleet.', null, new Date(Date.now() - 3600_000 * 14).toISOString());
  insertEvent.run('ev_5', 'ord_1041', 'OUT_FOR_DELIVERY', 'delivery', 'Vikram Rao (Fleet)', 'Out for final-mile delivery in Indiranagar.', null, new Date(Date.now() - 3600_000 * 4).toISOString());

  db.prepare(
    `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('led_1041_lock', 'ord_1041', 988, 'USDT0-ERC20', 'ESCROW_LOCK', 390.88, 390.88, 'ESCROW_VAULT_STABLE', order1Receipt, 'CONFIRMED', new Date(Date.now() - 86400_000 * 2).toISOString());

  // Order 2: Settled order on Cronos (25)
  const order2Receipt = signEscrowReceipt({ orderNumber: 'ORD-2026-1038', chainId: 25, totalUsd: 189.28 });
  db.prepare(
    `INSERT INTO orders (id, order_number, buyer_id, chain_id, payment_asset, payment_amount, subtotal_usd, discount_usd, tax_usd, shipping_usd, total_usd, commission_usd, seller_payout_usd, loyalty_earned, status, escrow_status, escrow_receipt_hash, tx_hash, shipping_method, shipping_address_json, tracking_code, delivery_proof_hash, fraud_score, fraud_level, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'ord_1038',
    'ORD-2026-1038',
    'u_cust_1',
    25,
    'USDC',
    189.28,
    169,
    0,
    18.59,
    0,
    189.28,
    8.45,
    160.55,
    94,
    'COMPLETED_SETTLED',
    'RELEASED',
    order2Receipt,
    null,
    'standard',
    JSON.stringify({ fullName: 'Aarav Mehta', line1: '42 Indiranagar 100ft Rd', city: 'Bengaluru', postalCode: '560038', country: 'IN', phone: '+91-98450-11223' }),
    'KC-CRO-41C90E2B',
    '0x77b4a2f19083c54d112a87b33c09d124e891a204',
    8,
    'LOW',
    'seed-order-1038',
    new Date(Date.now() - 86400_000 * 6).toISOString(),
    new Date(Date.now() - 86400_000 * 3).toISOString()
  );

  db.prepare(
    `INSERT INTO order_items (id, order_id, product_id, variant_id, seller_id, title, sku, qty, unit_price_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('oi_1038_1', 'ord_1038', 'prod_vault', 'var_hw_std', 'sel_kinetix', 'Aegis EAL6+ Multi-Chain Cold Signer', 'AEG-EAL6-OBS', 1, 169);

  insertEvent.run('ev_6', 'ord_1038', 'ESCROW_LOCKED', 'customer', 'Aarav Mehta', 'Escrow locked in USDC.e on Cronos Mainnet (25).', order2Receipt, new Date(Date.now() - 86400_000 * 6).toISOString());
  insertEvent.run('ev_7', 'ord_1038', 'DELIVERED', 'delivery', 'Vikram Rao (Fleet)', 'Delivered & signed at front desk.', '0x77b4a2f19083c54d112a87b33c09d124e891a204', new Date(Date.now() - 86400_000 * 3.5).toISOString());
  insertEvent.run('ev_8', 'ord_1038', 'COMPLETED_SETTLED', 'customer', 'Aarav Mehta', 'Buyer confirmed receipt; seller payout released.', order2Receipt, new Date(Date.now() - 86400_000 * 3).toISOString());

  db.prepare(
    `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('led_1038_lock', 'ord_1038', 25, 'USDC', 'ESCROW_LOCK', 189.28, 189.28, 'ESCROW_VAULT_CRONOS', order2Receipt, 'CONFIRMED', new Date(Date.now() - 86400_000 * 6).toISOString());
  db.prepare(
    `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('led_1038_pay', 'ord_1038', 25, 'USDC', 'SELLER_PAYOUT', 160.55, 160.55, '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8', order2Receipt, 'SETTLED', new Date(Date.now() - 86400_000 * 3).toISOString());
  db.prepare(
    `INSERT INTO ledger_entries (id, order_id, chain_id, asset, entry_type, amount_usd, amount_asset, to_address, receipt_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('led_1038_comm', 'ord_1038', 25, 'USDC', 'COMMISSION_FEE', 8.45, 8.45, 'PLATFORM_TREASURY', order2Receipt, 'SETTLED', new Date(Date.now() - 86400_000 * 3).toISOString());

  // Reviews
  const insertReview = db.prepare(
    `INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, body, verified_purchase, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertReview.run('rev_1', 'prod_headphones', 'u_cust_1', 'Aarav Mehta', 5, 'Studio-grade planar clarity', 'Zero clamping fatigue over 6-hour engineering sessions and instant provenance verification.', 1, now);
  insertReview.run('rev_2', 'prod_headphones', 'u_admin_1', 'Rohan Verma', 5, 'Brushed aluminum build is unmatched', 'Paid via Stable USDT0 with sub-second confirmation and received in 48 hours.', 1, now);
  insertReview.run('rev_3', 'prod_watch', 'u_cust_1', 'Aarav Mehta', 5, 'Sapphire bezel survived alpine trail', 'Battery still at 42% after nine days with continuous GNSS logging.', 1, now);
  insertReview.run('rev_4', 'prod_laptop', 'u_cust_1', 'Aarav Mehta', 5, 'Silent thermals under Rust compilation', 'Mini-LED matte panel has zero glare near studio windows.', 1, now);
  insertReview.run('rev_5', 'prod_espresso', 'u_supp_1', 'Neha Kapoor', 5, 'Rock-steady 93C grouphead temperature', 'Rotary pump is whisper quiet compared to vibration machines.', 1, now);
  insertReview.run('rev_6', 'prod_camera', 'u_cust_1', 'Aarav Mehta', 5, 'Tactile brass aperture precision', '60MP files hold shadow detail cleanly across golden hour scenes.', 1, now);
  insertReview.run('rev_7', 'prod_vault', 'u_cust_1', 'Aarav Mehta', 5, 'Clear-signs Cronos and Stable payloads', 'Verified EAL6+ attestation before importing seed.', 1, now);

  // Notifications & Support Ticket
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, category, read_flag, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('notif_1', 'u_cust_1', 'Order ORD-2026-1041 Out for Delivery', 'Fleet rider Vikram Rao is en route. Confirm receipt upon delivery to release escrow.', 'LOGISTICS', 0, now);
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, body, category, read_flag, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('notif_2', 'u_cust_1', '94 KART Loyalty Tokens Credited', 'Earned from settled Cronos order ORD-2026-1038.', 'LOYALTY', 0, now);

  db.prepare(
    `INSERT INTO support_tickets (id, user_id, order_id, subject, message, status, assignee_name, reply, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('tkt_101', 'u_cust_1', 'ord_1041', 'Request invoice PDF GST breakdown', 'Can I verify the GST tax split and escrow hash on ORD-2026-1041?', 'IN_PROGRESS', 'Neha Kapoor (Support)', 'Your GST breakdown (12% Audio category = $41.88) and HMAC escrow receipt are attached in Order Details.', now);

  // Platform config
  db.prepare(`INSERT INTO platform_config (key, value_json, updated_at) VALUES (?, ?, ?)`).run(
    'marketplace_settings',
    JSON.stringify({
      defaultCommissionBps: 650,
      freeShippingThresholdUsd: 150,
      escrowAutoReleaseDays: 14,
      emergencyPauseActive: false,
      activeChains: [25, 4663, 988],
    }),
    now
  );

  // Audit Log entry
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('aud_init', 'system', 'admin', 'SYSTEM_BOOTSTRAP', 'database', 'kartchain.db', JSON.stringify({ seededChains: [25, 4663, 988] }), now);
}
