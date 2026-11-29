// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IVRFCoordinatorV2Plus, VRFV2PlusClient, IAggregatorV3, IB20, IGoralRenderer} from "./interfaces/External.sol";

/// @title Goral: stock packs on Base. Every card holds real Coinbase tokenized stock.
/// @notice You pay a pack in USDC. Chainlink VRF v2.5 draws each card's rarity against odds frozen at series creation.
/// A card is an ERC-721 backed 1:1 by the B20 stock units it records: hold it, trade it, gift it, sell it for USDC, or
/// burn it to take the stock. Rarity is the size of the allocation: units = (price / cards) x multiplier / stock price.
///
/// Solvency: buying a pack locks the worst case (every card at the top rarity) out of the free stock reserve, and the
/// draw releases what it did not use. A card's stock can never be withdrawn by the owner, only by the card's holder.
///
/// Gifts: a pack can be bought sealed for someone else and locked until a date; only they can rip it. A card can be
/// sent time-locked. A sealed pack can be re-gifted by its recipient, which is how GoralCircles (Secret Santa) deals.
contract Goral is ERC721, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant RARITIES = 8;
    uint32 public constant ODDS_DENOM = 1_000_000;
    uint16 public constant BPS = 10_000;

    // pack states
    uint8 internal constant SEALED = 0;
    uint8 internal constant DRAWING = 1;
    uint8 internal constant OPENED = 2;
    uint8 internal constant REFUNDED = 3;

    IERC20 public immutable usdc;
    /// Fixed at deploy: nobody, including the owner, can point Goral at a different randomness source later.
    IVRFCoordinatorV2Plus public immutable coordinator;

    bytes32 public keyHash;
    uint256 public subId;
    uint16 public confirmations;
    uint32 public callbackGas;
    bool public nativePayment;

    uint256 public maxPriceAge; // Chainlink equity feeds hold the last close over weekends and holidays
    uint256 public stuckAfter; // a pack with no randomness after this long can be refunded
    uint256 public giftExpiry; // a sealed gift nobody ripped can be reclaimed by its giver this long after unlocking

    struct Stock {
        IERC20 token;
        IAggregatorV3 feed;
        uint8 sector;
        bool listed;
        string symbol;
    }

    /// Odds and multipliers are fixed at creation; only `live` can change (pause / resume).
    struct Series {
        uint16 stockId;
        uint8 cards;
        bool live;
        uint64 price; // USDC, 6 decimals
        uint32[8] weights; // per card, out of ODDS_DENOM, index 0 = Common ... 7 = Grail
        uint32[8] multBps; // card value as a multiple of (price / cards), in bps
        bytes32 oddsHash;
        string name;
    }

    struct Pack {
        address payer;
        address to; // who may rip it
        uint32 seriesId;
        uint8 state;
        uint64 boughtAt; // purchase, or the moment the draw was requested
        uint64 unlockAt; // a sealed gift can be ripped from this time
        uint64 price;
        int256 stockPrice; // Chainlink answer at purchase (8 decimals)
        uint256 shareMult; // B20 multiplier at purchase (1e18)
        uint256 unitsPerX; // stock units (8 decimals) for a 1x card
        uint256 locked;
        uint256 requestId; // Chainlink VRF request
        bytes32 random; // randomWords[0]
    }

    struct Card {
        uint32 packId;
        uint8 slot;
        uint8 rarity;
        uint16 stockId;
        bool setUsed;
        uint256 units;
    }

    struct SetDef {
        uint16[] stockIds;
        uint16 bonusBps;
        string name;
    }

    struct CardGift {
        address from;
        address to;
        uint64 unlockAt;
    }

    Stock[] internal _stocks;
    Series[] internal _series;
    SetDef[] internal _sets;
    mapping(uint256 => Pack) internal _packs;
    mapping(uint256 => Card) internal _cards;
    mapping(uint256 => CardGift) public cardGift;
    mapping(uint256 => uint256) public packOfRequest; // VRF requestId => packId
    IGoralRenderer public renderer; // builds tokenURI JSON (metadata only; it can't touch cards or stock)
    mapping(uint16 => uint256) public committed; // stock units owed to cards plus locked for open packs
    mapping(address => bool) public sellRouter;
    /// Cards of each stock a wallet holds right now: the on-chain proof of holding for holder perks and clubs.
    mapping(address => mapping(uint16 => uint256)) public cardsOfStock;
    /// seriesId => stockId + 1 whose holders alone may buy it (0 = open to everyone). A holder perk.
    mapping(uint32 => uint16) public seriesGate;
    uint256 public pendingUsdc; // USDC of packs not opened yet (refundable)
    uint256 public packCount;
    uint256 public nextCardId = 1;

    event StockAdded(uint16 indexed stockId, address token, address feed, uint8 sector, string symbol);
    event StockListed(uint16 indexed stockId, bool listed);
    event SeriesCreated(uint32 indexed seriesId, uint16 indexed stockId, uint8 cards, uint64 price, uint32[8] weights, uint32[8] multBps, bytes32 oddsHash, uint256 evBps, string name);
    event SeriesLive(uint32 indexed seriesId, bool live);
    event SetAdded(uint32 indexed setId, uint16[] stockIds, uint16 bonusBps, string name);
    event VrfSet(bytes32 keyHash, uint256 subId, uint16 confirmations, uint32 callbackGas, bool nativePayment);
    event RouterSet(address router, bool allowed);
    event SeriesGate(uint32 indexed seriesId, uint16 gate);
    event PackBought(uint256 indexed packId, uint32 indexed seriesId, address indexed to, address payer, int256 stockPrice, uint256 shareMult, uint256 unitsPerX, uint256 locked, uint64 unlockAt);
    event DrawRequested(uint256 indexed packId, uint256 indexed requestId);
    event PackOpened(uint256 indexed packId, uint256 indexed requestId, bytes32 random, uint256 firstCardId, uint256 totalUnits);
    event CardMinted(uint256 indexed cardId, uint256 indexed packId, uint8 slot, uint8 rarity, uint16 stockId, uint256 units);
    event PackRefunded(uint256 indexed packId, address to, uint64 price);
    event Redeemed(uint256 indexed cardId, address indexed holder, uint16 stockId, uint256 units);
    event Sold(uint256 indexed cardId, address indexed holder, uint16 stockId, uint256 units, uint256 usdcOut);
    event SetClaimed(uint32 indexed setId, address indexed holder, uint256[] cardIds, uint256[] bonusUnits);
    event Restocked(uint16 indexed stockId, address from, uint256 units);
    event CardGifted(uint256 indexed cardId, address indexed from, address indexed to, uint64 unlockAt);
    event CardGiftClaimed(uint256 indexed cardId, address indexed to);
    event CardGiftCancelled(uint256 indexed cardId, address indexed from);
    event Regifted(uint256 indexed packId, address indexed from, address indexed to);

    error NotCoordinator();
    error UnknownRequest();
    error BadSeries();
    error SeriesPaused();
    error StalePrice();
    error SoldOut(uint256 free, uint256 needed);
    error NotHolder();
    error BadSet();
    error CardUsedInSet(uint256 cardId);
    error NotStuck();
    error OverFree(uint256 free);
    error Locked(uint64 unlockAt);
    error BadState();
    error NotRecipient();
    error BadRouter();
    error SlippageExceeded(uint256 got, uint256 minOut);
    error OverSpent(uint256 spent, uint256 units);
    error NotEligible(uint16 stockId);

    constructor(address owner_, IERC20 usdc_, IVRFCoordinatorV2Plus coordinator_, bytes32 keyHash_, uint256 subId_)
        ERC721("Goral Cards", "GORAL")
        Ownable(owner_)
    {
        usdc = usdc_;
        coordinator = coordinator_;
        keyHash = keyHash_;
        subId = subId_;
        confirmations = 3;
        callbackGas = 1_500_000;
        nativePayment = true;
        maxPriceAge = 4 days;
        stuckAfter = 1 days;
        giftExpiry = 60 days;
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
        _open(packId, bytes32(randomWords[0]));
    }

    /// If randomness never arrives, the pack's price goes to whoever the pack belongs to (its recipient; the buyer when
    /// they bought it for themselves) and the lock is released.
    function refundStuck(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != DRAWING || block.timestamp < p.boughtAt + stuckAfter) revert NotStuck();
        delete packOfRequest[p.requestId];
        _refund(packId, p.to);
    }

    // ------------------------------------------------------------------ cards

    /// Burns the card and sends its stock to the holder.
    function redeem(uint256 cardId) public nonReentrant {
        (address holder, Card memory c) = _burnCard(cardId);
        _stocks[c.stockId].token.safeTransfer(holder, c.units);
        emit Redeemed(cardId, holder, c.stockId, c.units);
    }

    function redeemMany(uint256[] calldata cardIds) external {
        for (uint256 i; i < cardIds.length; i++) redeem(cardIds[i]);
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

    /// Stock units held that back no card and no open pack.
    function freeUnits(uint16 stockId) public view returns (uint256) {
        uint256 bal = _stocks[stockId].token.balanceOf(address(this));
        uint256 c = committed[stockId];
        return bal > c ? bal - c : 0;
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
        canBuy = s.live && _stocks[s.stockId].listed && free >= locked;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return address(renderer) == address(0) ? "" : renderer.tokenURI(id);
    }

    function setRenderer(IGoralRenderer r) external onlyOwner {
        renderer = r;
    }

    // ------------------------------------------------------------------ internals

    function _newPack(uint32 seriesId, address to, uint64 unlockAt) internal returns (uint256 packId) {
        if (seriesId >= _series.length) revert BadSeries();
        uint16 gate = seriesGate[seriesId];
        if (gate != 0 && cardsOfStock[msg.sender][gate - 1] == 0) revert NotEligible(gate - 1);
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

    function _requestDraw(uint256 packId) internal {
        Pack storage p = _packs[packId];
        uint256 rid = _vrf();
        p.state = DRAWING;
        p.requestId = rid;
        p.boughtAt = uint64(block.timestamp);
        packOfRequest[rid] = packId;
        emit DrawRequested(packId, rid);
    }

    function _vrf() internal returns (uint256) {
        return coordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subId,
                requestConfirmations: confirmations,
                callbackGasLimit: callbackGas,
                numWords: 1,
                extraArgs: VRFV2PlusClient._argsToBytes(VRFV2PlusClient.ExtraArgsV1({nativePayment: nativePayment}))
            })
        );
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

    /// Keeps `cardsOfStock` current on every mint, transfer and burn.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        uint16 sid = _cards[tokenId].stockId;
        if (from != address(0)) cardsOfStock[from][sid] -= 1;
        if (to != address(0)) cardsOfStock[to][sid] += 1;
    }

    function _burnCard(uint256 cardId) internal returns (address holder, Card memory c) {
        holder = ownerOf(cardId);
        if (!_isAuthorized(holder, msg.sender, cardId)) revert NotHolder();
        c = _cards[cardId];
        _burn(cardId);
        delete _cards[cardId];
        committed[c.stockId] -= c.units;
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
