import type { OrderStatus } from '../shared/commerce';

export interface ProductVariant {
  id: string;
  sku: string;
  label: string;
  priceUsd: number;
  mrpUsd: number;
  stockQty: number;
  warehouseZone: string;
  weightKg: number;
}

export interface ProductItem {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerVerified: boolean;
  commissionBps: number;
  title: string;
  slug: string;
  brand: string;
  category: string;
  description: string;
  imageUrl: string;
  illustrationKey: string | null;
  specs: Record<string, string>;
  provenanceHash: string;
  rating: number;
  reviewCount: number;
  isFeatured: boolean;
  supportedChains: number[];
  minPriceUsd: number;
  totalStock: number;
  variants: ProductVariant[];
}

export interface CartEntry {
  product: ProductItem;
  variant: ProductVariant;
  qty: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  chainId: number;
  paymentAsset: string;
  paymentAmount: number;
  subtotalUsd: number;
  discountUsd: number;
  taxUsd: number;
  shippingUsd: number;
  totalUsd: number;
  commissionUsd: number;
  sellerPayoutUsd: number;
  loyaltyEarned: number;
  status: OrderStatus;
  escrowStatus: string;
  escrowReceiptHash: string;
  txHash: string | null;
  trackingCode: string;
  deliveryProofHash: string | null;
  fraudScore: number;
  fraudLevel: string;
  shippingMethod: string;
  shippingAddress: {
    fullName?: string;
    line1?: string;
    city?: string;
    postalCode?: string;
    country?: string;
    phone?: string;
  };
  createdAt: string;
  updatedAt: string;
  items: Array<{
    id: string;
    product_id: string;
    variant_id: string;
    seller_id: string;
    title: string;
    sku: string;
    qty: number;
    unit_price_usd: number;
  }>;
  events: Array<{
    id: string;
    status: string;
    actor_role: string;
    actor_name: string;
    note: string;
    proof_hash: string | null;
    created_at: string;
  }>;
}
