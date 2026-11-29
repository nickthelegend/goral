// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Goral} from "./Goral.sol";
import {IVRFCoordinatorV2Plus, VRFV2PlusClient} from "./interfaces/External.sol";

/// @title GoralCircles: Secret Santa with Goral stock packs.
/// @notice A circle collects one sealed Goral pack from each member (bought through Goral, so its stock is locked the
/// moment you join). When joining closes, Chainlink VRF v2.5 picks a single cycle through the members (Sattolo's
/// shuffle), so everyone receives exactly one pack and nobody receives their own. Each pack is re-gifted to its
/// receiver, who rips it in Goral. Fewer than three members, or no randomness within `stuckAfter`: everyone is refunded.
/// No owner: nobody can change a circle, the coordinator or the gas lane after deployment.
contract GoralCircles is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant MAX_MEMBERS = 20;
    uint256 public constant STUCK_AFTER = 1 days;

    Goral public immutable goral;
    IERC20 public immutable usdc;
    IVRFCoordinatorV2Plus public immutable coordinator;
    bytes32 public immutable keyHash;
    uint256 public immutable subId;
    bool public immutable nativePayment;

    struct Circle {
        uint32 seriesId;
        uint8 state; // 0 joining, 1 drawing, 2 dealt, 3 cancelled
        uint64 joinUntil;
        uint64 drawAt;
        address host;
        uint256 requestId;
        string name;
    }

    Circle[] internal _circles;
    mapping(uint256 => address[]) internal _members;
    mapping(uint256 => uint256[]) internal _packs; // parallel to _members
    mapping(uint256 => mapping(address => bool)) public inCircle;
    mapping(uint256 => uint256) public circleOfRequest; // requestId => circleId + 1

    event CircleCreated(uint256 indexed circleId, uint32 indexed seriesId, address indexed host, uint64 joinUntil, string name);
    event CircleJoined(uint256 indexed circleId, address indexed member, uint256 packId);
    event CircleDrawRequested(uint256 indexed circleId, uint256 indexed requestId);
    event CircleDealt(uint256 indexed circleId, bytes32 random, address[] givers, address[] receivers, uint256[] packIds);
    event CircleCancelled(uint256 indexed circleId);

    error BadCircle();
    error NotCoordinator();
    error UnknownRequest();
    error NotStuck();

    constructor(Goral goral_, IVRFCoordinatorV2Plus coordinator_, bytes32 keyHash_, uint256 subId_, bool nativePayment_) {
        goral = goral_;
        usdc = goral_.usdc();
        coordinator = coordinator_;
        keyHash = keyHash_;
        subId = subId_;
        nativePayment = nativePayment_;
    }

    function createCircle(uint32 seriesId, uint64 joinUntil, string calldata name) external returns (uint256 id) {
        if (seriesId >= goral.seriesCount() || joinUntil <= block.timestamp || bytes(name).length == 0 || bytes(name).length > 40) revert BadCircle();
        id = _circles.length;
        _circles.push(Circle(seriesId, 0, joinUntil, 0, msg.sender, 0, name));
        emit CircleCreated(id, seriesId, msg.sender, joinUntil, name);
    }

    /// Pays for one sealed pack of the circle's series (approve this contract for the pack price in USDC first).
    function joinCircle(uint256 circleId) external nonReentrant returns (uint256 packId) {
        Circle storage c = _circles[circleId];
        if (c.state != 0 || block.timestamp >= c.joinUntil || inCircle[circleId][msg.sender] || _members[circleId].length >= MAX_MEMBERS) revert BadCircle();
        inCircle[circleId][msg.sender] = true;
        uint64 price = goral.series(c.seriesId).price;
        usdc.safeTransferFrom(msg.sender, address(this), price);
        usdc.forceApprove(address(goral), price);
        packId = goral.giftPack(c.seriesId, address(this), 0);
        _members[circleId].push(msg.sender);
        _packs[circleId].push(packId);
        emit CircleJoined(circleId, msg.sender, packId);
    }

    /// After joining closes, anyone starts the deal. Fewer than three members: the circle is cancelled and refunded.
    function drawCircle(uint256 circleId) external nonReentrant {
        Circle storage c = _circles[circleId];
        if (c.state != 0 || block.timestamp < c.joinUntil) revert BadCircle();
        if (_members[circleId].length < 3) return _cancel(circleId);
        c.state = 1;
        c.drawAt = uint64(block.timestamp);
        uint256 rid = coordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subId,
                requestConfirmations: 3,
                callbackGasLimit: 1_500_000,
                numWords: 1,
                extraArgs: VRFV2PlusClient._argsToBytes(VRFV2PlusClient.ExtraArgsV1({nativePayment: nativePayment}))
            })
        );
        c.requestId = rid;
        circleOfRequest[rid] = circleId + 1;
        emit CircleDrawRequested(circleId, rid);
    }

    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external {
        if (msg.sender != address(coordinator)) revert NotCoordinator();
        uint256 k = circleOfRequest[requestId];
        if (k == 0 || _circles[k - 1].state != 1) revert UnknownRequest();
        delete circleOfRequest[requestId];
        _deal(k - 1, bytes32(randomWords[0]));
    }

    /// A deal that never got randomness: everyone is refunded after STUCK_AFTER.
    function cancelStuck(uint256 circleId) external nonReentrant {
        Circle storage c = _circles[circleId];
        if (c.state != 1 || block.timestamp < c.drawAt + STUCK_AFTER) revert NotStuck();
        delete circleOfRequest[c.requestId];
        _cancel(circleId);
    }

    // ------------------------------------------------------------------ views

    function circleCount() external view returns (uint256) {
        return _circles.length;
    }

    function circle(uint256 id) external view returns (Circle memory c, address[] memory members, uint256[] memory packIds) {
        return (_circles[id], _members[id], _packs[id]);
    }

    /// The deal for `n` members and a random word: member k receives the pack of member order[k] (one cycle, so never
    /// their own). Public so anyone can redo it from the VRF fulfillment.
    function dealOrder(bytes32 random, uint256 n) public pure returns (uint256[] memory order) {
        order = new uint256[](n);
        for (uint256 i; i < n; i++) order[i] = i;
        for (uint256 i = n - 1; i > 0; i--) {
            uint256 j = uint256(keccak256(abi.encode(random, i))) % i;
            (order[i], order[j]) = (order[j], order[i]);
        }
    }

    // ------------------------------------------------------------------ internals

    function _deal(uint256 circleId, bytes32 random) internal {
        address[] storage m = _members[circleId];
        uint256[] storage ps = _packs[circleId];
        uint256 n = m.length;
        uint256[] memory order = dealOrder(random, n);
        address[] memory givers = new address[](n);
        address[] memory receivers = new address[](n);
        uint256[] memory packIds = new uint256[](n);
        for (uint256 k; k < n; k++) {
            packIds[k] = ps[order[k]];
            givers[k] = m[order[k]];
            receivers[k] = m[k];
            goral.regift(packIds[k], m[k]);
        }
        _circles[circleId].state = 2;
        emit CircleDealt(circleId, random, givers, receivers, packIds);
    }

    function _cancel(uint256 circleId) internal {
        _circles[circleId].state = 3;
        address[] storage m = _members[circleId];
        uint256[] storage ps = _packs[circleId];
        for (uint256 i; i < m.length; i++) {
            uint256 before = usdc.balanceOf(address(this));
            goral.cancelSealed(ps[i]);
            usdc.safeTransfer(m[i], usdc.balanceOf(address(this)) - before);
        }
        emit CircleCancelled(circleId);
    }
}
