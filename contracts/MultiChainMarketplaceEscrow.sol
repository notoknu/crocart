// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/**
 * @title MultiChainMarketplaceEscrow
 * @notice Non-custodial multi-vendor escrow supporting native gas assets (CRO on Cronos, ETH on Robinhood Chain,
 *         USDT0 on Stable) and verified ERC-20 settlement assets with split commission accounting,
 *         timelocked dispute arbitration, reentrancy protection, and guardian emergency pause.
 */
abstract contract ReentrancyGuard {
    uint256 private constant NOT_ENTERED = 1;
    uint256 private constant ENTERED = 2;
    uint256 private _status = NOT_ENTERED;

    modifier nonReentrant() {
        require(_status != ENTERED, "REENTRANCY");
        _status = ENTERED;
        _;
        _status = NOT_ENTERED;
    }
}

interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

contract MultiChainMarketplaceEscrow is ReentrancyGuard {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant ARBITRATOR_ROLE = keccak256("ARBITRATOR_ROLE");
    bytes32 public constant PAUSE_GUARDIAN_ROLE = keccak256("PAUSE_GUARDIAN_ROLE");

    uint16 public constant MAX_COMMISSION_BPS = 2000; // 20% hard cap
    uint64 public constant AUTO_RELEASE_WINDOW = 14 days;

    enum EscrowState {
        NONE,
        LOCKED,
        DISPUTED,
        RELEASED,
        REFUNDED
    }

    struct EscrowOrder {
        address buyer;
        address seller;
        address asset; // address(0) for native gas asset
        uint256 amount;
        uint16 commissionBps;
        uint64 createdAt;
        EscrowState state;
    }

    mapping(bytes32 => mapping(address => bool)) private _roles;
    mapping(bytes32 => EscrowOrder) public escrows;
    mapping(address => bool) public allowedTokens;

    address public treasury;
    address public timelockGovernance;
    bool public paused;

    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);
    event Paused(address indexed guardian);
    event Unpaused(address indexed governance);
    event TokenAllowlisted(address indexed token, bool allowed);
    event EscrowLocked(
        bytes32 indexed orderId,
        address indexed buyer,
        address indexed seller,
        address asset,
        uint256 amount,
        uint16 commissionBps
    );
    event EscrowReleased(
        bytes32 indexed orderId,
        address indexed seller,
        uint256 sellerAmount,
        uint256 commissionAmount
    );
    event DisputeRaised(bytes32 indexed orderId, address indexed raiser, string reasonHash);
    event DisputeResolved(bytes32 indexed orderId, bool refundedToBuyer, address indexed arbitrator);

    modifier onlyRole(bytes32 role) {
        require(_roles[role][msg.sender], "ACCESS_DENIED");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "CONTRACT_PAUSED");
        _;
    }

    constructor(address _treasury, address _timelockGovernance, address _pauseGuardian) {
        require(_treasury != address(0) && _timelockGovernance != address(0), "ZERO_ADDRESS");
        treasury = _treasury;
        timelockGovernance = _timelockGovernance;
        _roles[ADMIN_ROLE][_timelockGovernance] = true;
        _roles[ARBITRATOR_ROLE][_timelockGovernance] = true;
        _roles[PAUSE_GUARDIAN_ROLE][_pauseGuardian] = true;
        _roles[PAUSE_GUARDIAN_ROLE][_timelockGovernance] = true;
    }

    function hasRole(bytes32 role, address account) external view returns (bool) {
        return _roles[role][account];
    }

    function grantRole(bytes32 role, address account) external onlyRole(ADMIN_ROLE) {
        require(account != address(0), "ZERO_ADDRESS");
        _roles[role][account] = true;
        emit RoleGranted(role, account, msg.sender);
    }

    function revokeRole(bytes32 role, address account) external onlyRole(ADMIN_ROLE) {
        _roles[role][account] = false;
        emit RoleRevoked(role, account, msg.sender);
    }

    function setTokenAllowed(address token, bool allowed) external onlyRole(ADMIN_ROLE) {
        require(token != address(0), "ZERO_ADDRESS");
        allowedTokens[token] = allowed;
        emit TokenAllowlisted(token, allowed);
    }

    function pause() external onlyRole(PAUSE_GUARDIAN_ROLE) {
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyRole(ADMIN_ROLE) {
        paused = false;
        emit Unpaused(msg.sender);
    }

    function createEscrowNative(
        bytes32 orderId,
        address seller,
        uint16 commissionBps
    ) external payable whenNotPaused nonReentrant {
        require(orderId != bytes32(0) && seller != address(0), "INVALID_PARAMS");
        require(msg.value > 0, "ZERO_VALUE");
        require(commissionBps <= MAX_COMMISSION_BPS, "FEE_CAP_EXCEEDED");
        require(escrows[orderId].state == EscrowState.NONE, "DUPLICATE_ORDER_ID");

        escrows[orderId] = EscrowOrder({
            buyer: msg.sender,
            seller: seller,
            asset: address(0),
            amount: msg.value,
            commissionBps: commissionBps,
            createdAt: uint64(block.timestamp),
            state: EscrowState.LOCKED
        });

        emit EscrowLocked(orderId, msg.sender, seller, address(0), msg.value, commissionBps);
    }

    function createEscrowERC20(
        bytes32 orderId,
        address token,
        uint256 amount,
        address seller,
        uint16 commissionBps
    ) external whenNotPaused nonReentrant {
        require(orderId != bytes32(0) && seller != address(0), "INVALID_PARAMS");
        require(allowedTokens[token], "TOKEN_NOT_ALLOWED");
        require(amount > 0, "ZERO_VALUE");
        require(commissionBps <= MAX_COMMISSION_BPS, "FEE_CAP_EXCEEDED");
        require(escrows[orderId].state == EscrowState.NONE, "DUPLICATE_ORDER_ID");

        escrows[orderId] = EscrowOrder({
            buyer: msg.sender,
            seller: seller,
            asset: token,
            amount: amount,
            commissionBps: commissionBps,
            createdAt: uint64(block.timestamp),
            state: EscrowState.LOCKED
        });

        require(IERC20Minimal(token).transferFrom(msg.sender, address(this), amount), "TRANSFER_FROM_FAILED");
        emit EscrowLocked(orderId, msg.sender, seller, token, amount, commissionBps);
    }

    function confirmDeliveryAndRelease(bytes32 orderId) external whenNotPaused nonReentrant {
        EscrowOrder storage order = escrows[orderId];
        require(order.state == EscrowState.LOCKED, "INVALID_STATE");
        bool isAuthorized = msg.sender == order.buyer ||
            _roles[RELAYER_ROLE][msg.sender] ||
            (msg.sender == order.seller && block.timestamp >= order.createdAt + AUTO_RELEASE_WINDOW);
        require(isAuthorized, "UNAUTHORIZED_RELEASE");

        order.state = EscrowState.RELEASED;
        uint256 commission = (order.amount * order.commissionBps) / 10000;
        uint256 sellerAmount = order.amount - commission;

        _payout(order.asset, treasury, commission);
        _payout(order.asset, order.seller, sellerAmount);

        emit EscrowReleased(orderId, order.seller, sellerAmount, commission);
    }

    function raiseDispute(bytes32 orderId, string calldata reasonHash) external nonReentrant {
        EscrowOrder storage order = escrows[orderId];
        require(order.state == EscrowState.LOCKED, "NOT_LOCKED");
        require(msg.sender == order.buyer || msg.sender == order.seller, "NOT_PARTY");
        order.state = EscrowState.DISPUTED;
        emit DisputeRaised(orderId, msg.sender, reasonHash);
    }

    function resolveDispute(bytes32 orderId, bool refundBuyer) external onlyRole(ARBITRATOR_ROLE) nonReentrant {
        EscrowOrder storage order = escrows[orderId];
        require(order.state == EscrowState.DISPUTED, "NOT_DISPUTED");
        if (refundBuyer) {
            order.state = EscrowState.REFUNDED;
            _payout(order.asset, order.buyer, order.amount);
        } else {
            order.state = EscrowState.RELEASED;
            uint256 commission = (order.amount * order.commissionBps) / 10000;
            uint256 sellerAmount = order.amount - commission;
            _payout(order.asset, treasury, commission);
            _payout(order.asset, order.seller, sellerAmount);
            emit EscrowReleased(orderId, order.seller, sellerAmount, commission);
        }
        emit DisputeResolved(orderId, refundBuyer, msg.sender);
    }

    function _payout(address asset, address to, uint256 amount) internal {
        if (amount == 0) return;
        if (asset == address(0)) {
            (bool ok, ) = payable(to).call{value: amount}("");
            require(ok, "NATIVE_TRANSFER_FAILED");
        } else {
            require(IERC20Minimal(asset).transfer(to, amount), "ERC20_TRANSFER_FAILED");
        }
    }
}
