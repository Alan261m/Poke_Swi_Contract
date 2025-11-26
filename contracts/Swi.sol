// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {ERC1155Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC1155/ERC1155Upgradeable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

contract Swi is Initializable, ERC1155Upgradeable, AccessControlUpgradeable, UUPSUpgradeable {
    using Strings for uint256;
    error URICannotBeEmpty();
    uint8 public version;

    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    mapping(uint256 => string) private _tokenURIs;
    string private _baseTokenURI;

    function initialize(string memory baseURI) public initializer {
        __ERC1155_init(baseURI);
        __AccessControl_init();
        __UUPSUpgradeable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _baseTokenURI = baseURI;
        version = 1;
    }

    function mintTo(address to, uint256 id, uint256 amount, string calldata _uri, bytes calldata _data)
        external
        onlyRole(MINTER_ROLE)
    {
        if (bytes(_uri).length == 0) revert URICannotBeEmpty();
        _tokenURIs[id] = _uri;
        _mint(to, id, amount, _data);
    }

    function uri(uint256 tokenId) public view override returns (string memory) {
        string memory custom = _tokenURIs[tokenId];
        if (bytes(custom).length > 0) {
            return custom;
        }
        return string(abi.encodePacked(_baseTokenURI, tokenId.toString(), ".json"));
    }

    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC1155Upgradeable, AccessControlUpgradeable)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
