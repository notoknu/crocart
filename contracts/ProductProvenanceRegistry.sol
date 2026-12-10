// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

/**
 * @title ProductProvenanceRegistry
 * @notice Immutable SKU batch anchoring and serial authenticity / warranty certificate registry.
 */
contract ProductProvenanceRegistry {
    struct BatchRecord {
        address seller;
        bytes32 merkleRoot;
        string metadataUri;
        uint64 anchoredAt;
    }

    struct WarrantyCert {
        bytes32 skuHash;
        address owner;
        uint64 issuedAt;
        uint64 warrantyExpiry;
        bool active;
    }

    address public registrarAdmin;
    mapping(address => bool) public verifiedSellers;
    mapping(bytes32 => BatchRecord) public batches;
    mapping(bytes32 => WarrantyCert) public certificates;

    event SellerVerified(address indexed seller, bool status);
    event BatchAnchored(bytes32 indexed skuHash, bytes32 merkleRoot, address indexed seller, string metadataUri);
    event CertificateIssued(bytes32 indexed serialHash, bytes32 indexed skuHash, address indexed buyer, uint64 warrantyExpiry);
    event WarrantyTransferred(bytes32 indexed serialHash, address indexed fromOwner, address indexed toOwner);

    modifier onlyAdmin() {
        require(msg.sender == registrarAdmin, "ONLY_ADMIN");
        _;
    }

    constructor(address _admin) {
        require(_admin != address(0), "ZERO_ADMIN");
        registrarAdmin = _admin;
    }

    function setVerifiedSeller(address seller, bool status) external onlyAdmin {
        verifiedSellers[seller] = status;
        emit SellerVerified(seller, status);
    }

    function registerBatch(bytes32 skuHash, bytes32 merkleRoot, string calldata metadataUri) external {
        require(verifiedSellers[msg.sender], "SELLER_NOT_VERIFIED");
        require(batches[skuHash].anchoredAt == 0, "BATCH_EXISTS");
        batches[skuHash] = BatchRecord({
            seller: msg.sender,
            merkleRoot: merkleRoot,
            metadataUri: metadataUri,
            anchoredAt: uint64(block.timestamp)
        });
        emit BatchAnchored(skuHash, merkleRoot, msg.sender, metadataUri);
    }

    function mintCertificate(bytes32 serialHash, bytes32 skuHash, address buyer, uint64 warrantyDays) external {
        require(verifiedSellers[msg.sender] || msg.sender == registrarAdmin, "UNAUTHORIZED");
        require(!certificates[serialHash].active && buyer != address(0), "INVALID_CERT");
        uint64 expiry = uint64(block.timestamp) + (warrantyDays * 1 days);
        certificates[serialHash] = WarrantyCert({
            skuHash: skuHash,
            owner: buyer,
            issuedAt: uint64(block.timestamp),
            warrantyExpiry: expiry,
            active: true
        });
        emit CertificateIssued(serialHash, skuHash, buyer, expiry);
    }

    function transferWarranty(bytes32 serialHash, address newOwner) external {
        WarrantyCert storage cert = certificates[serialHash];
        require(cert.active && cert.owner == msg.sender && newOwner != address(0), "UNAUTHORIZED_TRANSFER");
        address prev = cert.owner;
        cert.owner = newOwner;
        emit WarrantyTransferred(serialHash, prev, newOwner);
    }
}
