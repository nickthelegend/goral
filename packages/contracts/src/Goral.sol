// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {IEntropyV2, IAggregatorV3, IB20} from "./interfaces/External.sol";

/// @title Goral: stock packs on Base. Every card holds real Coinbase tokenized stock.
/// @notice You pay a pack in USDC. Pyth Entropy draws each card's rarity against odds frozen at series creation.
/// A card is an ERC-721 backed 1:1 by the B20 stock units it records: hold it, trade it, or burn it to take the stock.
/// Rarity is the size of the allocation: a card's units = (pack price / cards) x multiplier / stock price.
///
/// Solvency: buying a pack locks the worst case (every card at the top rarity) out of the free stock reserve, and the
/// draw releases what it did not use. A card's stock can never be withdrawn by the owner, only redeemed by the holder.
contract Goral is ERC721, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    uint8 public constant RARITIES = 8;
    uint32 public constant ODDS_DENOM = 1_000_000;
    uint16 public constant BPS = 10_000;

    IERC20 public immutable usdc;
    IEntropyV2 public immutable entropy;
    address public entropyProvider;
    uint32 public callbackGas;
    uint256 public maxPriceAge; // Chainlink equity feeds hold the last close over weekends and holidays
    uint256 public stuckAfter; // a pack with no randomness after this long can be refunded
    string public imageBase;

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
        address to;
        uint32 seriesId;
        uint8 state; // 1 = waiting for randomness, 2 = opened, 3 = refunded
        uint64 seq;
        uint64 boughtAt;
        uint64 price;
        int256 stockPrice; // Chainlink answer at purchase (8 decimals)
        uint256 shareMult; // B20 multiplier at purchase (1e18)
        uint256 unitsPerX; // stock units (8 decimals) for a 1x card
        uint256 locked;
        bytes32 random;
        address provider;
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

    Stock[] internal _stocks;
    Series[] internal _series;
    SetDef[] internal _sets;
    mapping(uint256 => Pack) internal _packs;
    mapping(bytes32 => uint256) public packOfRequest; // keccak(provider, seq) => packId
    mapping(uint256 => Card) internal _cards;
    mapping(uint16 => uint256) public committed; // stock units owed to cards plus locked for open packs
    uint256 public pendingUsdc; // USDC of packs still waiting for randomness (refundable)
    uint256 public packCount;
    uint256 public nextCardId = 1;

    event StockAdded(uint16 indexed stockId, address token, address feed, uint8 sector, string symbol);
    event StockListed(uint16 indexed stockId, bool listed);
    event SeriesCreated(uint32 indexed seriesId, uint16 indexed stockId, uint8 cards, uint64 price, uint32[8] weights, uint32[8] multBps, bytes32 oddsHash, uint256 evBps, string name);
    event SeriesLive(uint32 indexed seriesId, bool live);
    event SetAdded(uint32 indexed setId, uint16[] stockIds, uint16 bonusBps, string name);
    event PackBought(uint256 indexed packId, uint32 indexed seriesId, address indexed to, address payer, uint64 seq, address provider, int256 stockPrice, uint256 shareMult, uint256 unitsPerX, uint256 locked);
    event PackOpened(uint256 indexed packId, bytes32 random, uint256 firstCardId, uint256 totalUnits);
    event CardMinted(uint256 indexed cardId, uint256 indexed packId, uint8 slot, uint8 rarity, uint16 stockId, uint256 units);
    event PackRefunded(uint256 indexed packId, address payer, uint64 price);
    event Redeemed(uint256 indexed cardId, address indexed holder, uint16 stockId, uint256 units);
    event SetClaimed(uint32 indexed setId, address indexed holder, uint256[] cardIds, uint256[] bonusUnits);
    event Restocked(uint16 indexed stockId, address from, uint256 units);
    event ProviderSet(address provider, uint32 callbackGas);

    error NotEntropy();
    error UnknownRequest();
    error BadSeries();
    error SeriesPaused();
    error StalePrice();
    error SoldOut(uint256 free, uint256 needed);
    error FeeUnpaid(uint256 fee);
    error NotHolder();
    error BadSet();
    error CardUsedInSet(uint256 cardId);
    error NotStuck();
    error OverFree(uint256 free);

    constructor(address owner_, IERC20 usdc_, IEntropyV2 entropy_, address provider_, string memory imageBase_)
        ERC721("Goral Cards", "GORAL")
        Ownable(owner_)
    {
        usdc = usdc_;
        entropy = entropy_;
        entropyProvider = provider_ == address(0) ? entropy_.getDefaultProvider() : provider_;
        callbackGas = 1_000_000;
        maxPriceAge = 4 days;
        stuckAfter = 1 days;
        imageBase = imageBase_;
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

    function setProvider(address provider, uint32 gas) external onlyOwner {
        entropyProvider = provider;
        callbackGas = gas;
        emit ProviderSet(provider, gas);
    }

    function setLimits(uint256 maxPriceAge_, uint256 stuckAfter_) external onlyOwner {
        maxPriceAge = maxPriceAge_;
        stuckAfter = stuckAfter_;
    }

    function setImageBase(string calldata b) external onlyOwner {
        imageBase = b;
    }

    /// Anyone can add stock to the reserve (the treasury restocks with what it bought on a DEX).
    function restock(uint16 stockId, uint256 units) external {
        _stocks[stockId].token.safeTransferFrom(msg.sender, address(this), units);
        emit Restocked(stockId, msg.sender, units);
    }

    /// Pack revenue. USDC of packs still waiting for randomness stays, so a stuck pack can always be refunded.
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

    function withdrawEth(address payable to, uint256 amount) external onlyOwner {
        (bool ok,) = to.call{value: amount}("");
        require(ok);
    }

    receive() external payable {}

    // ------------------------------------------------------------------ packs

    /// Buys a pack for `to`. Pays `price` USDC from the caller and the Entropy fee from msg.value, or from the
    /// contract's own ETH when msg.value is 0 (sponsored rips). Excess ETH is refunded.
    function buyPack(uint32 seriesId, address to, bytes32 userRandom) external payable nonReentrant returns (uint256 packId) {
        if (seriesId >= _series.length) revert BadSeries();
        Series storage s = _series[seriesId];
        if (!s.live) revert SeriesPaused();
        Stock storage st = _stocks[s.stockId];
        if (!st.listed) revert SeriesPaused();

        (int256 px, uint256 mult, uint256 unitsPerX) = _unitsPerX(s);
        uint256 locked = unitsPerX * s.multBps[RARITIES - 1] * s.cards / BPS;
        uint256 free = freeUnits(s.stockId);
        if (free < locked) revert SoldOut(free, locked);
        committed[s.stockId] += locked;

        usdc.safeTransferFrom(msg.sender, address(this), s.price);
        pendingUsdc += s.price;

        address provider = entropyProvider;
        uint256 fee = entropy.getFeeV2(provider, callbackGas);
        if (msg.value != 0 && msg.value < fee) revert FeeUnpaid(fee);
        if (msg.value == 0 && address(this).balance < fee) revert FeeUnpaid(fee);
        uint64 seq = entropy.requestV2{value: fee}(provider, userRandom, callbackGas);

        packId = ++packCount;
        _packs[packId] = Pack({
            payer: msg.sender,
            to: to == address(0) ? msg.sender : to,
            seriesId: seriesId,
            state: 1,
            seq: seq,
            boughtAt: uint64(block.timestamp),
            price: s.price,
            stockPrice: px,
            shareMult: mult,
            unitsPerX: unitsPerX,
            locked: locked,
            random: bytes32(0),
            provider: provider
        });
        packOfRequest[keccak256(abi.encode(provider, seq))] = packId;
        emit PackBought(packId, seriesId, _packs[packId].to, msg.sender, seq, provider, px, mult, unitsPerX, locked);

        if (msg.value > fee) {
            (bool ok,) = msg.sender.call{value: msg.value - fee}("");
            require(ok);
        }
    }

    /// Pyth Entropy v2 calls this with the final random number. The cards are drawn and minted here.
    function _entropyCallback(uint64 sequence, address provider, bytes32 randomNumber) external {
        if (msg.sender != address(entropy)) revert NotEntropy();
        uint256 packId = packOfRequest[keccak256(abi.encode(provider, sequence))];
        if (packId == 0 || _packs[packId].state != 1) revert UnknownRequest();
        _open(packId, randomNumber);
    }

    function _open(uint256 packId, bytes32 random) internal {
        Pack storage p = _packs[packId];
        Series storage s = _series[p.seriesId];
        p.state = 2;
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
        emit PackOpened(packId, random, first, total);
    }

    /// If randomness never arrives, the payer gets the USDC back and the lock is released.
    function refundStuck(uint256 packId) external nonReentrant {
        Pack storage p = _packs[packId];
        if (p.state != 1 || block.timestamp < p.boughtAt + stuckAfter) revert NotStuck();
        p.state = 3;
        pendingUsdc -= p.price;
        committed[_series[p.seriesId].stockId] -= p.locked;
        usdc.safeTransfer(p.payer, p.price);
        emit PackRefunded(packId, p.payer, p.price);
    }

    // ------------------------------------------------------------------ cards

    /// Burns the card and sends its stock to the holder.
    function redeem(uint256 cardId) public nonReentrant {
        address holder = ownerOf(cardId);
        if (!_isAuthorized(holder, msg.sender, cardId)) revert NotHolder();
        Card memory c = _cards[cardId];
        _burn(cardId);
        delete _cards[cardId];
        committed[c.stockId] -= c.units;
        _stocks[c.stockId].token.safeTransfer(holder, c.units);
        emit Redeemed(cardId, holder, c.stockId, c.units);
    }

    function redeemMany(uint256[] calldata cardIds) external {
        for (uint256 i; i < cardIds.length; i++) redeem(cardIds[i]);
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

    /// The rarity a random number gives a slot. Public so anyone can re-derive any card from the Entropy reveal.
    function drawRarity(uint32 seriesId, bytes32 random, uint8 slot) external view returns (uint8) {
        return _draw(_series[seriesId].weights, random, slot);
    }

    /// What a pack costs right now and whether the reserve can cover it.
    function quote(uint32 seriesId)
        external
        view
        returns (uint64 price, uint256 fee, int256 stockPrice, uint256 unitsPerX, uint256 locked, uint256 free, bool canBuy)
    {
        Series storage s = _series[seriesId];
        price = s.price;
        fee = entropy.getFeeV2(entropyProvider, callbackGas);
        (stockPrice,, unitsPerX) = _unitsPerX(s);
        locked = unitsPerX * s.multBps[RARITIES - 1] * s.cards / BPS;
        free = freeUnits(s.stockId);
        canBuy = s.live && _stocks[s.stockId].listed && free >= locked;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Card memory c = _cards[id];
        string memory sym = _stocks[c.stockId].symbol;
        string memory rn = _rarityName(c.rarity);
        uint32 m = _series[_packs[c.packId].seriesId].multBps[c.rarity];
        string memory json = string.concat(
            '{"name":"', sym, " ", rn, " #", id.toString(), '","description":"A Goral card backed 1:1 by ',
            _unitsStr(c.units), " ", sym, ' (Coinbase tokenized stock on Base). Burn it on Goral to receive the stock.",',
            '"image":"', imageBase, "/", sym, "-", uint256(c.rarity).toString(), '.png","attributes":[',
            '{"trait_type":"Stock","value":"', sym, '"},{"trait_type":"Rarity","value":"', rn, '"},',
            '{"trait_type":"Multiplier (bps)","display_type":"number","value":', uint256(m).toString(), "},",
            '{"trait_type":"Stock units (8 dp)","display_type":"number","value":', c.units.toString(), "},",
            '{"trait_type":"Pack","value":"', uint256(c.packId).toString(), '"},{"trait_type":"Set bonus used","value":"',
            c.setUsed ? "yes" : "no", '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    // ------------------------------------------------------------------ internals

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

    function _rarityName(uint8 r) internal pure returns (string memory) {
        return ["Common", "Uncommon", "Rare", "Super Rare", "Epic", "Legendary", "Mythic", "Grail"][r];
    }

    function _unitsStr(uint256 u) internal pure returns (string memory) {
        uint256 frac = u % 1e8;
        string memory f = frac.toString();
        while (bytes(f).length < 8) f = string.concat("0", f);
        return string.concat((u / 1e8).toString(), ".", f);
    }
}
