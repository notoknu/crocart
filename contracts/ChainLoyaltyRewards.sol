// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/**
 * @title ChainLoyaltyRewards
 * @notice Chain-local tokenised commerce loyalty rewards with daily epoch mint caps,
 *         role-gated settlement minting, burn-on-redemption, and emergency pause.
 */
contract ChainLoyaltyRewards {
    string public constant name = "KartChain Loyalty Token";
    string public constant symbol = "KART";
    uint8 public constant decimals = 18;

    uint256 public totalSupply;
    uint256 public epochMintCap;
    uint256 public currentEpochDay;
    uint256 public currentEpochMinted;

    address public governance;
    bool public paused;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public minters;
    mapping(bytes32 => bool) public settledOrders;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event RewardMinted(address indexed buyer, uint256 amount, bytes32 indexed orderId);
    event RewardRedeemed(address indexed buyer, uint256 amount, bytes32 indexed cartHash);
    event EpochCapUpdated(uint256 newCap);
    event MinterUpdated(address indexed minter, bool active);
    event PausedStateChanged(bool paused);

    modifier onlyGovernance() {
        require(msg.sender == governance, "ONLY_GOVERNANCE");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "PAUSED");
        _;
    }

    constructor(address _governance, uint256 _epochMintCap) {
        require(_governance != address(0), "ZERO_GOV");
        governance = _governance;
        epochMintCap = _epochMintCap;
        currentEpochDay = block.timestamp / 1 days;
    }

    function setMinter(address minter, bool active) external onlyGovernance {
        minters[minter] = active;
        emit MinterUpdated(minter, active);
    }

    function setEpochCap(uint256 newCap) external onlyGovernance {
        epochMintCap = newCap;
        emit EpochCapUpdated(newCap);
    }

    function setPaused(bool _paused) external onlyGovernance {
        paused = _paused;
        emit PausedStateChanged(_paused);
    }

    function mintReward(address buyer, uint256 amount, bytes32 orderId) external whenNotPaused {
        require(minters[msg.sender], "NOT_MINTER");
        require(buyer != address(0) && amount > 0, "INVALID_MINT");
        require(!settledOrders[orderId], "ORDER_ALREADY_REWARDED");

        uint256 today = block.timestamp / 1 days;
        if (today != currentEpochDay) {
            currentEpochDay = today;
            currentEpochMinted = 0;
        }
        require(currentEpochMinted + amount <= epochMintCap, "EPOCH_CAP_EXCEEDED");

        settledOrders[orderId] = true;
        currentEpochMinted += amount;
        totalSupply += amount;
        balanceOf[buyer] += amount;

        emit Transfer(address(0), buyer, amount);
        emit RewardMinted(buyer, amount, orderId);
    }

    function redeemDiscount(uint256 amount, bytes32 cartHash) external whenNotPaused {
        require(balanceOf[msg.sender] >= amount && amount > 0, "INSUFFICIENT_KART");
        balanceOf[msg.sender] -= amount;
        totalSupply -= amount;
        emit Transfer(msg.sender, address(0), amount);
        emit RewardRedeemed(msg.sender, amount, cartHash);
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external whenNotPaused returns (bool) {
        require(balanceOf[msg.sender] >= value && to != address(0), "TRANSFER_ERR");
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
        emit Transfer(msg.sender, to, value);
        return true;
    }
}
