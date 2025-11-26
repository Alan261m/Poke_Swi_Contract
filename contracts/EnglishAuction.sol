//SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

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

contract EnglishAuction is Initializable, AccessControlUpgradeable, UUPSUpgradeable, ERC721Holder, ERC1155Holder {
    enum TokenType {
        POKE,
        SWI
    }

    error AuctionNotStarted(string message);
    error AuctionAlreadyEnded(string message);
    error AuctionStillActive(string message);
    error BidTooLow(string message);
    error NotSeller(string message);
    error NotHighestBidder(string message);
    error AlreadyEnded(string message);
    error TransferFailed(string message);
    error NoBids(string message);

    uint256 public nftId;
    address public nftContract;
    address public seller;
    uint256 public startAt;
    uint256 public expiresAt;
    uint256 public startingPrice;
    uint256 public minBidIncrement;
    uint256 public amount;

    address public highestBidder;
    uint256 public highestBid;
    bool public ended;

    mapping(address => uint256) public bids;

    event BidPlaced(address indexed bidder, uint256 amount);
    event BidWithdrawn(address indexed bidder, uint256 amount);
    event AuctionEnded(address indexed winner, uint256 amount);
    event NFTWithdrawn(address indexed seller);
    event StartingPriceUpdated(uint256 startingPrice);
    event MinBidIncrementUpdated(uint256 minBidIncrement);
    event StartAtUpdated(uint256 startAt);
    event ExpiresAtUpdated(uint256 expiresAt);
    event NFTUpdated(address nftContract);
    event NFTIdUpdated(uint256 nftId);
    event AmountUpdated(uint256 amount);

    struct Deal {
        address collection;
        uint8 tokenType;
        uint256 amount;
    }

    function initialize(address owner, address _seller) public initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();

        _grantRole(DEFAULT_ADMIN_ROLE, owner);
        seller = _seller;
        ended = false;
    }

    function setStartingPrice(uint256 _startingPrice) external {
        startingPrice = _startingPrice;
        emit StartingPriceUpdated(_startingPrice);
    }

    function setMinBidIncrement(uint256 _minBidIncrement) external {
        minBidIncrement = _minBidIncrement;
        emit MinBidIncrementUpdated(_minBidIncrement);
    }

    function setNFTId(uint256 _nftId) external {
        nftId = _nftId;
        emit NFTIdUpdated(_nftId);
    }

    function setStartAt(uint256 _startAt) external {
        startAt = _startAt;
        emit StartAtUpdated(_startAt);
    }

    function setExpiresAt(uint256 _expiresAt) external {
        expiresAt = _expiresAt;
        emit ExpiresAtUpdated(_expiresAt);
    }

    function setNFT(address _nftContract) external {
        nftContract = _nftContract;
        emit NFTUpdated(_nftContract);
    }

    function setAmount(uint256 _amount) external {
        amount = _amount;
        emit AmountUpdated(_amount);
    }

    function getMyBid() external view returns (uint256) {
        return bids[msg.sender];
    }

    //allow users to place bids on the auction
    function placeBid() external payable {
        if (block.timestamp < startAt) revert AuctionNotStarted("Auction has not started yet");
        if (block.timestamp > expiresAt) revert AuctionAlreadyEnded("Auction has already ended");
        if (ended) revert AlreadyEnded("Auction already ended");

        // determine the minimum required bid
        uint256 minRequired;
        if (highestBid == 0) {
            minRequired = startingPrice;
        } else {
            minRequired = highestBid + minBidIncrement;
        }

        uint256 totalBid = bids[msg.sender] + msg.value;
        if (totalBid < minRequired) revert BidTooLow("Bid is too low");

        bids[msg.sender] = totalBid;

        if (totalBid > highestBid) {
            highestBid = totalBid;
            highestBidder = msg.sender;
        }

        emit BidPlaced(msg.sender, totalBid);
    }

    // allow users to withdraw their bids if they are not the highest bidder
    function withdrawBid() external {
        if (msg.sender == highestBidder) revert NotHighestBidder("Highest bidder cannot withdraw");

        uint256 bigAmount = bids[msg.sender];
        if (bigAmount == 0) revert BidTooLow("No bid to withdraw");

        bids[msg.sender] = 0;

        (bool success,) = msg.sender.call{value: bigAmount}("");
        if (!success) revert TransferFailed("Bid withdrawal failed");

        emit BidWithdrawn(msg.sender, bigAmount);
    }

    // withdraw NFT if auction ended without bids
    function withdrawNFT(Deal calldata deal) external {
        if (msg.sender != seller) revert NotSeller("Only seller can withdraw");
        if (block.timestamp <= expiresAt) revert AuctionStillActive("Auction is still active");
        if (ended) revert AlreadyEnded("Auction already ended");
        if (highestBidder != address(0)) revert NoBids("Cannot withdraw, there are bids");

        ended = true;

        //perform NFT transfer to seller
        if (deal.tokenType == uint8(TokenType.POKE)) {
            IPoke(deal.collection).safeTransferFrom(address(this), seller, nftId);
        } else if (deal.tokenType == uint8(TokenType.SWI)) {
            ISwi(deal.collection).safeTransferFrom(address(this), seller, nftId, deal.amount, "");
        }

        emit NFTWithdrawn(seller);
    }

    //end auction and transfer NFT to highest bidder
    function endAuction(Deal calldata deal) external {
        if (block.timestamp < expiresAt) revert AuctionStillActive("Auction still active");
        if (ended) revert AlreadyEnded("Auction already ended");

        ended = true;

        if (highestBidder == address(0)) {
            emit NFTWithdrawn(seller);
        } else {
            if (deal.tokenType == uint8(TokenType.POKE)) {
                IPoke(nftContract).safeTransferFrom(address(this), highestBidder, nftId);
            } else {
                ISwi(nftContract).safeTransferFrom(address(this), highestBidder, nftId, deal.amount, "");
            }

            // Transfer funds to seller
            (bool success,) = seller.call{value: highestBid}("");
            if (!success) revert TransferFailed("Payment transfer failed");

            emit AuctionEnded(highestBidder, highestBid);
        }
    }

    // get auction information
    function getAuctionInfo()
        external
        view
        returns (address, uint256, uint256, uint256, uint256, uint256, address, uint256, bool)
    {
        return (seller, startAt, expiresAt, startingPrice, minBidIncrement, nftId, highestBidder, highestBid, ended);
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

