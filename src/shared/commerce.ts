import { BRIDGE_ROUTES, BridgeRouteSpec, getChainById, getTokenForChain } from './chains';

export type UserRole = 'customer' | 'seller' | 'warehouse' | 'delivery' | 'support' | 'admin';

export type OrderStatus =
  | 'PENDING_ESCROW'
  | 'ESCROW_LOCKED'
  | 'WAREHOUSE_PICKING'
  | 'PACKED'
  | 'DISPATCHED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'COMPLETED_SETTLED'
  | 'RETURN_REQUESTED'
  | 'RETURN_APPROVED'
  | 'REFUNDED'
  | 'DISPUTED';

export interface CartItemInput {
  productId: string;
  variantId: string;
  sellerId: string;
  title: string;
  category: string;
  sku: string;
  unitPriceUsd: number;
  qty: number;
  commissionBps?: number;
}

export interface CouponSpec {
  code: string;
  discountType: 'PERCENT' | 'FLAT';
  value: number;
  minOrderUsd: number;
  maxDiscountUsd: number;
  active: boolean;
}

export interface CheckoutQuote {
  subtotalUsd: number;
  discountUsd: number;
  taxUsd: number;
  shippingUsd: number;
  totalUsd: number;
  commissionUsd: number;
  sellerPayoutUsd: number;
  loyaltyEarnedPoints: number;
  paymentAsset: string;
  paymentAmount: number;
  chainId: number;
  estimatedGasAsset: string;
  estimatedGasFeeNative: string;
  estimatedGasFeeUsd: number;
}

export const CATEGORY_TAX_RATE: Record<string, number> = {
  Electronics: 0.12,
  Audio: 0.12,
  Wearables: 0.12,
  Optics: 0.12,
  Home: 0.08,
  Hardware: 0.10,
  Apparel: 0.05,
};

export function roundCents(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateCheckoutQuote(params: {
  items: CartItemInput[];
  coupon?: CouponSpec | null;
  shippingMethod: 'standard' | 'express';
  chainId: number;
  paymentAsset: string;
  loyaltyPointsToRedeem?: number;
}): CheckoutQuote {
  const { items, coupon, shippingMethod, chainId, paymentAsset, loyaltyPointsToRedeem = 0 } = params;
  if (!items.length) {
    throw new Error('Cart is empty');
  }

  let subtotalUsd = 0;
  let weightedTax = 0;
  let commissionUsd = 0;

  for (const item of items) {
    if (item.qty <= 0 || !Number.isInteger(item.qty)) {
      throw new Error(`Invalid quantity for SKU ${item.sku}`);
    }
    const lineTotal = item.unitPriceUsd * item.qty;
    subtotalUsd += lineTotal;
    const taxRate = CATEGORY_TAX_RATE[item.category] ?? 0.08;
    weightedTax += lineTotal * taxRate;
    const commBps = item.commissionBps ?? 650; // default 6.5% marketplace commission
    commissionUsd += lineTotal * (commBps / 10000);
  }

  subtotalUsd = roundCents(subtotalUsd);

  let discountUsd = 0;
  if (coupon && coupon.active && subtotalUsd >= coupon.minOrderUsd) {
    if (coupon.discountType === 'PERCENT') {
      discountUsd = Math.min((subtotalUsd * coupon.value) / 100, coupon.maxDiscountUsd);
    } else {
      discountUsd = Math.min(coupon.value, coupon.maxDiscountUsd);
    }
  }
  const loyaltyDiscount = Math.min(Math.max(0, loyaltyPointsToRedeem) * 0.05, subtotalUsd * 0.15);
  discountUsd = roundCents(Math.min(subtotalUsd, discountUsd + loyaltyDiscount));

  const discountRatio = subtotalUsd > 0 ? (subtotalUsd - discountUsd) / subtotalUsd : 1;
  const taxUsd = roundCents(weightedTax * discountRatio);
  const shippingUsd =
    shippingMethod === 'express' ? 14.0 : subtotalUsd >= 150 ? 0 : 7.5;

  const totalUsd = roundCents(Math.max(0.01, subtotalUsd - discountUsd + taxUsd + shippingUsd));
  commissionUsd = roundCents(commissionUsd * discountRatio);
  const sellerPayoutUsd = roundCents(Math.max(0, subtotalUsd - discountUsd - commissionUsd));

  const chain = getChainById(chainId);
  if (!chain) {
    throw new Error(`Unsupported chain ID: ${chainId}`);
  }
  const token = getTokenForChain(chainId, paymentAsset);
  if (!token) {
    throw new Error(`Asset ${paymentAsset} is not verified on ${chain.name}`);
  }

  const paymentAmount = Number((totalUsd / token.usdPrice).toFixed(token.decimals >= 18 ? 6 : 2));

  // Chain-specific realistic gas cost baselines
  let estimatedGasFeeNative = '0.0004';
  let estimatedGasFeeUsd = 0.02;
  if (chain.slug === 'cronos') {
    estimatedGasFeeNative = '0.18';
    estimatedGasFeeUsd = roundCents(0.18 * 0.145);
  } else if (chain.slug === 'robinhood') {
    estimatedGasFeeNative = '0.000024';
    estimatedGasFeeUsd = roundCents(0.000024 * 3250);
  } else if (chain.slug === 'stable') {
    estimatedGasFeeNative = '0.012';
    estimatedGasFeeUsd = 0.01;
  }

  const loyaltyEarnedPoints = Math.floor(totalUsd * 0.5); // 0.5 KART loyalty tokens per $1 spent

  return {
    subtotalUsd,
    discountUsd,
    taxUsd,
    shippingUsd,
    totalUsd,
    commissionUsd,
    sellerPayoutUsd,
    loyaltyEarnedPoints,
    paymentAsset,
    paymentAmount,
    chainId,
    estimatedGasAsset: chain.nativeCurrency.symbol,
    estimatedGasFeeNative,
    estimatedGasFeeUsd,
  };
}

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_ESCROW: ['ESCROW_LOCKED', 'DISPUTED'],
  ESCROW_LOCKED: ['WAREHOUSE_PICKING', 'RETURN_REQUESTED', 'DISPUTED'],
  WAREHOUSE_PICKING: ['PACKED', 'DISPUTED'],
  PACKED: ['DISPATCHED', 'DISPUTED'],
  DISPATCHED: ['OUT_FOR_DELIVERY', 'DISPUTED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DISPUTED'],
  DELIVERED: ['COMPLETED_SETTLED', 'RETURN_REQUESTED', 'DISPUTED'],
  COMPLETED_SETTLED: ['RETURN_REQUESTED', 'DISPUTED'],
  RETURN_REQUESTED: ['RETURN_APPROVED', 'DISPUTED'],
  RETURN_APPROVED: ['REFUNDED'],
  REFUNDED: [],
  DISPUTED: ['REFUNDED', 'COMPLETED_SETTLED'],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function estimateBridgeRoute(params: {
  fromChainId: number;
  toChainId: number;
  fromAsset: string;
  amount: number;
}): {
  route: BridgeRouteSpec | null;
  supported: boolean;
  feeUsd: number;
  receiveAmount: number;
  reason: string;
} {
  const { fromChainId, toChainId, fromAsset, amount } = params;
  if (amount <= 0) {
    return { route: null, supported: false, feeUsd: 0, receiveAmount: 0, reason: 'Amount must be greater than 0.' };
  }
  if (fromChainId === toChainId) {
    return {
      route: null,
      supported: false,
      feeUsd: 0,
      receiveAmount: amount,
      reason: 'Source and destination chains must differ for cross-chain bridging.',
    };
  }

  const route = BRIDGE_ROUTES.find(
    (r) => r.fromChainId === fromChainId && r.toChainId === toChainId && r.fromAsset === fromAsset
  );

  if (!route) {
    return {
      route: null,
      supported: false,
      feeUsd: 0,
      receiveAmount: 0,
      reason: `No verified bridge route exists for ${fromAsset} from chain ${fromChainId} to ${toChainId}. Assets are never assumed interchangeable across chains.`,
    };
  }

  if (route.status === 'unsupported') {
    return {
      route,
      supported: false,
      feeUsd: 0,
      receiveAmount: 0,
      reason: route.notes,
    };
  }

  const fromToken = getTokenForChain(fromChainId, fromAsset);
  const usdValue = amount * (fromToken?.usdPrice ?? 1);
  const feeUsd = roundCents((usdValue * route.feeBps) / 10000 + route.fixedFeeUsd);
  const toToken = getTokenForChain(toChainId, route.toAsset);
  const netUsd = Math.max(0, usdValue - feeUsd);
  const receiveAmount = Number((netUsd / (toToken?.usdPrice ?? 1)).toFixed(4));

  return {
    route,
    supported: true,
    feeUsd,
    receiveAmount,
    reason: route.notes,
  };
}

export function assessOrderFraudRisk(params: {
  totalUsd: number;
  recentOrdersLastHour: number;
  isNewWallet: boolean;
  shippingCountryMatches?: boolean;
}): { score: number; level: 'LOW' | 'MEDIUM' | 'HIGH'; flags: string[] } {
  let score = 8;
  const flags: string[] = [];
  if (params.totalUsd > 2500) {
    score += 28;
    flags.push('High-value escrow order (> $2,500)');
  }
  if (params.recentOrdersLastHour >= 3) {
    score += 35;
    flags.push(`Velocity burst (${params.recentOrdersLastHour} orders in 60m)`);
  }
  if (params.isNewWallet) {
    score += 15;
    flags.push('Unlinked or freshly connected wallet');
  }
  if (params.shippingCountryMatches === false) {
    score += 20;
    flags.push('Geo-mismatch alert');
  }
  const bounded = Math.min(100, score);
  const level = bounded >= 60 ? 'HIGH' : bounded >= 30 ? 'MEDIUM' : 'LOW';
  return { score: bounded, level, flags };
}
