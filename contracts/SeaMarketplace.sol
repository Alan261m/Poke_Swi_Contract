// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {EIP712Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";

contract SeaMarketplace is
    Initializable,
    UUPSUpgradeable,
    AccessControlUpgradeable,
    EIP712Upgradeable,
    ReentrancyGuardUpgradeable
{
    using ECDSA for bytes32;

    error ConfirmationExpired(uint256 deadline);
    error NonceUsed(uint256 nonce);
    error BadPrice(uint256 sent, uint256 required);
    error BadSigner(address signer);
    error FeeTransferFailed();
    error SellerTransferFailed();
    error NotApproved();

    address public feeRecipient;
    uint96 public feeBps;
    address public signer;

    mapping(address => mapping(uint256 => bool)) public usedNonces;

    event Purchased(
        address indexed seller,
        address indexed buyer,
        address indexed token,
        uint8 kind,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        uint256 nonce
    );

    event Canceled(address indexed seller);
    event FeeRecipientChanged(address newFeeRecipient);
    event FeeBpsChanged(uint96 newFeeBps);

    enum TokenType {
        POKE,
        SWI
    }

    struct Confirmation {
        address seller;
        address token;
        uint256 tokenId;
        uint256 amount;
        uint8 kind;
        uint256 price;
        uint256 nonce;
        uint32 deadline;
    }

    bytes32 private constant CONFIRMATION_TYPEHASH = keccak256(
        "Confirmation(address seller,address token,uint256 tokenId,uint256 amount,uint8 kind,uint256 price,uint256 nonce,uint32 deadline)"
    );

    function initialize(address owner, address _feeRecipient) public initializer {
        __UUPSUpgradeable_init();
        __AccessControl_init();
        __EIP712_init("SeaMarketplace", "1");
        __ReentrancyGuard_init();

        _grantRole(DEFAULT_ADMIN_ROLE, owner);
        feeRecipient = _feeRecipient;
    }

    //set new fee recipient
    function setFeeRecipient(address _feeRecipient) external onlyRole(DEFAULT_ADMIN_ROLE) {
        feeRecipient = _feeRecipient;
        emit FeeRecipientChanged(_feeRecipient);
    }

    //set basic fee bps
    function setFeeBps(uint96 _feeBps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        feeBps = _feeBps;
        emit FeeBpsChanged(_feeBps);
    }

    function setSigner(address _signer) external onlyRole(DEFAULT_ADMIN_ROLE) {
        signer = _signer;
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function hashConfirmation(Confirmation calldata conf) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    CONFIRMATION_TYPEHASH,
                    conf.seller,
                    conf.token,
                    conf.tokenId,
                    conf.amount,
                    conf.kind,
                    conf.price,
                    conf.nonce,
                    conf.deadline
                )
            )
        );
    }

    //cancel by seller to cancel an order
    function cancelOrder(uint256 nonce) external {
        if (usedNonces[msg.sender][nonce]) revert NonceUsed(nonce);
        usedNonces[msg.sender][nonce] = true;
        emit Canceled(msg.sender);
    }

    // fulfill a signed order
    function fulfill(Confirmation calldata conf, bytes calldata sig) external payable nonReentrant {
        if (block.timestamp > conf.deadline) revert ConfirmationExpired(conf.deadline);
        if (usedNonces[conf.seller][conf.nonce]) revert NonceUsed(conf.nonce);
        if (msg.value != conf.price) revert BadPrice(msg.value, conf.price);

        // verify signature
        bytes32 digest = hashConfirmation(conf);
        address recoveredSigner = digest.recover(sig);
        if (recoveredSigner != conf.seller) revert BadSigner(recoveredSigner);
        usedNonces[conf.seller][conf.nonce] = true;

        // transfer NFT to buyer
        if (conf.kind == uint8(TokenType.POKE)) {
            IERC721(conf.token).safeTransferFrom(conf.seller, msg.sender, conf.tokenId);
        } else if (conf.kind == uint8(TokenType.SWI)) {
            IERC1155(conf.token).safeTransferFrom(conf.seller, msg.sender, conf.tokenId, conf.amount, "");
        } else {
            revert NotApproved();
        }

        address _feeRecipient = feeRecipient;
        uint256 _feeBps = feeBps;

        uint256 toSeller;
        if (_feeBps > 0) {
            uint256 fee = (conf.price * _feeBps) / 10_000;
            toSeller = conf.price - fee;
            (bool okFee,) = payable(_feeRecipient).call{value: fee}("");
            if (!okFee) revert FeeTransferFailed();
        } else {
            toSeller = conf.price;
        }

        // pay seller
        (bool okSeller,) = payable(conf.seller).call{value: toSeller}("");
        if (!okSeller) revert SellerTransferFailed();

        emit Purchased(
            conf.seller, msg.sender, conf.token, conf.kind, conf.tokenId, conf.amount, conf.price, conf.nonce
        );
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    function supportsInterface(bytes4 interfaceId) public view override(AccessControlUpgradeable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}

