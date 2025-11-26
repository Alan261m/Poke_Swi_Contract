//SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {EIP712Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

interface IPoke {
    function mintTo(address to, string calldata uri) external;
}

interface ISwi {
    function mintTo(address to, uint256 id, uint256 amount, string calldata _tokenURI, bytes calldata data) external;
}

contract PayAndMint is Initializable, AccessControlUpgradeable, UUPSUpgradeable, EIP712Upgradeable {
    error OrderExpired();
    error InsufficientPayment(uint256 sent, uint256 required);
    error URIMismatch(bytes32 expected, bytes32 actual);
    error BadTokenType(uint8 tokenType);
    error TreasuryTransferFailed();
    error NonceAlreadyUsed(uint256 nonce);
    error NotBuyer();
    error InvalidSigner(address signer);

    using ECDSA for bytes32;
    bytes32 public constant DEFAULT_SIGNER_ROLE = keccak256("DEFAULT_SIGNER_ROLE");
    bytes32 public constant DEFAULT_TREASURY_ROLE = keccak256("DEFAULT_TREASURY_ROLE");
    bytes32 public constant DEFAULT_MINTER_ROLE = keccak256("DEFAULT_MINTER_ROLE");
    address public treasury;
    address public signer;

    enum TokenType {
        POKE,
        SWI
    }

    bytes32 private constant ORDER_TYPEHASH = keccak256(
        "Order(address buyer,uint8 tokenType,address collection,uint256 tokenId,uint256 quantity,uint256 price,bytes32 uriHash,bytes32 records,uint256 nonce,uint256 deadline)"
    );

    mapping(address => mapping(uint256 => bool)) public usedNonces;

    event Fulfilled(
        address indexed buyer,
        uint8 tokenType,
        address indexed collection,
        uint256 tokenId,
        uint256 quantity,
        uint256 price,
        bytes32 uriHash,
        bytes32 records,
        uint256 nonce,
        uint256 deadline,
        address indexed fulfiller,
        address treasury
    );

    struct Order {
        address buyer;
        uint8 tokenType;
        address collection;
        uint256 tokenId;
        uint256 quantity;
        uint256 price;
        bytes32 uriHash;
        bytes32 records;
        uint256 nonce;
        uint256 deadline;
    }

    function initialize(address owner) public initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        __EIP712_init("PayAndMint", "1");
        _grantRole(DEFAULT_ADMIN_ROLE, owner);
    }

    function setTreasury(address _treasury) external onlyRole(DEFAULT_ADMIN_ROLE) {
        treasury = _treasury;
    }

    function setSigner(address _signer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        signer = _signer;
    }

    function hashOrder(Order calldata _order) internal view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    ORDER_TYPEHASH,
                    _order.buyer,
                    _order.tokenType,
                    _order.collection,
                    _order.tokenId,
                    _order.quantity,
                    _order.price,
                    _order.uriHash,
                    _order.records,
                    _order.nonce,
                    _order.deadline
                )
            )
        );
    }

    function _mintToken(Order calldata o, string calldata uri) internal {
        if (o.tokenType == uint8(TokenType.POKE)) {
            IPoke(o.collection).mintTo(o.buyer, uri);
        } else if (o.tokenType == uint8(TokenType.SWI)) {
            ISwi(o.collection).mintTo(o.buyer, o.tokenId, o.quantity, uri, "");
        } else {
            revert BadTokenType(o.tokenType);
        }
    }

    function _payTreasury() internal {
        (bool ok,) = payable(treasury).call{value: msg.value}("");
        if (!ok) revert TreasuryTransferFailed();
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function fulfill(Order calldata order, string calldata uri, bytes calldata sig) external payable {
        if (block.timestamp > order.deadline) revert OrderExpired();

        if (msg.sender != order.buyer) revert NotBuyer();

        if (usedNonces[msg.sender][order.nonce]) revert NonceAlreadyUsed(order.nonce);

        if (msg.value < order.price) revert InsufficientPayment(msg.value, order.price);

        bytes32 digest = hashOrder(order);
        address signerContract = ECDSA.recover(digest, sig);
        if (signerContract != signer) revert InvalidSigner(signerContract);
        usedNonces[msg.sender][order.nonce] = true;

        if (!hasRole(DEFAULT_SIGNER_ROLE, signerContract)) {
            revert InvalidSigner(signerContract);
        }

        if (keccak256(bytes(uri)) != order.uriHash) {
            revert URIMismatch(order.uriHash, keccak256(bytes(uri)));
        }
        _mintToken(order, uri);
        _payTreasury();

        emit Fulfilled(
            order.buyer,
            order.tokenType,
            order.collection,
            order.tokenId,
            order.quantity,
            order.price,
            order.uriHash,
            order.records,
            order.nonce,
            order.deadline,
            msg.sender,
            treasury
        );
    }

    function _authorizeUpgrade(address newImpl) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
