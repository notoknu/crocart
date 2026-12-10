// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

interface IERC20Settlement {
    function transfer(address to, uint256 value) external returns (bool);
}

/**
 * @title SellerSettlementRouter
 * @notice Multi-vendor batch settlement router with idempotent batch nonces and tax withholding.
 */
contract SellerSettlementRouter {
    struct SettlementItem {
        address seller;
        address asset; // address(0) = native gas currency
        uint256 netPayout;
        uint256 taxWithheld;
    }

    address public operator;
    address public taxVault;
    bool public paused;
    mapping(bytes32 => bool) public executedBatches;
    mapping(address => mapping(address => uint256)) public taxBalances;

    event SellerSettled(bytes32 indexed batchNonce, address indexed seller, address indexed asset, uint256 netPayout, uint256 taxWithheld);
    event BatchCompleted(bytes32 indexed batchNonce, uint256 itemCount);
    event TaxWithheldWithdrawn(address indexed asset, address indexed to, uint256 amount);

    modifier onlyOperator() {
        require(msg.sender == operator, "ONLY_OPERATOR");
        _;
    }

    constructor(address _operator, address _taxVault) {
        require(_operator != address(0) && _taxVault != address(0), "ZERO_ADDR");
        operator = _operator;
        taxVault = _taxVault;
    }

    receive() external payable {}

    function setPaused(bool _paused) external onlyOperator {
        paused = _paused;
    }

    function settleBatch(SettlementItem[] calldata items, bytes32 batchNonce) external onlyOperator {
        require(!paused, "PAUSED");
        require(!executedBatches[batchNonce], "BATCH_ALREADY_SETTLED");
        executedBatches[batchNonce] = true;

        for (uint256 i = 0; i < items.length; i++) {
            SettlementItem calldata item = items[i];
            require(item.seller != address(0) && item.netPayout > 0, "INVALID_ITEM");
            taxBalances[item.asset][taxVault] += item.taxWithheld;

            if (item.asset == address(0)) {
                (bool ok, ) = payable(item.seller).call{value: item.netPayout}("");
                require(ok, "NATIVE_SETTLEMENT_FAILED");
            } else {
                require(IERC20Settlement(item.asset).transfer(item.seller, item.netPayout), "ERC20_SETTLEMENT_FAILED");
            }
            emit SellerSettled(batchNonce, item.seller, item.asset, item.netPayout, item.taxWithheld);
        }

        emit BatchCompleted(batchNonce, items.length);
    }

    function withdrawPlatformTax(address asset) external onlyOperator {
        uint256 amount = taxBalances[asset][taxVault];
        require(amount > 0, "NO_TAX_BALANCE");
        taxBalances[asset][taxVault] = 0;
        if (asset == address(0)) {
            (bool ok, ) = payable(taxVault).call{value: amount}("");
            require(ok, "TAX_WITHDRAW_FAILED");
        } else {
            require(IERC20Settlement(asset).transfer(taxVault, amount), "TAX_ERC20_FAILED");
        }
        emit TaxWithheldWithdrawn(asset, taxVault, amount);
    }
}
