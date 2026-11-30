// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IVRFCoordinatorV2Plus, VRFV2PlusClient, IAggregatorV3, IB20, IGoralRenderer} from "./interfaces/External.sol";

import {GoralState} from "./GoralState.sol";

contract GoralActions is GoralState {
    using SafeERC20 for IERC20;
    constructor(IERC20 u, IVRFCoordinatorV2Plus v) GoralState(msg.sender, u, v, 0, 0) {}

    /// Burns the card and sends its stock to the holder.
    function redeem(uint256 cardId) public nonReentrant {
        (address holder, Card memory c) = _burnCard(cardId);
        _stocks[c.stockId].token.safeTransfer(holder, c.units);
        emit Redeemed(cardId, holder, c.stockId, c.units);
    }

    /// Sells a card for USDC in one step: burns it, swaps its stock through an allowlisted DEX router with `swapData`
    /// (built for recipient = this contract), and pays the holder the USDC that came back, at least `minUsdcOut`.
    /// The router may spend at most the card's own units; anything it does not spend goes back to the free reserve.
    function sellCard(uint256 cardId, address router, bytes calldata swapData, uint256 minUsdcOut) external nonReentrant returns (uint256 got) {
        if (!sellRouter[router]) revert BadRouter();
        (address holder, Card memory c) = _burnCard(cardId);
        IERC20 t = _stocks[c.stockId].token;
        uint256 stockBefore = t.balanceOf(address(this));
        uint256 usdcBefore = usdc.balanceOf(address(this));
        t.forceApprove(router, c.units);
        (bool ok, bytes memory ret) = router.call(swapData);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        t.forceApprove(router, 0);
        uint256 spent = stockBefore - t.balanceOf(address(this));
        if (spent > c.units) revert OverSpent(spent, c.units);
        got = usdc.balanceOf(address(this)) - usdcBefore;
        if (got < minUsdcOut) revert SlippageExceeded(got, minUsdcOut);
        usdc.safeTransfer(holder, got);
        emit Sold(cardId, holder, c.stockId, c.units, got);
    }

    /// Sends a card to `to`, who can claim it from `unlockAt`. Until then the card sits in Goral and the sender can
    /// still take it back.
    function giftCard(uint256 cardId, address to, uint64 unlockAt) external nonReentrant {
        if (ownerOf(cardId) != msg.sender) revert NotHolder();
        if (to == address(0) || to == msg.sender) revert NotRecipient();
        _transfer(msg.sender, address(this), cardId);
        cardGift[cardId] = CardGift(msg.sender, to, unlockAt);
        emit CardGifted(cardId, msg.sender, to, unlockAt);
    }

    function claimCard(uint256 cardId) external nonReentrant {
        CardGift memory g = cardGift[cardId];
        if (g.to != msg.sender) revert NotRecipient();
        if (block.timestamp < g.unlockAt) revert Locked(g.unlockAt);
        delete cardGift[cardId];
        _transfer(address(this), msg.sender, cardId);
        emit CardGiftClaimed(cardId, msg.sender);
    }

    function cancelCardGift(uint256 cardId) external nonReentrant {
        CardGift memory g = cardGift[cardId];
        if (g.from != msg.sender) revert NotHolder();
        if (block.timestamp >= g.unlockAt) revert Locked(g.unlockAt);
        delete cardGift[cardId];
        _transfer(address(this), msg.sender, cardId);
        emit CardGiftCancelled(cardId, msg.sender);
    }

    /// Completes a sector set: `cardIds[i]` must be a card of `set.stockIds[i]`, held by the caller and not used in a set
    /// before. Each card's stock grows by the set bonus, paid from the free reserve.
    function claimSet(uint32 setId, uint256[] calldata cardIds) external nonReentrant {
        if (setId >= _sets.length) revert BadSet();
        SetDef storage d = _sets[setId];
        if (cardIds.length != d.stockIds.length) revert BadSet();
        uint256[] memory bonus = new uint256[](cardIds.length);
        for (uint256 i; i < cardIds.length; i++) {
            uint256 id = cardIds[i];
            if (ownerOf(id) != msg.sender) revert NotHolder();
            Card storage c = _cards[id];
            if (c.stockId != d.stockIds[i]) revert BadSet();
            if (c.setUsed) revert CardUsedInSet(id);
            uint256 b = c.units * d.bonusBps / BPS;
            uint256 free = freeUnits(c.stockId);
            if (free < b) revert SoldOut(free, b);
            committed[c.stockId] += b;
            c.units += b;
            c.setUsed = true;
            bonus[i] = b;
        }
        emit SetClaimed(setId, msg.sender, cardIds, bonus);
    }


    function tradeUp(uint256[5] calldata ids) external nonReentrant returns (uint256 pid) {
        uint8 rarity = _cards[ids[0]].rarity;
        if (rarity >= RARITIES - 1) revert BadSeries();
        pid = ++packCount;
        _tradeInputs[pid] = ids;
        Pack storage p = _packs[pid];
        p.payer = msg.sender;
        p.to = msg.sender;
        for (uint256 i; i < 5; ++i) {
            uint256 id = ids[i];
            Card storage c = _cards[id];
            if (ownerOf(id) != msg.sender) revert NotHolder();
            if (c.rarity != rarity) revert BadSeries();
            // Keep the input metadata and enough stock for either the result or a timeout refund.
            _burn(id);
            uint256 extra = _reservation(c) - c.units;
            uint256 free = freeUnits(c.stockId);
            if (extra > free) revert SoldOut(free, extra);
            committed[c.stockId] += extra;
        }
        emit TradeStarted(pid, msg.sender, ids);
        _requestDraw(pid);
    }

    function _reward(Card storage c) private view returns (uint256) {
        Pack storage src = _packs[c.packId];
        return src.unitsPerX * _series[src.seriesId].multBps[c.rarity + 1] / BPS;
    }

    function _reservation(Card storage c) private view returns (uint256) {
        uint256 reward = _reward(c);
        return reward > c.units ? reward : c.units;
    }

    function settleTrade(uint256 pid, bytes32 word, bool refund) external {
        // Only Goral's internal dispatch reaches this selector in the card contract.
        Pack storage p = _packs[pid];
        uint256[5] memory inputs = _tradeInputs[pid];
        uint256 winner = (uint256(keccak256(abi.encode(word, uint8(0)))) % ODDS_DENOM) / INPUT_WEIGHT;
        Card storage source = _cards[inputs[winner]];
        for (uint256 i; i < 5; ++i) {
            Card storage c = _cards[inputs[i]];
            committed[c.stockId] -= _reservation(c) - (refund ? c.units : i == winner ? _reward(c) : 0);
            if (refund) _mint(p.to, inputs[i]);
        }
        if (refund) {
            p.state = REFUNDED;
            emit PackRefunded(pid, p.to, 0);
            return;
        }
        Pack storage origin = _packs[source.packId];
        p.state = OPENED;
        p.random = word;
        p.seriesId = origin.seriesId;
        p.stockPrice = origin.stockPrice;
        p.shareMult = origin.shareMult;
        p.unitsPerX = origin.unitsPerX;
        uint256 id = nextCardId++;
        uint256 units = _reward(source);
        _cards[id] = Card(uint32(pid), 0, source.rarity + 1, source.stockId, false, units);
        _mint(p.to, id);
        emit TradeSelected(pid, inputs[winner], p.seriesId);
        emit CardMinted(id, pid, 0, source.rarity + 1, source.stockId, units);
        emit PackOpened(pid, p.requestId, word, id, units);
    }
}
