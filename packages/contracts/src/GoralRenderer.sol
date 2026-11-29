// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Goral} from "./Goral.sol";
import {IGoralRenderer} from "./interfaces/External.sol";

/// @title GoralRenderer: a Goral card's metadata as on-chain JSON (name, image, rarity, stock units, pack).
/// @notice Read-only. Kept apart from Goral so the core contract fits under the 24 KB code limit.
contract GoralRenderer is IGoralRenderer {
    using Strings for uint256;

    Goral public immutable goral;
    string public imageBase;

    constructor(Goral goral_, string memory imageBase_) {
        goral = goral_;
        imageBase = imageBase_;
    }

    function tokenURI(uint256 id) external view returns (string memory) {
        Goral.Card memory c = goral.card(id);
        string memory sym = goral.stock(c.stockId).symbol;
        string memory rn = rarityName(c.rarity);
        uint32 m = goral.series(goral.pack(c.packId).seriesId).multBps[c.rarity];
        string memory json = string.concat(
            '{"name":"', sym, " ", rn, " #", id.toString(), '","description":"A Goral card backed 1:1 by ',
            unitsStr(c.units), " ", sym, ' (Coinbase tokenized stock on Base). Burn or sell it on Goral for the stock or USDC.",',
            '"image":"', imageBase, "/", sym, "-", uint256(c.rarity).toString(), '.png","attributes":[',
            '{"trait_type":"Stock","value":"', sym, '"},{"trait_type":"Rarity","value":"', rn, '"},',
            '{"trait_type":"Multiplier (bps)","display_type":"number","value":', uint256(m).toString(), "},",
            '{"trait_type":"Stock units (8 dp)","display_type":"number","value":', c.units.toString(), "},",
            '{"trait_type":"Pack","value":"', uint256(c.packId).toString(), '"},{"trait_type":"Set bonus used","value":"',
            c.setUsed ? "yes" : "no", '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function rarityName(uint8 r) public pure returns (string memory) {
        return ["Common", "Uncommon", "Rare", "Super Rare", "Epic", "Legendary", "Mythic", "Grail"][r];
    }

    function unitsStr(uint256 u) public pure returns (string memory) {
        string memory f = (u % 1e8).toString();
        while (bytes(f).length < 8) f = string.concat("0", f);
        return string.concat((u / 1e8).toString(), ".", f);
    }
}
