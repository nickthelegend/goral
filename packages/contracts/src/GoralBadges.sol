// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Goral} from "./Goral.sol";

/// Permanent, non-transferable milestones. A wallet can earn each milestone once.
contract GoralBadges is ERC721 {
    Goral public immutable cards;
    event Locked(uint256 tokenId);
    error Ineligible();
    error Soulbound();
    constructor(Goral g) ERC721("Goral Achievements", "GORALBADGE") { cards = g; }

    function badgeId(address who, uint8 tier) public pure returns (uint256) {
        return (uint256(uint160(who)) << 8) | tier;
    }

    function earned(address who, uint8 tier) external view returns (bool) {
        return _ownerOf(badgeId(who, tier)) != address(0);
    }

    /// First Card, Five-card Binder, and Rare Pull (Rare or better held by this wallet).
    function claim(uint8 tier, uint256 proofCard) external {
        uint256 count = cards.balanceOf(msg.sender);
        if (tier > 2 || count == 0 || (tier == 1 && count < 5)) revert Ineligible();
        if (tier == 2 && (cards.ownerOf(proofCard) != msg.sender || cards.card(proofCard).rarity < 2)) revert Ineligible();
        uint256 id = badgeId(msg.sender, tier);
        if (_ownerOf(id) != address(0)) revert Ineligible();
        _mint(msg.sender, id);
        emit Locked(id);
    }

    function supportsInterface(bytes4 id) public view override returns (bool) {
        return id == 0xb45a3c0e || super.supportsInterface(id);
    }
    function locked(uint256 id) external view returns (bool) { _requireOwned(id); return true; }

    function _update(address to, uint256 id, address auth) internal override returns (address) {
        if (_ownerOf(id) != address(0)) revert Soulbound();
        return super._update(to, id, auth);
    }
}
