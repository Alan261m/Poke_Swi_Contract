//SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {ERC1155Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC1155/ERC1155Upgradeable.sol";
import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ERC721Holder} from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";

interface IPoke {
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
}

interface ISwi {
    function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes calldata data) external;
}

contract DutchAuction is Initializable, AccessControlUpgradeable, UUPSUpgradeable, ERC721Holder, ERC1155Holder {
    enum TokenType {
        POKE,
        SWI
    }

    uint256 private constant DURATION = 7 days;

    error StartingPriceTooLow(string message);
    error AuctionExpired(string message);
    error AuctionNotExpired(string message);
    error InsufficientFunds(string message);
    error TransferFailed(string message);
    error RefundFailed(string message);
    error NotSeller(string message);
    error AlreadySold(string message);

    uint256 public nftId;
    address public nftContract;
    address public seller;
    uint256 public startAt;
    uint256 public expiresAt;
    uint256 public startingPrice;
    uint256 public discountRate;
    uint256 public reversePrice;

    bool public sold;
    event DiscountedPriceUpdate(uint256 price);
    event StartingPriceUpdated(uint256 startingPrice);
    event WithdrawUpdated(address indexed seller, uint256 indexed nftId);
    event StartAtUpdated(uint256 startAt);
    event ExpiresAtUpdated(uint256 expiresAt);
    event ChangeSeller(address seller);
    event NFTPurchased();
    event TokenUpdated(address nftContract);
    event NFTIdUpdated(uint256 nftId);

    struct Deal {
        address collection;
        uint8 tokenType;
        uint256 amount;
    }

    function initialize(address owner, address _seller) public initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, owner);
        seller = payable(_seller);
        sold = false;
    }

    function setStartingPrice(uint256 _startingPrice) external {
        startingPrice = _startingPrice;
        emit StartingPriceUpdated(startingPrice);
    }

    function setNftId(uint256 _nftId) external {
        nftId = _nftId;
        emit NFTIdUpdated(nftId);
    }

    function setStartAt(uint256 _startAt) external {
        startAt = _startAt;
        emit StartAtUpdated(startAt);
    }

    function setExpiresAt(uint256 _expiresAt) external {
        expiresAt = _expiresAt;
        emit ExpiresAtUpdated(expiresAt);
    }

    function setDiscountRate(uint256 _discountRate) external {
        discountRate = _discountRate;
        emit DiscountedPriceUpdate(discountRate);
    }

    function setReversePrice(uint256 _reversePrice) external {
        reversePrice = _reversePrice;
    }

    function setSeller(address _seller) external {
        seller = _seller;
        emit ChangeSeller(seller);
    }

    function setNFT(address _nft) external {
        nftContract = _nft;
        emit TokenUpdated(nftContract);
    }

    //get current price
    function getPrice() public view returns (uint256) {
        if (block.timestamp >= expiresAt) return reversePrice;

        uint256 timeElapsed = block.timestamp - startAt;
        uint256 discount = discountRate * timeElapsed;

        if (discount >= startingPrice) return reversePrice;
        uint256 currentPrice = startingPrice - discount;

        //return reverse price if current price is less than reverse price
        if (currentPrice < reversePrice) return reversePrice;

        return currentPrice;
    }

    function buy(Deal calldata deal) external payable {
        if (block.timestamp > expiresAt) revert AuctionExpired("Auction has expired!");

        if (sold) revert AlreadySold("NFT has already been sold!");
        uint256 price = getPrice();

        //if dont have enough funds
        if (msg.value < price) revert InsufficientFunds("Not enough funds to buy the NFT!");
        sold = true;
        //transfer the nft to buyer
        if (deal.tokenType == uint8(TokenType.POKE)) {
            IPoke(nftContract).safeTransferFrom(address(this), msg.sender, nftId);
        } else {
            ISwi(nftContract).safeTransferFrom(address(this), msg.sender, nftId, deal.amount, "");
        }

        //perform payment transfer
        (bool success,) = seller.call{value: price}("");
        require(success, "Payment transfer failed");

        //refund extra funds
        uint256 refund = msg.value - price;
        if (refund > 0) {
            (bool refundSuccess,) = msg.sender.call{value: refund}("");
            if (!refundSuccess) {
                revert RefundFailed("Refund transfer failed");
            }
        }

        emit NFTPurchased();
    }

    function withdraw(Deal calldata deal) external {
        //can not withdraw if not the seller
        if (msg.sender != seller) revert NotSeller("Only the seller can withdraw the NFT");

        //auction has expired
        if (block.timestamp < expiresAt) revert AuctionNotExpired("Auction has not yet expired");

        //already sold
        if (sold) revert AlreadySold("NFT has already been sold");

        //transfer token to
        if (deal.tokenType == uint8(TokenType.POKE)) {
            IPoke(nftContract).safeTransferFrom(address(this), msg.sender, nftId);
        } else {
            ISwi(nftContract).safeTransferFrom(address(this), msg.sender, nftId, deal.amount, "");
        }

        emit WithdrawUpdated(seller, nftId);
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(AccessControlUpgradeable, ERC1155Holder)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}

