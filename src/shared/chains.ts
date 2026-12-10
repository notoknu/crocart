export type ChainSlug = 'cronos' | 'robinhood' | 'stable';
export type EnvironmentTier = 'mainnet' | 'testnet';
export type IntegrationStatus = 'verified' | 'pending_deployment' | 'unsupported';

export interface VerifiedTokenAsset {
  symbol: string;
  name: string;
  isNative: boolean;
  contractAddress: string | null;
  decimals: number;
  usdPrice: number;
  verificationStatus: IntegrationStatus;
  explorerUrl: string | null;
  notes: string;
}

export interface ChainNetworkConfig {
  id: number;
  hexId: string;
  slug: ChainSlug;
  tier: EnvironmentTier;
  name: string;
  shortName: string;
  architecture: string;
  rpcUrls: string[];
  wsUrls?: string[];
  explorerUrl: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  finalityLabel: string;
  blockTimeSec: number;
  walletSupport: string[];
  bridgeSupport: string[];
  integrationStatus: IntegrationStatus;
  tokens: VerifiedTokenAsset[];
}

export interface BridgeRouteSpec {
  id: string;
  fromChainId: number;
  toChainId: number;
  fromAsset: string;
  toAsset: string;
  protocol: string;
  contractAddress: string | null;
  estimatedMinutes: number;
  feeBps: number;
  fixedFeeUsd: number;
  status: IntegrationStatus;
  notes: string;
}

export const VERIFIED_CHAINS: ChainNetworkConfig[] = [
  {
    id: 25,
    hexId: '0x19',
    slug: 'cronos',
    tier: 'mainnet',
    name: 'Cronos EVM Mainnet',
    shortName: 'Cronos',
    architecture: 'Cosmos SDK EVM (Ethermint)',
    rpcUrls: ['https://evm.cronos.org', 'https://evm.cronos.com'],
    explorerUrl: 'https://explorer.cronos.com',
    nativeCurrency: { name: 'Cronos', symbol: 'CRO', decimals: 18 },
    finalityLabel: 'Instant Tendermint (~5.5s deterministic finality)',
    blockTimeSec: 5.5,
    walletSupport: ['MetaMask', 'Crypto.com Onchain', 'Rabby', 'Coinbase Wallet', 'WalletConnect'],
    bridgeSupport: ['Cronos IBC Bridge', 'Stargate', 'deBridge DLN', 'Symbiosis'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'CRO',
        name: 'Cronos Native',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 0.145,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.cronos.com',
        notes: 'Native gas and settlement currency on Cronos Mainnet.',
      },
      {
        symbol: 'USDC',
        name: 'Bridged USDC (USDC.e)',
        isNative: false,
        contractAddress: '0xc21223249CA28397B4B6541dfFaEcC539BfF0c59',
        decimals: 6,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.cronos.com/token/0xc21223249CA28397B4B6541dfFaEcC539BfF0c59',
        notes: 'Verified via eth_getCode & symbol()/decimals() on Cronos Mainnet.',
      },
      {
        symbol: 'USDT',
        name: 'Tether USD (Cronos)',
        isNative: false,
        contractAddress: '0x66e428c3f67a68878562e79A0234c1F83c208770',
        decimals: 6,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.cronos.com/token/0x66e428c3f67a68878562e79A0234c1F83c208770',
        notes: 'Verified via eth_getCode & symbol()/decimals() on Cronos Mainnet.',
      },
      {
        symbol: 'WCRO',
        name: 'Wrapped CRO',
        isNative: false,
        contractAddress: '0x5C7F8A570d578ED84E63fdFA7b1eE72dEae1AE23',
        decimals: 18,
        usdPrice: 0.145,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.cronos.com/token/0x5C7F8A570d578ED84E63fdFA7b1eE72dEae1AE23',
        notes: 'Verified canonical WCRO ERC-20 contract on Cronos Mainnet.',
      },
    ],
  },
  {
    id: 338,
    hexId: '0x152',
    slug: 'cronos',
    tier: 'testnet',
    name: 'Cronos EVM Testnet',
    shortName: 'Cronos Testnet',
    architecture: 'Cosmos SDK EVM (Ethermint)',
    rpcUrls: ['https://evm-t3.cronos.org', 'https://evm-t3.cronos.com'],
    explorerUrl: 'https://explorer.cronos.com/testnet',
    nativeCurrency: { name: 'Test CRO', symbol: 'tCRO', decimals: 18 },
    finalityLabel: 'Instant Tendermint (~5.5s finality)',
    blockTimeSec: 5.5,
    walletSupport: ['MetaMask', 'Crypto.com Onchain', 'Rabby'],
    bridgeSupport: ['Cronos Testnet Faucet'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'tCRO',
        name: 'Testnet CRO',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 0.145,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.cronos.com/testnet',
        notes: 'Testnet native gas token.',
      },
    ],
  },
  {
    id: 4663,
    hexId: '0x1237',
    slug: 'robinhood',
    tier: 'mainnet',
    name: 'Robinhood Chain Mainnet',
    shortName: 'Robinhood Chain',
    architecture: 'Arbitrum Orbit L2 Rollup on Ethereum',
    rpcUrls: ['https://rpc.mainnet.chain.robinhood.com'],
    explorerUrl: 'https://robinhoodchain.blockscout.com',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    finalityLabel: 'Soft L2 confirmation (~0.25s), L1 Ethereum finality (~15m)',
    blockTimeSec: 0.25,
    walletSupport: ['MetaMask', 'Robinhood Wallet', 'Rabby', 'Coinbase Wallet'],
    bridgeSupport: ['Canonical L1 Rollup Bridge (0xDf87...64b3)', 'Across', 'Relay', 'Stargate'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'ETH',
        name: 'Ether (Robinhood L2)',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 3250.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://robinhoodchain.blockscout.com',
        notes: 'Native gas currency required for all transactions on Robinhood Chain.',
      },
      {
        symbol: 'USDG',
        name: 'Global Dollar (USDG)',
        isNative: false,
        contractAddress: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',
        decimals: 6,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://robinhoodchain.blockscout.com/token/0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',
        notes: 'Primary anchor stablecoin verified via eth_getCode & eth_call on Robinhood Chain.',
      },
    ],
  },
  {
    id: 46630,
    hexId: '0xb626',
    slug: 'robinhood',
    tier: 'testnet',
    name: 'Robinhood Chain Testnet',
    shortName: 'Robinhood Testnet',
    architecture: 'Arbitrum Orbit L2 Rollup',
    rpcUrls: ['https://rpc.testnet.chain.robinhood.com'],
    explorerUrl: 'https://explorer.testnet.chain.robinhood.com',
    nativeCurrency: { name: 'Test Ether', symbol: 'ETH', decimals: 18 },
    finalityLabel: 'Soft L2 confirmation (~0.25s)',
    blockTimeSec: 0.25,
    walletSupport: ['MetaMask', 'Robinhood Wallet', 'Rabby'],
    bridgeSupport: ['Sepolia Rollup Bridge'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'ETH',
        name: 'Testnet ETH',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 3250.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://explorer.testnet.chain.robinhood.com',
        notes: 'Testnet gas currency.',
      },
    ],
  },
  {
    id: 988,
    hexId: '0x3dc',
    slug: 'stable',
    tier: 'mainnet',
    name: 'Stable Mainnet',
    shortName: 'Stable',
    architecture: 'Stablechain EVM L1 (USDT0 Native Gas)',
    rpcUrls: ['https://rpc.stable.xyz'],
    wsUrls: ['wss://rpc.stable.xyz'],
    explorerUrl: 'https://stablescan.xyz',
    nativeCurrency: { name: 'USDT0 Gas', symbol: 'USDT0', decimals: 18 },
    finalityLabel: 'Sub-second BFT finality (~0.8s)',
    blockTimeSec: 0.8,
    walletSupport: ['MetaMask', 'Rabby', 'OKX Wallet', 'WalletConnect'],
    bridgeSupport: ['LayerZero USDT0 OApp (0xedab...B027)'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'USDT0',
        name: 'USDT0 Native Gas',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://stablescan.xyz',
        notes: 'Native gas currency uses 18 decimals at EVM execution layer.',
      },
      {
        symbol: 'USDT0-ERC20',
        name: 'USDT0 Omnichain Token',
        isNative: false,
        contractAddress: '0x779ded0c9e1022225f8e0630b35a9b54be713736',
        decimals: 6,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://stablescan.xyz/token/0x779ded0c9e1022225f8e0630b35a9b54be713736',
        notes: '6-decimal ERC-20 USDT0 representation verified via eth_getCode & eth_call.',
      },
    ],
  },
  {
    id: 2201,
    hexId: '0x899',
    slug: 'stable',
    tier: 'testnet',
    name: 'Stable Testnet',
    shortName: 'Stable Testnet',
    architecture: 'Stablechain EVM L1 Testnet',
    rpcUrls: ['https://rpc.testnet.stable.xyz'],
    wsUrls: ['wss://rpc.testnet.stable.xyz'],
    explorerUrl: 'https://testnet.stablescan.xyz',
    nativeCurrency: { name: 'Test USDT0', symbol: 'USDT0', decimals: 18 },
    finalityLabel: 'Sub-second BFT finality (~0.8s)',
    blockTimeSec: 0.8,
    walletSupport: ['MetaMask', 'Rabby'],
    bridgeSupport: ['LayerZero Endpoint V2 (0x3aCA...Fe32)'],
    integrationStatus: 'verified',
    tokens: [
      {
        symbol: 'USDT0',
        name: 'Testnet USDT0 Gas',
        isNative: true,
        contractAddress: null,
        decimals: 18,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://testnet.stablescan.xyz',
        notes: 'Native testnet gas token.',
      },
      {
        symbol: 'USDT0-ERC20',
        name: 'Testnet USDT0 ERC-20',
        isNative: false,
        contractAddress: '0x78Cf24370174180738C5B8E352B6D14c83a6c9A9',
        decimals: 6,
        usdPrice: 1.0,
        verificationStatus: 'verified',
        explorerUrl: 'https://testnet.stablescan.xyz/token/0x78Cf24370174180738C5B8E352B6D14c83a6c9A9',
        notes: 'Verified via eth_getCode on Stable Testnet.',
      },
    ],
  },
];

export const BRIDGE_ROUTES: BridgeRouteSpec[] = [
  {
    id: 'cronos-to-stable-usdt',
    fromChainId: 25,
    toChainId: 988,
    fromAsset: 'USDT',
    toAsset: 'USDT0',
    protocol: 'LayerZero OFT / Stargate Multi-Hop',
    contractAddress: '0xedaba024be4d87974d5aB11C6Dd586963CcCB027',
    estimatedMinutes: 3,
    feeBps: 12,
    fixedFeeUsd: 0.45,
    status: 'verified',
    notes: 'Verified USDT0 OApp endpoint on Stable Mainnet; routes Cronos USDT via LayerZero OFT.',
  },
  {
    id: 'stable-to-cronos-usdt0',
    fromChainId: 988,
    toChainId: 25,
    fromAsset: 'USDT0',
    toAsset: 'USDT',
    protocol: 'LayerZero OFT / USDT0 OApp',
    contractAddress: '0xedaba024be4d87974d5aB11C6Dd586963CcCB027',
    estimatedMinutes: 3,
    feeBps: 10,
    fixedFeeUsd: 0.35,
    status: 'verified',
    notes: 'Verified LayerZero OFT egress from Stable Mainnet (988) to Cronos Mainnet (25).',
  },
  {
    id: 'robinhood-to-cronos-usdg',
    fromChainId: 4663,
    toChainId: 25,
    fromAsset: 'USDG',
    toAsset: 'USDC',
    protocol: 'Across / Stargate Liquidity Route',
    contractAddress: null,
    estimatedMinutes: 5,
    feeBps: 18,
    fixedFeeUsd: 0.85,
    status: 'pending_deployment',
    notes: 'Requires solver liquidity quote via Ethereum L1 canonical rollup (0xDf8755334ce7A73cCF6b581C02eA649AE3E864b3).',
  },
  {
    id: 'robinhood-to-stable-eth',
    fromChainId: 4663,
    toChainId: 988,
    fromAsset: 'ETH',
    toAsset: 'USDT0',
    protocol: 'Direct Native ETH-to-USDT0 Bridge',
    contractAddress: null,
    estimatedMinutes: 0,
    feeBps: 0,
    fixedFeeUsd: 0,
    status: 'unsupported',
    notes: 'Unsupported direct bridge: ETH is not native on Stablechain. Swap ETH -> USDG on Robinhood Chain first, then route via L1.',
  },
  {
    id: 'cronos-to-robinhood-cro',
    fromChainId: 25,
    toChainId: 4663,
    fromAsset: 'CRO',
    toAsset: 'ETH',
    protocol: 'Direct Native CRO-to-ETH Bridge',
    contractAddress: null,
    estimatedMinutes: 0,
    feeBps: 0,
    fixedFeeUsd: 0,
    status: 'unsupported',
    notes: 'Unsupported native asset pairing. Use USDC.e / USDT stablecoin routing instead of native CRO.',
  },
];

export const CANONICAL_L1_CONTRACTS = [
  {
    label: 'Robinhood Chain L1 Rollup Bridge',
    chainName: 'Ethereum Mainnet (L1)',
    chainId: 1,
    address: '0xDf8755334ce7A73cCF6b581C02eA649AE3E864b3',
    explorerUrl: 'https://etherscan.io/address/0xDf8755334ce7A73cCF6b581C02eA649AE3E864b3',
    status: 'verified' as IntegrationStatus,
  },
  {
    label: 'Robinhood Chain Delayed Inbox (L1)',
    chainName: 'Ethereum Mainnet (L1)',
    chainId: 1,
    address: '0x1A07cc4BD17E0118BdB54D70990D2158AbAD7a2D',
    explorerUrl: 'https://etherscan.io/address/0x1A07cc4BD17E0118BdB54D70990D2158AbAD7a2D',
    status: 'verified' as IntegrationStatus,
  },
  {
    label: 'Stable Mainnet USDT0 OApp Bridge',
    chainName: 'Stable Mainnet (988)',
    chainId: 988,
    address: '0xedaba024be4d87974d5aB11C6Dd586963CcCB027',
    explorerUrl: 'https://stablescan.xyz/address/0xedaba024be4d87974d5aB11C6Dd586963CcCB027',
    status: 'verified' as IntegrationStatus,
  },
  {
    label: 'Stable Testnet LayerZero Endpoint V2',
    chainName: 'Stable Testnet (2201)',
    chainId: 2201,
    address: '0x3aCAAf60502791D199a5a5F0B173D78229eBFe32',
    explorerUrl: 'https://testnet.stablescan.xyz/address/0x3aCAAf60502791D199a5a5F0B173D78229eBFe32',
    status: 'verified' as IntegrationStatus,
  },
];

export function getChainById(chainId: number): ChainNetworkConfig | undefined {
  return VERIFIED_CHAINS.find((c) => c.id === chainId);
}

export function getMainnetChains(): ChainNetworkConfig[] {
  return VERIFIED_CHAINS.filter((c) => c.tier === 'mainnet');
}

export function getTokenForChain(chainId: number, symbol: string): VerifiedTokenAsset | undefined {
  const chain = getChainById(chainId);
  return chain?.tokens.find((t) => t.symbol === symbol);
}
