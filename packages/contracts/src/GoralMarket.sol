// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Goral} from "./Goral.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// Fixed-price escrow. The NFT remains fully backed in Goral throughout the listing.
contract GoralMarket is ReentrancyGuard {
    using SafeERC20 for IERC20;
    Goral public immutable cards;
    IERC20 public immutable usdc;
    struct Listing { address seller; uint96 price; }
    mapping(uint256 => Listing) public listings;
    event Listed(uint256 indexed id, address indexed seller, uint96 price);
    event Closed(uint256 indexed id, address indexed recipient);
    error InvalidListing();

    constructor(Goral g) { cards = g; usdc = g.usdc(); }

    function list(uint256 id, uint96 price) external nonReentrant {
        if (price == 0) revert InvalidListing();
        cards.transferFrom(msg.sender, address(this), id);
        listings[id] = Listing(msg.sender, price);
        emit Listed(id, msg.sender, price);
    }

    function cancel(uint256 id) external nonReentrant {
        if (listings[id].seller != msg.sender) revert InvalidListing();
        delete listings[id];
        cards.transferFrom(address(this), msg.sender, id);
        emit Closed(id, msg.sender);
    }

    function buy(uint256 id, address seller, uint96 price) external nonReentrant {
        Listing memory l = listings[id];
        if (price == 0 || price != l.price || seller != l.seller || seller == msg.sender) revert InvalidListing();
        delete listings[id];
        usdc.safeTransferFrom(msg.sender, seller, price);
        cards.safeTransferFrom(address(this), msg.sender, id);
        emit Closed(id, msg.sender);
    }
}
