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
import {GoralActions} from "./GoralActions.sol";

contract Goral is GoralState {
    using SafeERC20 for IERC20;
    GoralActions private immutable actions;
    constructor(address owner_, IERC20 u, IVRFCoordinatorV2Plus v, bytes32 key, uint256 sub)
        GoralState(owner_, u, v, key, sub) { actions = new GoralActions(u, v); }

    function _action(bytes memory data) private returns (bytes memory ret) {
        bool ok;
        (ok, ret) = address(actions).delegatecall(data);
        if (!ok) assembly ("memory-safe") { revert(add(ret,32), mload(ret)) }
    }

    // ------------------------------------------------------------------ admin (setup only; odds are frozen)

    function addStock(IERC20 token, IAggregatorV3 feed, uint8 sector, string calldata symbol) external onlyOwner returns (uint16 id) {
        id = uint16(_stocks.length);
        _stocks.push(Stock(token, feed, sector, true, symbol));
        emit StockAdded(id, address(token), address(feed), sector, symbol);
    }

    function setStockListed(uint16 stockId, bool listed) external onlyOwner {
        _stocks[stockId].listed = listed;
        emit StockListed(stockId, listed);
    }

    /// Creates a pack series. The odds and multipliers can never change afterwards; `oddsHash` commits to them.
    function createSeries(uint16 stockId, uint8 cards, uint64 price, uint32[8] calldata weights, uint32[8] calldata multBps, string calldata name)
        external
        onlyOwner
        returns (uint32 id)
    {
        return _createSeries(stockId, cards, price, weights, multBps, name);
    }

    function createDrop(uint16 stockId, uint8 cards, uint64 price, uint32[8] calldata weights, uint32[8] calldata multBps,
        string calldata name, uint64 startsAt, uint64 endsAt, uint32 cap) external onlyOwner returns (uint32 id) {
        if (startsAt >= endsAt || endsAt <= block.timestamp || cap == 0) revert BadSeries();
        id = _createSeries(stockId, cards, price, weights, multBps, name);
        drops[id] = Drop(startsAt, endsAt, cap, 0);
        emit DropCreated(id, startsAt, endsAt, cap);
    }

    function _createSeries(uint16 stockId, uint8 cards, uint64 price, uint32[8] calldata weights, uint32[8] calldata multBps, string calldata name)
        private
        returns (uint32 id)
    {
        if (stockId >= _stocks.length || cards == 0 || cards > 10 || price == 0) revert BadSeries();
        uint256 sum;
        for (uint256 i; i < RARITIES; i++) {
            sum += weights[i];
            if (multBps[i] == 0 || (i > 0 && multBps[i] < multBps[i - 1])) revert BadSeries();
        }
        if (sum != ODDS_DENOM) revert BadSeries();
        id = uint32(_series.length);
        bytes32 h = keccak256(abi.encode(weights, multBps));
        _series.push(Series(stockId, cards, true, price, weights, multBps, h, name));
        emit SeriesCreated(id, stockId, cards, price, weights, multBps, h, expectedValueBps(id), name);
    }

    function setSeriesLive(uint32 seriesId, bool live) external onlyOwner {
        _series[seriesId].live = live;
        emit SeriesLive(seriesId, live);
    }

    /// A sector set: one card of each listed stock, held by the same wallet, earns `bonusBps` more stock on each card.
    function addSet(uint16[] calldata stockIds, uint16 bonusBps, string calldata name) external onlyOwner returns (uint32 id) {
        if (stockIds.length < 2 || bonusBps == 0 || bonusBps > 5_000) revert BadSet();
        for (uint256 i; i < stockIds.length; i++) if (stockIds[i] >= _stocks.length) revert BadSet();
        id = uint32(_sets.length);
        _sets.push(SetDef(stockIds, bonusBps, name));
        emit SetAdded(id, stockIds, bonusBps, name);
    }

    /// The gas lane, subscription and confirmations. The coordinator itself is immutable, and every word it delivers
    /// carries a VRF proof the coordinator verified on chain, so none of these settings can choose an outcome.
    function setVrf(bytes32 keyHash_, uint256 subId_, uint16 confirmations_, uint32 callbackGas_, bool nativePayment_) external onlyOwner {
        keyHash = keyHash_;
        subId = subId_;
        confirmations = confirmations_;
        callbackGas = callbackGas_;
        nativePayment = nativePayment_;
        emit VrfSet(keyHash_, subId_, confirmations_, callbackGas_, nativePayment_);
    }

    /// Makes a series a holder perk: only wallets holding at least one card of `stockId` can buy it (gate = stockId + 1,
    /// 0 opens it). Sell the last card and the perk is gone. Odds stay frozen; only who may buy changes.
    function setSeriesGate(uint32 seriesId, uint16 gate) external onlyOwner {
        seriesGate[seriesId] = gate;
        emit SeriesGate(seriesId, gate);
    }

    /// DEX routers a card may be sold through (KyberSwap's aggregator on Base). The sale checks the USDC that came back.
    function setSellRouter(address router, bool allowed) external onlyOwner {
        sellRouter[router] = allowed;
        emit RouterSet(router, allowed);
    }

    function setLimits(uint256 maxPriceAge_, uint256 stuckAfter_, uint256 giftExpiry_) external onlyOwner {
        maxPriceAge = maxPriceAge_;
        stuckAfter = stuckAfter_;
        giftExpiry = giftExpiry_;
    }

    /// Anyone can add stock to the reserve (the treasury restocks with what it bought on a DEX).
    function restock(uint16 stockId, uint256 units) external {
        _stocks[stockId].token.safeTransferFrom(msg.sender, address(this), units);
        emit Restocked(stockId, msg.sender, units);
    }

    /// Pack revenue. USDC of packs not opened yet stays, so every unopened pack can always be refunded.
    function withdrawUsdc(address to, uint256 amount) external onlyOwner {
        uint256 free = usdc.balanceOf(address(this)) - pendingUsdc;
        if (amount > free) revert OverFree(free);
        usdc.safeTransfer(to, amount);
    }

    /// Only stock that backs no card and no open pack can leave.
    function withdrawFreeStock(uint16 stockId, address to, uint256 units) external onlyOwner {
        uint256 free = freeUnits(stockId);
        if (units > free) revert OverFree(free);
        _stocks[stockId].token.safeTransfer(to, units);
    }

    // ------------------------------------------------------------------ packs

    /// Buys a pack for `to` (or the caller) and asks Chainlink VRF to draw it. The VRF fee is paid by Goral's
    /// subscription, so the buyer needs only USDC (and gas, which a paymaster can sponsor).
    function buyPack(uint32 seriesId, address to) external nonReentrant returns (uint256 packId) {
        packId = _newPack(seriesId, to == address(0) ? msg.sender : to, 0);
        _requestDraw(packId);
    }

    /// Buys a sealed pack for `to`, who can rip it from `unlockAt` (0 = now). The giver pays now; the stock is locked now.
    /// `to` may be the buyer: a sealed pack kept for later, to re-gift, or pooled (GoralCircles).
    function giftPack(uint32 seriesId, address to, uint64 unlockAt) external nonReentrant returns (uint256 packId) {
        if (to == address(0)) revert NotRecipient();
        packId = _newPack(seriesId, to, unlockAt);
    }

    /// The recipient of a sealed pack hands it on, unopened. The lock date stays.
    function regift(uint256 packId, address to) external {
        Pack storage p = _packs[packId];
        if (p.state != SEALED) revert BadState();
        if (msg.sender != p.to) revert NotRecipient();
        if (to == address(0)) revert NotRecipient();
        p.to = to;
        emit Regifted(packId, msg.sender, to);
    }

    /// A sealed pack its buyer still holds can be cancelled at any time for a full refund.
    function cancelSealed(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != SEALED || msg.sender != p.payer || p.to != p.payer) revert BadState();
        _refund(packId, p.payer);
    }

    /// The recipient rips a sealed pack once it unlocks.
    function ripGift(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != SEALED || p.to == address(0)) revert BadState();
        if (msg.sender != p.to) revert NotRecipient();
        if (block.timestamp < p.unlockAt) revert Locked(p.unlockAt);
        _requestDraw(packId);
    }

    /// A sealed gift nobody ripped: the giver takes the USDC back `giftExpiry` after it unlocked.
    function reclaimGift(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != SEALED || msg.sender != p.payer) revert BadState();
        if (block.timestamp < uint256(p.unlockAt) + giftExpiry) revert Locked(uint64(uint256(p.unlockAt) + giftExpiry));
        _refund(packId, p.payer);
    }

    /// Chainlink's coordinator calls this with the verified random words.
    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external {
        if (msg.sender != address(coordinator)) revert NotCoordinator();
        uint256 packId = packOfRequest[requestId];
        if (packId == 0 || _packs[packId].state != DRAWING) revert UnknownRequest();
        delete packOfRequest[requestId];
        if (_tradeInputs[packId][0] != 0) _action(abi.encodeCall(GoralActions.settleTrade, (packId, bytes32(randomWords[0]), false)));
        else _open(packId, bytes32(randomWords[0]));
    }

    /// If randomness never arrives, the pack's price goes to whoever the pack belongs to (its recipient; the buyer when
    /// they bought it for themselves) and the lock is released.
    function refundStuck(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != DRAWING || block.timestamp < p.boughtAt + stuckAfter) revert NotStuck();
        delete packOfRequest[p.requestId];
        if (_tradeInputs[packId][0] != 0) _action(abi.encodeCall(GoralActions.settleTrade, (packId, bytes32(0), true)));
        else _refund(packId, p.to);
    }

    // ------------------------------------------------------------------ cards

    function redeem(uint256 cardId) public {
        _action(msg.data);
    }

    function redeemMany(uint256[] calldata cardIds) external {
        for (uint256 i; i < cardIds.length; i++) _action(abi.encodeCall(GoralActions.redeem, (cardIds[i])));
    }

    function sellCard(uint256 cardId, address router, bytes calldata swapData, uint256 minUsdcOut) external returns (uint256 got) {
        got = abi.decode(_action(msg.data), (uint256));
    }

    function giftCard(uint256 cardId, address to, uint64 unlockAt) external {
        _action(msg.data);
    }

    function claimCard(uint256 cardId) external {
        _action(msg.data);
    }

    function cancelCardGift(uint256 cardId) external {
        _action(msg.data);
    }

    function claimSet(uint32 setId, uint256[] calldata cardIds) external {
        _action(msg.data);
    }

    function tradeUp(uint256[5] calldata ids) external returns (uint256) {
        return abi.decode(_action(abi.encodeCall(GoralActions.tradeUp, (ids))), (uint256));
    }

    // ------------------------------------------------------------------ views

    function stockCount() external view returns (uint256) {
        return _stocks.length;
    }

    function seriesCount() external view returns (uint256) {
        return _series.length;
    }

    function setCount() external view returns (uint256) {
        return _sets.length;
    }

    function stock(uint16 id) external view returns (Stock memory) {
        return _stocks[id];
    }

    function series(uint32 id) external view returns (Series memory) {
        return _series[id];
    }

    function setDef(uint32 id) external view returns (SetDef memory) {
        return _sets[id];
    }

    function pack(uint256 id) external view returns (Pack memory) {
        return _packs[id];
    }

    function card(uint256 id) external view returns (Card memory) {
        return _cards[id];
    }

    /// The pool's published expected value per card, in bps of the price paid for it (e.g. 9213 = 92.13%).
    function expectedValueBps(uint32 seriesId) public view returns (uint256 ev) {
        Series storage s = _series[seriesId];
        for (uint256 i; i < RARITIES; i++) ev += uint256(s.weights[i]) * s.multBps[i];
        ev /= ODDS_DENOM;
    }

    /// The rarity a random word gives a slot. Public so anyone can re-derive any card from the VRF fulfillment.
    function drawRarity(uint32 seriesId, bytes32 random, uint8 slot) external view returns (uint8) {
        return _draw(_series[seriesId].weights, random, slot);
    }

    /// What a pack costs right now and whether the reserve can cover it.
    function quote(uint32 seriesId) external view returns (uint64 price, int256 stockPrice, uint256 unitsPerX, uint256 locked, uint256 free, bool canBuy) {
        Series storage s = _series[seriesId];
        price = s.price;
        (stockPrice,, unitsPerX) = _unitsPerX(s);
        locked = unitsPerX * s.multBps[RARITIES - 1] * s.cards / BPS;
        free = freeUnits(s.stockId);
        canBuy = _available(drops[seriesId]) && s.live && _stocks[s.stockId].listed && free >= locked;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return address(renderer) == address(0) ? "" : renderer.tokenURI(id);
    }

    function setRenderer(IGoralRenderer r) external onlyOwner {
        renderer = r;
    }

    // ------------------------------------------------------------------ internals

    function _available(Drop storage d) private view returns (bool) {
        return d.cap == 0 || (block.timestamp >= d.startsAt && block.timestamp < d.endsAt && d.issued < d.cap);
    }

    function _newPack(uint32 seriesId, address to, uint64 unlockAt) internal returns (uint256 packId) {
        if (seriesId >= _series.length) revert BadSeries();
        uint16 gate = seriesGate[seriesId];
        if (gate != 0 && cardsOfStock[msg.sender][gate - 1] == 0) revert NotEligible(gate - 1);
        Drop storage d = drops[seriesId];
        if (d.cap != 0) {
            if (!_available(d)) revert SeriesPaused();
            ++d.issued;
        }
        packId = ++packCount;
        Pack storage p = _packs[packId];
        _priceAndLock(p, seriesId);
        p.payer = msg.sender;
        p.to = to;
        p.seriesId = seriesId;
        p.state = SEALED;
        p.boughtAt = uint64(block.timestamp);
        // "unlock now" (0 or a past time) is stored as now, so a gift's 60-day expiry starts when it was given
        p.unlockAt = unlockAt > block.timestamp ? unlockAt : uint64(block.timestamp);
        emit PackBought(packId, seriesId, to, msg.sender, p.stockPrice, p.shareMult, p.unitsPerX, p.locked, p.unlockAt);
    }

    /// Prices the pack from Chainlink, locks the five-Grail worst case out of the free reserve and takes the USDC.
    function _priceAndLock(Pack storage p, uint32 seriesId) internal {
        Series storage s = _series[seriesId];
        if (!s.live || !_stocks[s.stockId].listed) revert SeriesPaused();
        (int256 px, uint256 mult, uint256 unitsPerX) = _unitsPerX(s);
        uint256 locked = unitsPerX * s.multBps[RARITIES - 1] * s.cards / BPS;
        uint256 free = freeUnits(s.stockId);
        if (free < locked) revert SoldOut(free, locked);
        committed[s.stockId] += locked;
        usdc.safeTransferFrom(msg.sender, address(this), s.price);
        pendingUsdc += s.price;
        p.price = s.price;
        p.stockPrice = px;
        p.shareMult = mult;
        p.unitsPerX = unitsPerX;
        p.locked = locked;
    }

    function _open(uint256 packId, bytes32 random) internal {
        Pack storage p = _packs[packId];
        Series storage s = _series[p.seriesId];
        p.state = OPENED;
        p.random = random;
        pendingUsdc -= p.price;
        uint256 first = nextCardId;
        uint256 total;
        for (uint8 slot; slot < s.cards; slot++) {
            uint8 r = _draw(s.weights, random, slot);
            uint256 units = p.unitsPerX * s.multBps[r] / BPS;
            uint256 id = nextCardId++;
            _cards[id] = Card(uint32(packId), slot, r, s.stockId, false, units);
            _mint(p.to, id);
            total += units;
            emit CardMinted(id, packId, slot, r, s.stockId, units);
        }
        committed[s.stockId] -= p.locked - total;
        emit PackOpened(packId, p.requestId, random, first, total);
    }

    function _refund(uint256 packId, address to) internal {
        Pack storage p = _packs[packId];
        p.state = REFUNDED;
        pendingUsdc -= p.price;
        committed[_series[p.seriesId].stockId] -= p.locked;
        usdc.safeTransfer(to, p.price);
        emit PackRefunded(packId, to, p.price);
    }

    function _unitsPerX(Series storage s) internal view returns (int256 px, uint256 mult, uint256 unitsPerX) {
        Stock storage st = _stocks[s.stockId];
        uint256 updatedAt;
        (, px,, updatedAt,) = st.feed.latestRoundData();
        if (px <= 0 || block.timestamp > updatedAt + maxPriceAge) revert StalePrice();
        mult = IB20(address(st.token)).multiplier();
        // units (8 dp) = usd (6 dp) * 1e10 / (price (8 dp) * mult / 1e18)
        unitsPerX = (uint256(s.price) / s.cards) * 1e10 * 1e18 / (uint256(px) * mult);
    }

    /// Rarity for a slot: a uniform number in [0, ODDS_DENOM) from keccak(random, slot), walked up the weights.
    function _draw(uint32[8] storage w, bytes32 random, uint8 slot) internal view returns (uint8) {
        uint256 x = uint256(keccak256(abi.encode(random, slot))) % ODDS_DENOM;
        uint256 acc;
        for (uint8 i; i < RARITIES; i++) {
            acc += w[i];
            if (x < acc) return i;
        }
        return RARITIES - 1;
    }
}
