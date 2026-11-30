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
abstract contract GoralState is ERC721, Ownable2Step, ReentrancyGuard {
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

    struct Drop {
        uint64 startsAt;
        uint64 endsAt;
        uint32 cap;
        uint32 issued;
    }
    mapping(uint32 => Drop) public drops;
    uint32 public constant INPUT_WEIGHT = ODDS_DENOM / 5;
    mapping(uint256 => uint256[5]) internal _tradeInputs;
    event TradeStarted(uint256 indexed packId, address indexed holder, uint256[5] inputs);
    event TradeSelected(uint256 indexed packId, uint256 indexed source, uint32 seriesId);
    event DropCreated(uint32 indexed seriesId, uint64 startsAt, uint64 endsAt, uint32 cap);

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

    /// Stock units held that back no card and no open pack.
    function freeUnits(uint16 stockId) public view returns (uint256) {
        uint256 bal = _stocks[stockId].token.balanceOf(address(this));
        uint256 c = committed[stockId];
        return bal > c ? bal - c : 0;
    }

}
