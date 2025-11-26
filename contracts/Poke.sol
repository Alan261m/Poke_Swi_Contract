// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

contract Poke is Initializable, ERC721Upgradeable, AccessControlUpgradeable, UUPSUpgradeable {
    using Strings for uint256;

    error URICannotBeEmpty();
    uint8 public version;

    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint256 public tokenCounter;

    mapping(uint256 => string) private _tokenURIs;
    string private _baseTokenURI;

    function initialize(string memory baseURI) public initializer {
        __ERC721_init("Poke", "PK");
        __AccessControl_init();
        __UUPSUpgradeable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _baseTokenURI = baseURI;
        tokenCounter = 0;
        version = 1;
    }

    function mintTo(address to, string calldata uri) external onlyRole(MINTER_ROLE) returns (uint256) {
        if (bytes(uri).length == 0) revert URICannotBeEmpty();
        uint256 tokenId = ++tokenCounter;
        _tokenURIs[tokenId] = uri;
        _safeMint(to, tokenId);
        return tokenId;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);

        string memory tokenURI_ = _tokenURIs[tokenId];
        if (bytes(_baseTokenURI).length == 0) {
            return tokenURI_;
        }
        return string(abi.encodePacked(_baseTokenURI, tokenURI_));
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721Upgradeable, AccessControlUpgradeable)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}
}
