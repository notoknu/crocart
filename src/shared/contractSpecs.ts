import { IntegrationStatus } from './chains';

export interface SmartContractSpec {
  id: string;
  name: string;
  fileName: string;
  purpose: string;
  securityControls: string[];
  upgradePolicy: string;
  keyFunctions: string[];
  events: string[];
  deploymentTargets: Array<{
    chainId: number;
    chainName: string;
    status: IntegrationStatus;
    address: string | null;
    notes: string;
  }>;
}

export const MARKETPLACE_CONTRACT_SPECS: SmartContractSpec[] = [
  {
    id: 'escrow',
    name: 'MultiChainMarketplaceEscrow',
    fileName: 'contracts/MultiChainMarketplaceEscrow.sol',
    purpose: 'Holds buyer native or ERC-20 payments in non-custodial escrow per order, enforces commission split, releases payout on buyer/oracle confirmation, and handles timelocked refunds.',
    securityControls: ['ReentrancyGuard', 'AccessControl (ADMIN, RELAYER, ARBITRATOR)', 'Pausable Emergency Stop', 'SafeERC20 Transfers', 'Order Idempotency Hash'],
    upgradePolicy: 'UUPS Proxy governed by 48-hour MarketplaceGovernanceTimelock; immediate pause allowed by PAUSE_GUARDIAN_ROLE.',
    keyFunctions: [
      'createEscrowNative(bytes32 orderId, address seller, uint16 commissionBps)',
      'createEscrowERC20(bytes32 orderId, address token, uint256 amount, address seller, uint16 commissionBps)',
      'confirmDeliveryAndRelease(bytes32 orderId)',
      'raiseDispute(bytes32 orderId, string reasonHash)',
      'resolveDispute(bytes32 orderId, bool refundBuyer)',
      'pause() / unpause()',
    ],
    events: ['EscrowLocked', 'EscrowReleased', 'DisputeRaised', 'DisputeResolved', 'CommissionCollected'],
    deploymentTargets: [
      { chainId: 25, chainName: 'Cronos Mainnet', status: 'pending_deployment', address: null, notes: 'Awaiting signer deployment; source & ABI verified ready.' },
      { chainId: 4663, chainName: 'Robinhood Chain Mainnet', status: 'pending_deployment', address: null, notes: 'Awaiting signer deployment; Arbitrum L2 compatible.' },
      { chainId: 988, chainName: 'Stable Mainnet', status: 'pending_deployment', address: null, notes: 'Awaiting signer deployment; USDT0 native gas & ERC-20 supported.' },
    ],
  },
  {
    id: 'loyalty',
    name: 'ChainLoyaltyRewards',
    fileName: 'contracts/ChainLoyaltyRewards.sol',
    purpose: 'Issues non-inflationary KART loyalty tokens on settled orders with daily epoch mint caps and burn-to-redeem checkout discounts.',
    securityControls: ['Epoch Mint Cap Enforcement', 'MINTER_ROLE Separation', 'Pausable Redemptions'],
    upgradePolicy: 'Immutable logic with revocable MINTER_ROLE via Governance Timelock.',
    keyFunctions: ['mintReward(address buyer, uint256 amount, bytes32 orderId)', 'redeemDiscount(uint256 amount, bytes32 cartHash)', 'setEpochCap(uint256 newCap)'],
    events: ['RewardMinted', 'RewardRedeemed', 'EpochCapUpdated'],
    deploymentTargets: [
      { chainId: 25, chainName: 'Cronos Mainnet', status: 'pending_deployment', address: null, notes: 'Ready for deployment on Cronos.' },
      { chainId: 4663, chainName: 'Robinhood Chain Mainnet', status: 'pending_deployment', address: null, notes: 'Ready for deployment on Robinhood Chain.' },
      { chainId: 988, chainName: 'Stable Mainnet', status: 'pending_deployment', address: null, notes: 'Ready for deployment on Stable Mainnet.' },
    ],
  },
  {
    id: 'provenance',
    name: 'ProductProvenanceRegistry',
    fileName: 'contracts/ProductProvenanceRegistry.sol',
    purpose: 'Anchors SKU batch hashes, serial authenticity, and warranty ownership transfers on-chain for verifiable electronics & luxury goods.',
    securityControls: ['VERIFIED_SELLER_ROLE', 'Immutable Batch Anchor', 'Owner-only Warranty Transfer'],
    upgradePolicy: 'Non-upgradeable registry to guarantee immutable provenance history.',
    keyFunctions: ['registerBatch(bytes32 skuHash, bytes32 merkleRoot, string metadataUri)', 'mintCertificate(bytes32 serialHash, address buyer)', 'transferWarranty(bytes32 serialHash, address newOwner)'],
    events: ['BatchAnchored', 'CertificateIssued', 'WarrantyTransferred'],
    deploymentTargets: [
      { chainId: 25, chainName: 'Cronos Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 4663, chainName: 'Robinhood Chain Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 988, chainName: 'Stable Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
    ],
  },
  {
    id: 'settlement',
    name: 'SellerSettlementRouter',
    fileName: 'contracts/SellerSettlementRouter.sol',
    purpose: 'Batches multi-vendor payouts, isolates tax withholding vaults, and prevents double-settlement with strict payout nonces.',
    securityControls: ['Idempotent Payout Nonce', 'ReentrancyGuard', 'SETTLEMENT_OPERATOR_ROLE', 'Allowlisted Payout Assets'],
    upgradePolicy: 'UUPS Proxy with 48-hour Timelock delay.',
    keyFunctions: ['settleBatch(SettlementItem[] items, bytes32 batchNonce)', 'withdrawPlatformTax(address asset, address treasury)'],
    events: ['SellerSettled', 'BatchCompleted', 'TaxWithheld'],
    deploymentTargets: [
      { chainId: 25, chainName: 'Cronos Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 4663, chainName: 'Robinhood Chain Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 988, chainName: 'Stable Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
    ],
  },
  {
    id: 'governance',
    name: 'MarketplaceGovernanceTimelock',
    fileName: 'contracts/MarketplaceGovernanceTimelock.sol',
    purpose: 'Enforces 48-hour minimum delay on fee/upgrade proposals while empowering a multi-sig guardian to trigger emergency pauses.',
    securityControls: ['48h Timelock Floor', 'Multi-Role Proposer/Executor Separation', 'Guardian Fast-Pause'],
    upgradePolicy: 'Immutable TimelockController core.',
    keyFunctions: ['scheduleProposal(address target, bytes calldata data, uint256 delay)', 'executeProposal(bytes32 proposalId)', 'guardianEmergencyPause(address target)'],
    events: ['ProposalScheduled', 'ProposalExecuted', 'EmergencyPauseTriggered'],
    deploymentTargets: [
      { chainId: 25, chainName: 'Cronos Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 4663, chainName: 'Robinhood Chain Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
      { chainId: 988, chainName: 'Stable Mainnet', status: 'pending_deployment', address: null, notes: 'Pending deployment.' },
    ],
  },
];
