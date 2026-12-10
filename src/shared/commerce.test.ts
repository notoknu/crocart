import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessOrderFraudRisk,
  calculateCheckoutQuote,
  canTransitionOrderStatus,
  estimateBridgeRoute,
} from './commerce';
import { getChainById, getMainnetChains } from './chains';

test('verified mainnets cover Cronos (25), Robinhood Chain (4663), and Stable (988)', () => {
  const mainnets = getMainnetChains();
  assert.equal(mainnets.length, 3);
  assert.equal(getChainById(25)?.nativeCurrency.symbol, 'CRO');
  assert.equal(getChainById(4663)?.nativeCurrency.symbol, 'ETH');
  assert.equal(getChainById(988)?.nativeCurrency.symbol, 'USDT0');
});

test('checkout quote computes taxes, coupon discount, commission split, and asset conversion accurately', () => {
  const quote = calculateCheckoutQuote({
    items: [
      {
        productId: 'p1',
        variantId: 'v1',
        sellerId: 's1',
        title: 'Aurora ST-500 Headphones',
        category: 'Audio',
        sku: 'AUR-ST500-BLK',
        unitPriceUsd: 300,
        qty: 1,
        commissionBps: 600,
      },
    ],
    coupon: {
      code: 'LAUNCH10',
      discountType: 'PERCENT',
      value: 10,
      minOrderUsd: 100,
      maxDiscountUsd: 50,
      active: true,
    },
    shippingMethod: 'standard',
    chainId: 988,
    paymentAsset: 'USDT0-ERC20',
  });

  assert.equal(quote.subtotalUsd, 300);
  assert.equal(quote.discountUsd, 30);
  assert.equal(quote.taxUsd, 32.4); // 12% of 270
  assert.equal(quote.shippingUsd, 0); // free shipping >= $150
  assert.equal(quote.totalUsd, 302.4);
  assert.equal(quote.commissionUsd, 16.2); // 6% of 270
  assert.equal(quote.sellerPayoutUsd, 253.8); // 270 - 16.2
  assert.equal(quote.paymentAmount, 302.4);
  assert.equal(quote.estimatedGasAsset, 'USDT0');
});

test('order state machine blocks invalid transitions and allows valid fulfillment flow', () => {
  assert.equal(canTransitionOrderStatus('ESCROW_LOCKED', 'WAREHOUSE_PICKING'), true);
  assert.equal(canTransitionOrderStatus('ESCROW_LOCKED', 'COMPLETED_SETTLED'), false);
  assert.equal(canTransitionOrderStatus('DELIVERED', 'COMPLETED_SETTLED'), true);
  assert.equal(canTransitionOrderStatus('REFUNDED', 'DELIVERED'), false);
});

test('bridge estimator rejects unsupported direct native bridges and quotes verified USDT0 route', () => {
  const verified = estimateBridgeRoute({
    fromChainId: 25,
    toChainId: 988,
    fromAsset: 'USDT',
    amount: 100,
  });
  assert.equal(verified.supported, true);
  assert.ok(verified.receiveAmount > 99 && verified.receiveAmount < 100);

  const unsupported = estimateBridgeRoute({
    fromChainId: 4663,
    toChainId: 988,
    fromAsset: 'ETH',
    amount: 1,
  });
  assert.equal(unsupported.supported, false);
});

test('fraud scoring escalates high velocity burst and high value orders', () => {
  const low = assessOrderFraudRisk({ totalUsd: 120, recentOrdersLastHour: 0, isNewWallet: false });
  assert.equal(low.level, 'LOW');

  const high = assessOrderFraudRisk({ totalUsd: 3200, recentOrdersLastHour: 4, isNewWallet: true });
  assert.equal(high.level, 'HIGH');
  assert.ok(high.flags.length >= 3);
});
