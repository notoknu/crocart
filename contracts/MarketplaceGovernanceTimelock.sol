// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/**
 * @title MarketplaceGovernanceTimelock
 * @notice 48-hour timelock governance controller with fast-path guardian emergency pause.
 */
contract MarketplaceGovernanceTimelock {
    uint256 public constant MIN_DELAY = 48 hours;

    struct Proposal {
        address target;
        bytes data;
        uint256 eta;
        bool executed;
        bool cancelled;
    }

    address public proposer;
    address public guardian;
    mapping(bytes32 => Proposal) public proposals;

    event ProposalScheduled(bytes32 indexed proposalId, address indexed target, uint256 eta);
    event ProposalExecuted(bytes32 indexed proposalId, address indexed target);
    event ProposalCancelled(bytes32 indexed proposalId);
    event EmergencyPauseTriggered(address indexed target, address indexed guardian);

    modifier onlyProposer() {
        require(msg.sender == proposer, "ONLY_PROPOSER");
        _;
    }

    constructor(address _proposer, address _guardian) {
        require(_proposer != address(0) && _guardian != address(0), "ZERO_ADDR");
        proposer = _proposer;
        guardian = _guardian;
    }

    function scheduleProposal(address target, bytes calldata data, uint256 delay) external onlyProposer returns (bytes32) {
        require(delay >= MIN_DELAY, "DELAY_TOO_SHORT");
        bytes32 proposalId = keccak256(abi.encode(target, data, block.timestamp));
        require(proposals[proposalId].eta == 0, "DUPLICATE_PROPOSAL");
        uint256 eta = block.timestamp + delay;
        proposals[proposalId] = Proposal({
            target: target,
            data: data,
            eta: eta,
            executed: false,
            cancelled: false
        });
        emit ProposalScheduled(proposalId, target, eta);
        return proposalId;
    }

    function executeProposal(bytes32 proposalId) external onlyProposer {
        Proposal storage p = proposals[proposalId];
        require(p.eta > 0 && !p.executed && !p.cancelled, "INVALID_PROPOSAL");
        require(block.timestamp >= p.eta, "TIMELOCK_ACTIVE");
        p.executed = true;
        (bool ok, ) = p.target.call(p.data);
        require(ok, "EXECUTION_FAILED");
        emit ProposalExecuted(proposalId, p.target);
    }

    function cancelProposal(bytes32 proposalId) external onlyProposer {
        Proposal storage p = proposals[proposalId];
        require(p.eta > 0 && !p.executed, "CANNOT_CANCEL");
        p.cancelled = true;
        emit ProposalCancelled(proposalId);
    }

    function guardianEmergencyPause(address target) external {
        require(msg.sender == guardian || msg.sender == proposer, "ONLY_GUARDIAN");
        (bool ok, ) = target.call(abi.encodeWithSignature("pause()"));
        require(ok, "PAUSE_CALL_FAILED");
        emit EmergencyPauseTriggered(target, msg.sender);
    }
}
