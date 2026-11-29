// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

/// @title GoralSocial: clubs and reactions for Goral, on Base.
/// @notice A club is a named group of wallets whose binders the app shows together (a shared binder). Anyone can start
/// one, join an open one, or be invited to a closed one; the founder can close or reopen it and remove members.
/// Reactions are one emoji per wallet per pack, on chain, so the community feed and the leaderboards read the same
/// numbers anyone can check. Nothing here moves money or touches cards.
interface IGoralHoldings {
    function cardsOfStock(address who, uint16 stockId) external view returns (uint256);
}

contract GoralSocial {
    uint8 public constant REACTIONS = 6; // 0 fire, 1 rocket, 2 gem, 3 skull, 4 clown, 5 goat
    uint8 public constant MAX_MEMBERS = 50;

    struct Club {
        address founder;
        bool open;
        uint16 gate; // stockId + 1 whose card holders alone may be members (0 = anyone)
        uint64 createdAt;
        string name;
        string motto;
    }

    IGoralHoldings public immutable goral;

    constructor(IGoralHoldings goral_) {
        goral = goral_;
    }

    Club[] internal _clubs;
    mapping(uint256 => address[]) internal _members;
    mapping(uint256 => mapping(address => uint256)) public memberIndex; // 1-based; 0 = not a member
    mapping(uint256 => mapping(address => bool)) public invited;
    mapping(address => uint256[]) internal _clubsOf;

    /// packId => counts per emoji; wallet => packId => emoji + 1 (0 = none)
    mapping(uint256 => uint32[6]) internal _counts;
    mapping(address => mapping(uint256 => uint8)) public reactionOf;

    event ClubCreated(uint256 indexed clubId, address indexed founder, string name, string motto, bool open, uint16 gate);
    event Removed(uint256 indexed clubId, address indexed who, bool noLongerHolds);
    event ClubOpen(uint256 indexed clubId, bool open);
    event Invited(uint256 indexed clubId, address indexed who);
    event Joined(uint256 indexed clubId, address indexed who);
    event Left(uint256 indexed clubId, address indexed who);
    event Reacted(uint256 indexed packId, address indexed who, uint8 emoji, bool on);

    error BadName();
    error NotFounder();
    error Closed();
    error AlreadyMember();
    error NotMember();
    error Full();
    error BadEmoji();
    error NotHolding(uint16 stockId);
    error StillHolds();

    /// `gate` = stockId + 1 makes it a holders' club: members must hold a Goral card of that stock, and anyone can
    /// remove a member who no longer does (`dropNonHolder`). 0 = anyone may join.
    function createClub(string calldata name, string calldata motto, bool open, uint16 gate) external returns (uint256 id) {
        uint256 n = bytes(name).length;
        if (n == 0 || n > 32 || bytes(motto).length > 80) revert BadName();
        id = _clubs.length;
        _clubs.push(Club(msg.sender, open, gate, uint64(block.timestamp), name, motto));
        emit ClubCreated(id, msg.sender, name, motto, open, gate);
        _join(id, msg.sender);
    }

    /// Whether `who` meets the club's holding rule right now.
    function eligible(uint256 clubId, address who) public view returns (bool) {
        uint16 g = _clubs[clubId].gate;
        return g == 0 || goral.cardsOfStock(who, g - 1) > 0;
    }

    /// Anyone can drop a member who no longer holds the club's stock card (sold, redeemed or sent it away).
    function dropNonHolder(uint256 clubId, address who) external {
        if (eligible(clubId, who)) revert StillHolds();
        _leave(clubId, who);
        emit Removed(clubId, who, true);
    }

    function setOpen(uint256 clubId, bool open) external {
        if (_clubs[clubId].founder != msg.sender) revert NotFounder();
        _clubs[clubId].open = open;
        emit ClubOpen(clubId, open);
    }

    function invite(uint256 clubId, address who) external {
        if (memberIndex[clubId][msg.sender] == 0) revert NotMember();
        invited[clubId][who] = true;
        emit Invited(clubId, who);
    }

    function join(uint256 clubId) external {
        Club storage c = _clubs[clubId];
        if (!c.open && !invited[clubId][msg.sender]) revert Closed();
        _join(clubId, msg.sender);
    }

    function leave(uint256 clubId) external {
        _leave(clubId, msg.sender);
    }

    function remove(uint256 clubId, address who) external {
        if (_clubs[clubId].founder != msg.sender || who == msg.sender) revert NotFounder();
        _leave(clubId, who);
        emit Removed(clubId, who, false);
    }

    /// Sets, changes or clears (`emoji` = 255) the caller's reaction to a pack.
    function react(uint256 packId, uint8 emoji) external {
        uint8 prev = reactionOf[msg.sender][packId];
        if (prev != 0) {
            _counts[packId][prev - 1] -= 1;
            emit Reacted(packId, msg.sender, prev - 1, false);
        }
        if (emoji == 255) {
            reactionOf[msg.sender][packId] = 0;
            return;
        }
        if (emoji >= REACTIONS) revert BadEmoji();
        reactionOf[msg.sender][packId] = emoji + 1;
        _counts[packId][emoji] += 1;
        emit Reacted(packId, msg.sender, emoji, true);
    }

    // ------------------------------------------------------------------ views

    function clubCount() external view returns (uint256) {
        return _clubs.length;
    }

    function club(uint256 id) external view returns (Club memory c, address[] memory members) {
        return (_clubs[id], _members[id]);
    }

    function clubsOf(address who) external view returns (uint256[] memory) {
        return _clubsOf[who];
    }

    function counts(uint256 packId) external view returns (uint32[6] memory) {
        return _counts[packId];
    }

    function countsMany(uint256[] calldata packIds) external view returns (uint32[6][] memory out) {
        out = new uint32[6][](packIds.length);
        for (uint256 i; i < packIds.length; i++) out[i] = _counts[packIds[i]];
    }

    // ------------------------------------------------------------------ internals

    function _join(uint256 clubId, address who) internal {
        uint16 g = _clubs[clubId].gate;
        if (g != 0 && goral.cardsOfStock(who, g - 1) == 0) revert NotHolding(g - 1);
        if (memberIndex[clubId][who] != 0) revert AlreadyMember();
        if (_members[clubId].length >= MAX_MEMBERS) revert Full();
        _members[clubId].push(who);
        memberIndex[clubId][who] = _members[clubId].length;
        _clubsOf[who].push(clubId);
        emit Joined(clubId, who);
    }

    function _leave(uint256 clubId, address who) internal {
        uint256 i = memberIndex[clubId][who];
        if (i == 0) revert NotMember();
        address[] storage m = _members[clubId];
        address last = m[m.length - 1];
        m[i - 1] = last;
        memberIndex[clubId][last] = i;
        m.pop();
        memberIndex[clubId][who] = 0;
        uint256[] storage cs = _clubsOf[who];
        for (uint256 k; k < cs.length; k++) {
            if (cs[k] == clubId) {
                cs[k] = cs[cs.length - 1];
                cs.pop();
                break;
            }
        }
        emit Left(clubId, who);
    }
}
