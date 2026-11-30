// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {GoralBadges} from "../src/GoralBadges.sol";
import {GoralMarket} from "../src/GoralMarket.sol";
import {GoralState} from "../src/GoralState.sol";
import {Goral} from "../src/Goral.sol";
import {GoralSocial, IGoralHoldings} from "../src/GoralSocial.sol";
import {GoralCircles} from "../src/GoralCircles.sol";
import {GoralRenderer} from "../src/GoralRenderer.sol";
import {IVRFCoordinatorV2Plus, IAggregatorV3, IB20} from "../src/interfaces/External.sol";

/// The coordinator pieces the tests drive (VRFCoordinatorV2_5.sol).
interface ICoordinator {
    struct Proof {
        uint256[2] pk;
        uint256[2] gamma;
        uint256 c;
        uint256 s;
        uint256 seed;
        address uWitness;
        uint256[2] cGammaWitness;
        uint256[2] sHashWitness;
        uint256 zInv;
    }

    struct RequestCommitmentV2Plus {
        uint64 blockNum;
        uint256 subId;
        uint32 callbackGasLimit;
        uint32 numWords;
        address sender;
        bytes extraArgs;
    }

    function owner() external view returns (address);
    function registerProvingKey(uint256[2] calldata publicProvingKey, uint64 maxGas) external;
    function createSubscription() external returns (uint256 subId);
    function addConsumer(uint256 subId, address consumer) external;
    function fundSubscriptionWithNative(uint256 subId) external payable;
    function fulfillRandomWords(Proof memory proof, RequestCommitmentV2Plus memory rc, bool onlyPremium) external returns (uint96);
}

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// Every test runs on a fork of Base mainnet against the real contracts: Circle's USDC, Coinbase's B20 stocks, the
/// Chainlink equity feeds, Chainlink's VRFCoordinatorV2_5 and Uniswap v3. No mocks, no pranked callbacks.
/// Chainlink's VRF nodes don't watch a fork, so the tests register their own proving key on the real coordinator
/// (impersonating its owner, fork only), and fulfill each request with a real VRF proof made by
/// packages/core/src/vrf.ts over ffi. The coordinator verifies that proof on chain before it calls Goral.
contract GoralForkTest is Test {
    uint256 constant FORK_BLOCK = 63_731_900;

    IERC20 constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    ICoordinator constant VRF = ICoordinator(0xd5D517aBE5cF79B7e95eC98dB0f0277788aFF634);
    ISwapRouter02 constant ROUTER = ISwapRouter02(0x2626664c2603336E57B271c5C0b26F421741e481);

    // Coinbase tokenized stocks (B20) and their Chainlink feeds on Base, from api.coinbase.com/v1/tokenized-stocks
    IERC20 constant NVDA = IERC20(0xb20000000000000000000078ee7ce2fE4908108C);
    IAggregatorV3 constant NVDA_FEED = IAggregatorV3(0x04689a41629776563E6822F76f2e57D148d28513);
    IERC20 constant AAPL = IERC20(0xb200000000000000000000C2e324d24d7eEcd1fb);
    IAggregatorV3 constant AAPL_FEED = IAggregatorV3(0x787f13dEa48Db0897CbCDD985de77809D837F988);

    bytes32 constant REQUESTED = keccak256("RandomWordsRequested(bytes32,uint256,uint256,uint256,uint16,uint32,uint32,bytes,address)");
    // a throwaway fork-only proving key (never on mainnet, holds nothing)
    uint256 constant VRF_SK = uint256(keccak256("goral fork vrf proving key")) % 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141;

    address USDC_HOLDER;
    address NVDA_HOLDER;
    address AAPL_HOLDER;

    Goral goral;
    GoralCircles circles;
    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    Vm.Wallet alice = vm.createWallet("goral fork alice");
    Vm.Wallet bob = vm.createWallet("goral fork bob");
    Vm.Wallet carol = vm.createWallet("goral fork carol");
    Vm.Wallet dave = vm.createWallet("goral fork dave");

    uint256[2] pk;
    bytes32 keyHash;
    uint256 subId;
    uint256 nonce;
    uint16 nvdaId;
    uint16 aaplId;
    uint32 nvdaSeries;
    uint32 aaplSeries;
    uint32 chipsSet;

    uint32[8] W = [uint32(712_780), 200_000, 60_000, 16_000, 10_000, 1_000, 200, 20];
    uint32[8] M = [uint32(5_000), 10_000, 20_000, 50_000, 100_000, 250_000, 1_000_000, 10_000_000];

    struct Req {
        uint256 requestId;
        uint256 preSeed;
        uint64 blockNum;
        uint32 gas;
        uint32 numWords;
        bytes extraArgs;
        address sender;
    }

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org")), FORK_BLOCK);
        USDC_HOLDER = vm.envOr("GORAL_USDC_HOLDER", address(0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB));
        NVDA_HOLDER = vm.envOr("GORAL_NVDA_HOLDER", address(0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC));
        AAPL_HOLDER = vm.envOr("GORAL_AAPL_HOLDER", address(0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6));

        // our own proving key on Chainlink's coordinator (fork only), and a native-funded subscription
        Vm.Wallet memory k = vm.createWallet(VRF_SK);
        pk = [k.publicKeyX, k.publicKeyY];
        keyHash = keccak256(abi.encode(pk));
        vm.prank(VRF.owner());
        VRF.registerProvingKey(pk, 1_000 gwei);
        vm.deal(owner, 20 ether);
        vm.startPrank(owner);
        subId = VRF.createSubscription();
        VRF.fundSubscriptionWithNative{value: 10 ether}(subId);
        goral = new Goral(owner, USDC, IVRFCoordinatorV2Plus(address(VRF)), keyHash, subId);
        VRF.addConsumer(subId, address(goral));
        circles = new GoralCircles(goral, IVRFCoordinatorV2Plus(address(VRF)), keyHash, subId, true);
        VRF.addConsumer(subId, address(circles));
        goral.setRenderer(new GoralRenderer(goral, "https://goral.cards/art"));
        nvdaId = goral.addStock(NVDA, NVDA_FEED, 1, "NVDA");
        aaplId = goral.addStock(AAPL, AAPL_FEED, 0, "AAPL");
        nvdaSeries = goral.createSeries(nvdaId, 5, 1e6, W, M, "NVIDIA Foil");
        aaplSeries = goral.createSeries(aaplId, 3, 1e6, W, M, "Apple Foil");
        uint16[] memory ids = new uint16[](2);
        ids[0] = nvdaId;
        ids[1] = aaplId;
        chipsSet = goral.addSet(ids, 1_000, "Silicon Valley");
        goral.setSellRouter(address(ROUTER), true);
        vm.stopPrank();

        _stockUp(NVDA, NVDA_HOLDER, nvdaId);
        _stockUp(AAPL, AAPL_HOLDER, aaplId);

        Vm.Wallet[4] memory ws = [alice, bob, carol, dave];
        for (uint256 i; i < 4; i++) {
            vm.prank(USDC_HOLDER);
            USDC.transfer(ws[i].addr, 200e6);
            vm.startPrank(ws[i].addr);
            USDC.approve(address(goral), type(uint256).max);
            USDC.approve(address(circles), type(uint256).max);
            vm.stopPrank();
        }
    }

    /// Fills the vault with real stock: a tenth of what the Aerodrome CL pool holds, moved on the fork only (the pool is
    /// impersonated), then `restock`. On mainnet the treasury buys the stock on a DEX and restocks the same way.
    function _stockUp(IERC20 t, address holder, uint16 id) internal {
        uint256 amt = t.balanceOf(holder) / 10;
        vm.startPrank(holder);
        t.approve(address(goral), amt);
        goral.restock(id, amt);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ VRF helpers

    function _lastRequest(Vm.Log[] memory logs) internal view returns (Req memory r) {
        for (uint256 i = logs.length; i > 0; i--) {
            Vm.Log memory l = logs[i - 1];
            if (l.emitter == address(VRF) && l.topics[0] == REQUESTED) {
                uint16 conf;
                (r.requestId, r.preSeed, conf, r.gas, r.numWords, r.extraArgs) = abi.decode(l.data, (uint256, uint256, uint16, uint32, uint32, bytes));
                r.blockNum = uint64(block.number);
                r.sender = address(uint160(uint256(l.topics[3])));
                return r;
            }
        }
        revert("no VRF request");
    }

    function _proof(Req memory r, bytes32 blockHash) internal returns (ICoordinator.Proof memory p) {
        string[] memory cmd = new string[](6);
        cmd[0] = "../core/node_modules/.bin/tsx";
        cmd[1] = "../core/src/vrf-cli.ts";
        cmd[2] = vm.toString(bytes32(VRF_SK));
        cmd[3] = vm.toString(r.preSeed);
        cmd[4] = vm.toString(blockHash);
        cmd[5] = vm.toString(++nonce + 1);
        p = abi.decode(vm.ffi(cmd), (ICoordinator.Proof));
    }

    /// Waits three blocks and fulfills the request through the coordinator with a real proof.
    function _fulfill(Req memory r) internal {
        bytes32 bh = keccak256(abi.encode("fork block", r.blockNum));
        vm.setBlockhash(r.blockNum, bh);
        vm.roll(r.blockNum + 3);
        ICoordinator.Proof memory p = _proof(r, bh);
        vm.prank(keeper);
        VRF.fulfillRandomWords(p, ICoordinator.RequestCommitmentV2Plus(r.blockNum, subId, r.gas, r.numWords, r.sender, r.extraArgs), false);
    }

    function _rip(Vm.Wallet memory who, uint32 seriesId) internal returns (uint256 packId, bytes32 random) {
        vm.recordLogs();
        vm.prank(who.addr);
        packId = goral.buyPack(seriesId, who.addr);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        random = goral.pack(packId).random;
    }

    // ------------------------------------------------------------------ packs

    function test_rip_drawsFromChainlinkVrfAndBacksEveryCard() public {
        uint256 bal0 = USDC.balanceOf(alice.addr);
        uint256 committed0 = goral.committed(nvdaId);
        vm.recordLogs();
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack(nvdaSeries, alice.addr);
        Req memory r = _lastRequest(vm.getRecordedLogs());
        assertEq(goral.pack(packId).requestId, r.requestId, "request recorded");
        assertEq(r.requestId, uint256(keccak256(abi.encode(keyHash, r.preSeed))), "requestId = keccak(keyHash, preSeed)");
        assertEq(USDC.balanceOf(alice.addr), bal0 - 1e6, "paid one dollar, no ETH fee");
        _fulfill(r);

        Goral.Pack memory p = goral.pack(packId);
        assertEq(p.state, 2);
        (, int256 px,,,) = NVDA_FEED.latestRoundData();
        assertEq(p.stockPrice, px, "Chainlink price recorded");
        assertEq(p.shareMult, IB20(address(NVDA)).multiplier(), "B20 multiplier recorded");

        uint256 total;
        for (uint256 id = 1; id <= 5; id++) {
            Goral.Card memory c = goral.card(id);
            assertEq(goral.ownerOf(id), alice.addr);
            assertEq(c.rarity, goral.drawRarity(nvdaSeries, p.random, c.slot), "anyone can re-derive the rarity");
            assertEq(c.units, p.unitsPerX * M[c.rarity] / 10_000, "units = base x multiplier");
            total += c.units;
        }
        assertEq(goral.committed(nvdaId), committed0 + total, "only the drawn stock stays committed");
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId), "fully backed");
    }

    function test_randomWordIsTheVrfOutputWord() public {
        vm.recordLogs();
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack(nvdaSeries, alice.addr);
        Req memory r = _lastRequest(vm.getRecordedLogs());
        bytes32 bh = keccak256(abi.encode("fork block", r.blockNum));
        vm.setBlockhash(r.blockNum, bh);
        vm.roll(r.blockNum + 3);
        ICoordinator.Proof memory pr = _proof(r, bh);
        vm.prank(keeper);
        VRF.fulfillRandomWords(pr, ICoordinator.RequestCommitmentV2Plus(r.blockNum, subId, r.gas, r.numWords, r.sender, r.extraArgs), false);
        // output = keccak(abi.encode(3, gamma)); word[0] = keccak(abi.encode(output, 0))
        uint256 output = uint256(keccak256(abi.encode(uint256(3), pr.gamma)));
        assertEq(goral.pack(packId).random, keccak256(abi.encode(output, uint256(0))));
    }

    function test_attack_forgedProofRejectedByCoordinator() public {
        vm.recordLogs();
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack(nvdaSeries, alice.addr);
        Req memory r = _lastRequest(vm.getRecordedLogs());
        bytes32 bh = keccak256(abi.encode("fork block", r.blockNum));
        vm.setBlockhash(r.blockNum, bh);
        vm.roll(r.blockNum + 3);
        ICoordinator.Proof memory pr = _proof(r, bh);
        pr.s += 1; // anyone trying to pick the outcome
        vm.expectRevert();
        VRF.fulfillRandomWords(pr, ICoordinator.RequestCommitmentV2Plus(r.blockNum, subId, r.gas, r.numWords, r.sender, r.extraArgs), false);
        assertEq(goral.pack(packId).state, 1, "still waiting");
    }

    function test_attack_onlyCoordinatorCanFulfil() public {
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack(nvdaSeries, alice.addr);
        uint256[] memory words = new uint256[](1);
        words[0] = 1;
        uint256 rid = goral.pack(packId).requestId;
        vm.expectRevert(GoralState.NotCoordinator.selector);
        goral.rawFulfillRandomWords(rid, words);
        vm.prank(address(VRF));
        vm.expectRevert(GoralState.UnknownRequest.selector);
        goral.rawFulfillRandomWords(rid + 1, words);
    }

    function test_unitsMatchDollarValue() public {
        (uint256 packId,) = _rip(alice, nvdaSeries);
        Goral.Pack memory p = goral.pack(packId);
        uint256 usd6 = p.unitsPerX * uint256(p.stockPrice) * p.shareMult / 1e18 / 1e10;
        assertApproxEqAbs(usd6, 200_000, 2, "a 1x card holds $0.20 of NVDA at the Chainlink price");
    }

    function test_oddsFrozenAndEvPublished() public view {
        assertEq(goral.expectedValueBps(nvdaSeries), 9213);
        assertEq(goral.series(nvdaSeries).oddsHash, keccak256(abi.encode(W, M)));
    }

    function test_createSeries_rejectsBadOdds() public {
        uint32[8] memory w = W;
        w[0] += 1;
        vm.prank(owner);
        vm.expectRevert(GoralState.BadSeries.selector);
        goral.createSeries(nvdaId, 5, 1e6, w, M, "bad");
        uint32[8] memory m = M;
        m[3] = 1;
        vm.prank(owner);
        vm.expectRevert(GoralState.BadSeries.selector);
        goral.createSeries(nvdaId, 5, 1e6, W, m, "bad");
        vm.prank(alice.addr);
        vm.expectRevert();
        goral.createSeries(nvdaId, 5, 1e6, W, M, "not owner");
    }

    function test_soldOut_whenReserveCannotCoverFiveGrails() public {
        (,,, uint256 locked, uint256 free,) = goral.quote(nvdaSeries);
        vm.prank(owner);
        goral.withdrawFreeStock(nvdaId, owner, free - locked + 1);
        (,,,,, bool canBuy) = goral.quote(nvdaSeries);
        assertFalse(canBuy);
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.SoldOut.selector, locked - 1, locked));
        goral.buyPack(nvdaSeries, alice.addr);
    }

    function test_giftPack_unlockNow_expiresSixtyDaysAfterGiving() public {
        vm.prank(alice.addr);
        uint256 packId = goral.giftPack(nvdaSeries, bob.addr, 0);
        assertEq(goral.pack(packId).unlockAt, block.timestamp, "0 means now");
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.Locked.selector, uint64(block.timestamp + 60 days)));
        goral.reclaimGift(packId);
    }

    function test_refundStuckGift_paysTheRecipient() public {
        vm.prank(alice.addr);
        uint256 packId = goral.giftPack(nvdaSeries, bob.addr, 0);
        vm.prank(bob.addr);
        goral.ripGift(packId);
        uint256 b0 = USDC.balanceOf(bob.addr);
        vm.warp(block.timestamp + 1 days);
        goral.refundStuck(packId);
        assertEq(USDC.balanceOf(bob.addr), b0 + 1e6, "the gift was bob's, so its price is");
    }

    function test_refundStuckPack() public {
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack(nvdaSeries, alice.addr);
        vm.expectRevert(GoralState.NotStuck.selector);
        goral.refundStuck(packId);
        uint256 bal = USDC.balanceOf(alice.addr);
        uint256 committed0 = goral.committed(nvdaId);
        vm.warp(block.timestamp + 1 days);
        goral.refundStuck(packId);
        assertEq(USDC.balanceOf(alice.addr), bal + 1e6);
        assertEq(goral.committed(nvdaId), committed0 - goral.pack(packId).locked);
        assertEq(goral.pendingUsdc(), 0);
    }

    function test_stalePriceRefused() public {
        vm.warp(block.timestamp + 5 days);
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.StalePrice.selector);
        goral.buyPack(nvdaSeries, alice.addr);
    }

    function test_pausedSeriesRefused() public {
        vm.prank(owner);
        goral.setSeriesLive(nvdaSeries, false);
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.SeriesPaused.selector);
        goral.buyPack(nvdaSeries, alice.addr);
    }

    function test_manyPacks_stayFullyBacked() public {
        for (uint256 i; i < 8; i++) _rip(i % 2 == 0 ? alice : bob, nvdaSeries);
        uint256 sum;
        for (uint256 id = 1; id <= 40; id++) sum += goral.card(id).units;
        assertEq(goral.committed(nvdaId), sum, "committed = every card's stock, nothing locked");
        assertGe(NVDA.balanceOf(address(goral)), sum);
    }

    // ------------------------------------------------------------------ cards

    function test_redeem_burnsCardAndPaysStock() public {
        _rip(alice, nvdaSeries);
        Goral.Card memory c = goral.card(1);
        uint256 before = NVDA.balanceOf(alice.addr);
        vm.prank(bob.addr);
        vm.expectRevert(GoralState.NotHolder.selector);
        goral.redeem(1);
        vm.prank(alice.addr);
        goral.redeem(1);
        assertEq(NVDA.balanceOf(alice.addr), before + c.units, "stock delivered");
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId));
    }

    function test_trade_thenNewHolderRedeems() public {
        _rip(alice, nvdaSeries);
        Goral.Card memory c = goral.card(2);
        vm.prank(alice.addr);
        goral.transferFrom(alice.addr, bob.addr, 2);
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.NotHolder.selector);
        goral.redeem(2);
        uint256 before = NVDA.balanceOf(bob.addr);
        vm.prank(bob.addr);
        goral.redeem(2);
        assertEq(NVDA.balanceOf(bob.addr), before + c.units);
    }

    function _sellData(uint256 units, uint256 minOut) internal view returns (bytes memory) {
        return abi.encodeCall(ROUTER.exactInputSingle, (ISwapRouter02.ExactInputSingleParams(address(NVDA), address(USDC), 3000, address(goral), units, minOut, 0)));
    }

    function test_sellCard_paysUsdcFromARealSwap() public {
        _rip(alice, nvdaSeries);
        Goral.Card memory c = goral.card(1);
        uint256 committed0 = goral.committed(nvdaId);
        uint256 bal0 = USDC.balanceOf(alice.addr);
        uint256 pending0 = goral.pendingUsdc();
        vm.prank(alice.addr);
        uint256 got = goral.sellCard(1, address(ROUTER), _sellData(c.units, 0), 1);
        assertGt(got, 0, "USDC came back");
        assertEq(USDC.balanceOf(alice.addr), bal0 + got, "holder paid");
        assertEq(goral.committed(nvdaId), committed0 - c.units, "the card's stock left the commitment");
        assertEq(goral.pendingUsdc(), pending0);
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId), "still fully backed");
    }

    function test_sellCard_slippageAndRouterGuards() public {
        _rip(alice, nvdaSeries);
        Goral.Card memory c = goral.card(1);
        vm.prank(alice.addr);
        vm.expectRevert();
        goral.sellCard(1, address(ROUTER), _sellData(c.units, 0), 1_000e6); // asks far more than the stock is worth
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.BadRouter.selector);
        goral.sellCard(1, address(USDC), "", 0);
        vm.prank(alice.addr);
        vm.expectRevert(); // spending more than the card's own units is impossible: the approval is exactly the units
        goral.sellCard(1, address(ROUTER), _sellData(c.units * 2, 0), 0);
        vm.prank(bob.addr);
        vm.expectRevert(GoralState.NotHolder.selector);
        goral.sellCard(1, address(ROUTER), _sellData(c.units, 0), 0);
        assertEq(goral.ownerOf(1), alice.addr, "card untouched after every failed sale");
    }

    function test_claimSet_growsEachCard() public {
        _rip(alice, nvdaSeries); // cards 1..5
        _rip(alice, aaplSeries); // cards 6..8
        uint256[] memory ids = new uint256[](2);
        ids[0] = 1;
        ids[1] = 6;
        uint256 u1 = goral.card(1).units;
        uint256 u6 = goral.card(6).units;
        vm.prank(alice.addr);
        goral.claimSet(chipsSet, ids);
        assertEq(goral.card(1).units, u1 + u1 / 10, "+10% NVDA");
        assertEq(goral.card(6).units, u6 + u6 / 10, "+10% AAPL");
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.CardUsedInSet.selector, 1));
        goral.claimSet(chipsSet, ids);
    }

    function test_attack_ownerCannotTakeBackedStockOrPendingUsdc() public {
        _rip(alice, nvdaSeries);
        uint256 free = goral.freeUnits(nvdaId);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(GoralState.OverFree.selector, free));
        goral.withdrawFreeStock(nvdaId, owner, free + 1);
        vm.prank(bob.addr);
        goral.buyPack(nvdaSeries, bob.addr);
        uint256 freeUsdc = USDC.balanceOf(address(goral)) - 1e6;
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(GoralState.OverFree.selector, freeUsdc));
        goral.withdrawUsdc(owner, freeUsdc + 1);
    }

    // ------------------------------------------------------------------ gifts

    function test_giftPack_sealedUntilUnlock_thenRecipientRips() public {
        uint64 unlock = uint64(block.timestamp + 3 days);
        vm.prank(alice.addr);
        uint256 packId = goral.giftPack(nvdaSeries, bob.addr, unlock);
        assertEq(goral.pack(packId).state, 0, "sealed");
        vm.prank(bob.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.Locked.selector, unlock));
        goral.ripGift(packId);
        vm.warp(unlock);
        vm.prank(carol.addr);
        vm.expectRevert(GoralState.NotRecipient.selector); // not the recipient: ineligible
        goral.ripGift(packId);
        vm.recordLogs();
        vm.prank(bob.addr);
        goral.ripGift(packId);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        assertEq(goral.ownerOf(1), bob.addr, "the recipient owns the cards");
        assertEq(goral.pack(packId).payer, alice.addr, "the giver paid");
    }

    function test_giftPack_expiredRefundsTheGiverCleanly() public {
        uint64 unlock = uint64(block.timestamp + 1 days);
        uint256 bal0 = USDC.balanceOf(alice.addr);
        uint256 committed0 = goral.committed(nvdaId);
        vm.prank(alice.addr);
        uint256 packId = goral.giftPack(nvdaSeries, bob.addr, unlock);
        vm.warp(unlock + 30 days);
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.Locked.selector, unlock + 60 days));
        goral.reclaimGift(packId);
        vm.warp(unlock + 60 days);
        vm.prank(bob.addr);
        vm.expectRevert(GoralState.BadState.selector);
        goral.reclaimGift(packId); // only the giver
        vm.prank(alice.addr);
        goral.reclaimGift(packId);
        assertEq(USDC.balanceOf(alice.addr), bal0, "the giver got every cent back");
        assertEq(goral.committed(nvdaId), committed0, "the lock released");
        assertEq(goral.pendingUsdc(), 0);
        vm.prank(bob.addr);
        vm.expectRevert(GoralState.BadState.selector);
        goral.ripGift(packId); // nothing left to rip
    }

    function test_giftCard_timeLocked_claimOrCancel() public {
        _rip(alice, nvdaSeries);
        uint64 unlock = uint64(block.timestamp + 7 days);
        vm.prank(alice.addr);
        goral.giftCard(1, bob.addr, unlock);
        assertEq(goral.ownerOf(1), address(goral), "held in escrow");
        vm.prank(bob.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.Locked.selector, unlock));
        goral.claimCard(1);
        vm.warp(unlock);
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.Locked.selector, unlock));
        goral.cancelCardGift(1); // too late to take it back
        vm.prank(bob.addr);
        goral.claimCard(1);
        assertEq(goral.ownerOf(1), bob.addr);
        // a second gift, taken back before it unlocks
        vm.prank(alice.addr);
        goral.giftCard(2, carol.addr, uint64(block.timestamp + 1 days));
        vm.prank(alice.addr);
        goral.cancelCardGift(2);
        assertEq(goral.ownerOf(2), alice.addr);
    }

    // ------------------------------------------------------------------ Secret Santa

    function test_secretSanta_dealsEveryPackToSomeoneElse() public {
        vm.prank(alice.addr);
        uint256 cid = circles.createCircle(nvdaSeries, uint64(block.timestamp + 1 days), "Desk Santa");
        Vm.Wallet[4] memory ws = [alice, bob, carol, dave];
        uint256[4] memory packIds;
        for (uint256 i; i < 4; i++) {
            vm.prank(ws[i].addr);
            packIds[i] = circles.joinCircle(cid);
            assertEq(goral.pack(packIds[i]).state, 0, "a sealed pack, stock locked at join");
        }
        vm.prank(alice.addr);
        vm.expectRevert(GoralCircles.BadCircle.selector);
        circles.joinCircle(cid); // once each
        vm.expectRevert(GoralCircles.BadCircle.selector);
        circles.drawCircle(cid); // joining still open
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.NotRecipient.selector);
        goral.regift(packIds[0], alice.addr); // members can't grab a pack: the circle holds them
        vm.warp(block.timestamp + 1 days);
        vm.recordLogs();
        circles.drawCircle(cid);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        (GoralCircles.Circle memory c, address[] memory members,) = circles.circle(cid);
        assertEq(c.state, 2, "dealt");
        bool[4] memory got;
        for (uint256 i; i < 4; i++) {
            Goral.Pack memory p = goral.pack(packIds[i]);
            assertTrue(p.to != members[i], "nobody gets their own pack");
            for (uint256 j; j < 4; j++) if (p.to == ws[j].addr) got[j] = true;
        }
        for (uint256 j; j < 4; j++) assertTrue(got[j], "everyone receives exactly one");
        // a receiver rips the pack they were dealt
        Goral.Pack memory first = goral.pack(packIds[0]);
        vm.recordLogs();
        vm.prank(first.to);
        goral.ripGift(packIds[0]);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        assertEq(goral.ownerOf(1), first.to);
    }

    function test_secretSanta_tooFewMembersRefundsEveryone() public {
        vm.prank(alice.addr);
        uint256 cid = circles.createCircle(nvdaSeries, uint64(block.timestamp + 1 days), "Two people");
        uint256 a0 = USDC.balanceOf(alice.addr);
        uint256 b0 = USDC.balanceOf(bob.addr);
        uint256 committed0 = goral.committed(nvdaId);
        vm.prank(alice.addr);
        circles.joinCircle(cid);
        vm.prank(bob.addr);
        circles.joinCircle(cid);
        vm.warp(block.timestamp + 1 days);
        circles.drawCircle(cid);
        (GoralCircles.Circle memory c,,) = circles.circle(cid);
        assertEq(c.state, 3, "cancelled");
        assertEq(USDC.balanceOf(alice.addr), a0);
        assertEq(USDC.balanceOf(bob.addr), b0);
        assertEq(goral.pendingUsdc(), 0);
        assertEq(goral.committed(nvdaId), committed0, "locks released");
        assertEq(USDC.balanceOf(address(circles)), 0, "nothing left in the circle contract");
    }

    function test_regift_sealedPackThenRip() public {
        vm.prank(alice.addr);
        uint256 packId = goral.giftPack(nvdaSeries, alice.addr, 0); // kept sealed
        vm.prank(alice.addr);
        goral.regift(packId, carol.addr);
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.BadState.selector);
        goral.cancelSealed(packId); // no longer hers to cancel
        vm.recordLogs();
        vm.prank(carol.addr);
        goral.ripGift(packId);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        assertEq(goral.ownerOf(1), carol.addr);
    }

    // ------------------------------------------------------------------ holder clubs (Base's "stockholder clubs" brief)

    /// Join by proving a holding, use the perk (a holders-only series with better odds), lose both after selling.
    function test_holderClub_joinProvePerkThenLoseAfterSelling() public {
        // the perk: a holders-only NVIDIA series with a published EV above the public one
        uint32[8] memory w = [uint32(600_000), 250_000, 100_000, 30_000, 15_000, 4_000, 900, 100];
        vm.startPrank(owner);
        uint32 holders = goral.createSeries(nvdaId, 3, 1e6, w, M, "NVIDIA Holders");
        goral.setSeriesGate(holders, nvdaId + 1);
        vm.stopPrank();
        assertGt(goral.expectedValueBps(holders), goral.expectedValueBps(nvdaSeries), "the perk is real value");
        GoralSocial social = new GoralSocial(IGoralHoldings(address(goral)));

        // bob holds nothing: no club, no perk
        vm.prank(bob.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralSocial.NotHolding.selector, nvdaId));
        social.createClub("NVDA Holders", "green team", true, nvdaId + 1);
        vm.prank(bob.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.NotEligible.selector, nvdaId));
        goral.buyPack(holders, bob.addr);

        // alice rips, now holds NVIDIA cards: she founds the club, bob gets one card from her and joins
        _rip(alice, nvdaSeries);
        assertEq(goral.cardsOfStock(alice.addr, nvdaId), 5, "holdings tracked on chain");
        vm.prank(alice.addr);
        uint256 club = social.createClub("NVDA Holders", "green team", true, nvdaId + 1);
        vm.prank(alice.addr);
        goral.transferFrom(alice.addr, bob.addr, 1);
        vm.prank(bob.addr);
        social.join(club);
        assertTrue(social.eligible(club, bob.addr));

        // bob uses the perk: a holders-only pack
        vm.recordLogs();
        vm.prank(bob.addr);
        goral.buyPack(holders, bob.addr);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        assertEq(goral.cardsOfStock(bob.addr, nvdaId), 4, "1 + 3 from the holders' pack");

        // bob sells every NVIDIA card: eligibility is gone, anyone can drop him, the perk is closed
        uint256[] memory mine = new uint256[](4);
        uint256 k;
        for (uint256 id = 1; id <= 8; id++) if (goral.ownerOf(id) == bob.addr) mine[k++] = id;
        for (uint256 i; i < 4; i++) {
            Goral.Card memory c = goral.card(mine[i]);
            vm.prank(bob.addr);
            goral.sellCard(mine[i], address(ROUTER), _sellData(c.units, 0), 0);
        }
        assertEq(goral.cardsOfStock(bob.addr, nvdaId), 0);
        assertFalse(social.eligible(club, bob.addr));
        vm.expectRevert(GoralSocial.StillHolds.selector);
        social.dropNonHolder(club, alice.addr);
        vm.prank(carol.addr);
        social.dropNonHolder(club, bob.addr);
        assertEq(social.memberIndex(club, bob.addr), 0, "removed");
        vm.prank(bob.addr);
        vm.expectRevert(abi.encodeWithSelector(GoralState.NotEligible.selector, nvdaId));
        goral.buyPack(holders, bob.addr);
    }

    function test_reactions_onePerWalletPerPack() public {
        GoralSocial social = new GoralSocial(IGoralHoldings(address(goral)));
        (uint256 packId,) = _rip(alice, nvdaSeries);
        vm.prank(bob.addr);
        social.react(packId, 0);
        vm.prank(carol.addr);
        social.react(packId, 0);
        vm.prank(bob.addr);
        social.react(packId, 2); // bob changes his mind
        uint32[6] memory c = social.counts(packId);
        assertEq(c[0], 1);
        assertEq(c[2], 1);
        vm.prank(bob.addr);
        social.react(packId, 255); // and clears it
        assertEq(social.counts(packId)[2], 0);
        vm.prank(bob.addr);
        vm.expectRevert(GoralSocial.BadEmoji.selector);
        social.react(packId, 6);
    }

    function test_clubs_openClosedInvite() public {
        GoralSocial social = new GoralSocial(IGoralHoldings(address(goral)));
        vm.prank(alice.addr);
        uint256 club = social.createClub("Desk 4", "we rip on Fridays", false, 0);
        vm.prank(bob.addr);
        vm.expectRevert(GoralSocial.Closed.selector);
        social.join(club);
        vm.prank(alice.addr);
        social.invite(club, bob.addr);
        vm.prank(bob.addr);
        social.join(club);
        (, address[] memory members) = social.club(club);
        assertEq(members.length, 2);
        vm.prank(bob.addr);
        vm.expectRevert(GoralSocial.NotFounder.selector);
        social.remove(club, alice.addr);
        vm.prank(alice.addr);
        social.remove(club, bob.addr);
        (, members) = social.club(club);
        assertEq(members.length, 1);
    }

    // ------------------------------------------------------------------ the draw itself

    function test_tokenUriIsOnChainJson() public {
        _rip(alice, nvdaSeries);
        bytes memory u = bytes(goral.tokenURI(1));
        bytes memory pre = bytes("data:application/json;base64,");
        for (uint256 i; i < pre.length; i++) assertEq(u[i], pre[i]);
    }

    function test_drawDistribution() public view {
        uint256[8] memory n;
        for (uint256 i; i < 40_000; i++) n[goral.drawRarity(nvdaSeries, keccak256(abi.encode(i)), uint8(i % 5))]++;
        assertApproxEqRel(n[0], 28_511, 0.03e18, "Common ~71.3%");
        assertApproxEqRel(n[1], 8_000, 0.06e18, "Uncommon 20%");
        assertApproxEqRel(n[2], 2_400, 0.15e18, "Rare 6%");
        assertApproxEqRel(n[3], 640, 0.3e18, "Super Rare 1.6%");
        assertApproxEqRel(n[4], 400, 0.35e18, "Epic 1%");
        assertLt(n[7], 10, "Grail is 1 in 50,000");
    }

    function testFuzz_drawAlwaysValid(bytes32 random, uint8 slot) public view {
        assertLt(goral.drawRarity(nvdaSeries, random, slot), 8);
    }

    function _commonInputs() internal returns (uint256[5] memory ids) {
        uint32[8] memory w;
        w[0] = 1_000_000;
        vm.startPrank(owner);
        uint32 n = goral.createSeries(nvdaId, 5, 1e6, w, M, "Common NVIDIA");
        uint32 a = goral.createSeries(aaplId, 5, 1e6, w, M, "Common Apple");
        vm.stopPrank();
        _rip(alice, n);
        _rip(alice, a);
        ids = [uint256(1), 7, 3, 9, 5];
    }

    function test_tradeUpMixedStockRealVrf() public {
        uint256[5] memory ids = _commonInputs();
        uint256 before = goral.committed(nvdaId);
        vm.recordLogs();
        vm.prank(alice.addr);
        uint256 pid = goral.tradeUp(ids);
        assertEq(goral.balanceOf(alice.addr), 5);
        _fulfill(_lastRequest(vm.getRecordedLogs()));
        Goral.Pack memory pack = goral.pack(pid);
        uint256 i = uint256(keccak256(abi.encode(pack.random, uint8(0)))) % 1_000_000 / goral.INPUT_WEIGHT();
        Goral.Card memory source = goral.card(ids[i]);
        Goral.Card memory result = goral.card(11);
        assertEq(result.stockId, source.stockId);
        assertEq(result.rarity, 1);
        assertEq(result.units, goral.pack(source.packId).unitsPerX);
        assertEq(goral.ownerOf(11), alice.addr);
        assertEq(goral.committed(nvdaId), before - 3 * goral.card(1).units + (source.stockId == nvdaId ? result.units : 0));
    }

    function test_tradeUpRejectsDuplicateMixedAndTopTierInputsAtomically() public {
        uint256[5] memory common = _commonInputs();
        uint32[8] memory weights;
        weights[7] = 1_000_000;
        vm.prank(owner);
        uint32 series = goral.createSeries(nvdaId, 5, 1e6, weights, M, "Top tier");
        _rip(alice, series);
        uint256 before = goral.committed(nvdaId);
        vm.startPrank(alice.addr);
        uint256[5] memory top = [uint256(11),12,13,14,15];
        vm.expectRevert(GoralState.BadSeries.selector);
        goral.tradeUp(top);
        common[4] = 11;
        vm.expectRevert(GoralState.BadSeries.selector);
        goral.tradeUp(common);
        common[4] = common[0];
        vm.expectRevert();
        goral.tradeUp(common);
        assertEq(goral.ownerOf(common[0]), alice.addr);
        assertEq(goral.balanceOf(alice.addr), 15);
        assertEq(goral.committed(nvdaId), before);
        vm.stopPrank();
    }

    function test_tradeUpRefundRestoresOriginalCardsAndReserve() public {
        uint256[5] memory ids = _commonInputs();
        uint256 before = goral.committed(nvdaId);
        vm.prank(bob.addr);
        vm.expectRevert(GoralState.NotHolder.selector);
        goral.tradeUp(ids);
        vm.prank(alice.addr);
        uint256 pid = goral.tradeUp(ids);
        vm.warp(block.timestamp + 1 days);
        goral.refundStuck(pid);
        for (uint256 i; i < 5; ++i) assertEq(goral.ownerOf(ids[i]), alice.addr);
        assertEq(goral.committed(nvdaId), before);
    }

    function test_dropCapSharedByGiftAndBuyAndTimeBounded() public {
        uint64 start = uint64(block.timestamp + 10);
        vm.prank(owner);
        uint32 id = goral.createDrop(nvdaId, 5, 1e6, W, M, "Edition", start, start + 60, 2);
        vm.startPrank(alice.addr);
        vm.expectRevert(GoralState.SeriesPaused.selector);
        goral.buyPack(id, alice.addr);
        vm.warp(start);
        uint256 first = goral.giftPack(id, alice.addr, 0);
        goral.cancelSealed(first);
        goral.buyPack(id, alice.addr);
        vm.expectRevert(GoralState.SeriesPaused.selector);
        goral.giftPack(id, bob.addr, 0);
        vm.stopPrank();
        vm.prank(owner);
        uint32 next = goral.createDrop(nvdaId, 5, 1e6, W, M, "Second edition", start, start + 60, 2);
        vm.warp(start + 60);
        (,,,,,bool canBuy) = goral.quote(next);
        assertFalse(canBuy);
        vm.prank(alice.addr);
        vm.expectRevert(GoralState.SeriesPaused.selector);
        goral.buyPack(next, alice.addr);
    }

    function test_achievementIsPermanentAndSoulbound() public {
        GoralBadges badges = new GoralBadges(goral);
        vm.startPrank(alice.addr);
        vm.expectRevert(GoralBadges.Ineligible.selector);
        badges.claim(0, 0);
        vm.stopPrank();
        _rip(alice, nvdaSeries);
        vm.startPrank(alice.addr);
        badges.claim(1, 0);
        uint256 id = badges.badgeId(alice.addr, 1);
        assertTrue(badges.locked(id));
        vm.expectRevert(GoralBadges.Soulbound.selector);
        badges.transferFrom(alice.addr, bob.addr, id);
        vm.expectRevert(GoralBadges.Ineligible.selector);
        badges.claim(1, 0);
        goral.transferFrom(alice.addr, bob.addr, 1);
        assertTrue(badges.earned(alice.addr, 1));
        vm.stopPrank();
    }

    function test_marketCancelBuyAndRedeemBacking() public {
        GoralMarket market = new GoralMarket(goral);
        _rip(alice, nvdaSeries);
        uint256 units = goral.card(1).units;
        vm.startPrank(alice.addr);
        goral.approve(address(market), 1);
        market.list(1, 2e6);
        market.cancel(1);
        goral.approve(address(market), 1);
        market.list(1, 3e6);
        vm.stopPrank();
        uint256 bal = USDC.balanceOf(alice.addr);
        vm.startPrank(bob.addr);
        USDC.approve(address(market), 3e6);
        vm.expectRevert(GoralMarket.InvalidListing.selector);
        market.buy(1, alice.addr, 2e6);
        market.buy(1, alice.addr, 3e6);
        assertEq(USDC.balanceOf(alice.addr), bal + 3e6);
        assertEq(goral.ownerOf(1), bob.addr);
        bal = NVDA.balanceOf(bob.addr);
        goral.redeem(1);
        assertEq(NVDA.balanceOf(bob.addr), bal + units);
        vm.stopPrank();
    }
}
