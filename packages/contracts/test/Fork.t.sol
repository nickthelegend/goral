// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Goral} from "../src/Goral.sol";
import {IEntropyV2, IAggregatorV3, IB20} from "../src/interfaces/External.sol";

/// The parts of the deployed Entropy contract the tests drive as a provider.
interface IEntropyProvider {
    function register(uint128 feeInWei, bytes32 commitment, bytes calldata commitmentMetadata, uint64 chainLength, bytes calldata uri) external;
    function revealWithCallback(address provider, uint64 sequenceNumber, bytes32 userRandomNumber, bytes32 providerRevelation) external;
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
/// Chainlink equity feeds, Uniswap v3 and Pyth Entropy v2. No mocks.
/// Pyth's keeper (Fortuna) does not watch a fork, so the tests register their own Entropy provider on the real Entropy
/// contract, with a hash chain, exactly the way any provider registers, and reveal from it. On mainnet Goral points at
/// Pyth's default provider.
contract GoralForkTest is Test {
    uint256 constant FORK_BLOCK = 63_731_900;

    IERC20 constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    IEntropyV2 constant ENTROPY = IEntropyV2(0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb);
    ISwapRouter02 constant ROUTER = ISwapRouter02(0x2626664c2603336E57B271c5C0b26F421741e481);

    // Coinbase tokenized stocks (B20) and their Chainlink feeds on Base, from api.coinbase.com/v1/tokenized-stocks
    IERC20 constant NVDA = IERC20(0xb20000000000000000000078ee7ce2fE4908108C);
    IAggregatorV3 constant NVDA_FEED = IAggregatorV3(0x04689a41629776563E6822F76f2e57D148d28513);
    IERC20 constant AAPL = IERC20(0xb200000000000000000000C2e324d24d7eEcd1fb);
    IAggregatorV3 constant AAPL_FEED = IAggregatorV3(0x787f13dEa48Db0897CbCDD985de77809D837F988);

    address USDC_HOLDER; // set in setUp from the fixture's holder list
    address NVDA_HOLDER;
    address AAPL_HOLDER;

    Goral goral;
    address owner = makeAddr("owner");
    address provider = makeAddr("provider");
    address keeper = makeAddr("keeper");
    Vm.Wallet alice = vm.createWallet("goral fork alice");
    Vm.Wallet bob = vm.createWallet("goral fork bob");

    bytes32[] chain;
    uint64 chainBase;
    uint16 nvdaId;
    uint16 aaplId;
    uint32 nvdaSeries;
    uint32 aaplSeries;
    uint32 chipsSet;

    uint32[8] W = [uint32(712_780), 200_000, 60_000, 16_000, 10_000, 1_000, 200, 20];
    uint32[8] M = [uint32(5_000), 10_000, 20_000, 50_000, 100_000, 250_000, 1_000_000, 10_000_000];

    function setUp() public {
        vm.createSelectFork(vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org")), FORK_BLOCK);
        USDC_HOLDER = vm.envOr("GORAL_USDC_HOLDER", address(0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB));
        NVDA_HOLDER = vm.envOr("GORAL_NVDA_HOLDER", address(0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC));
        AAPL_HOLDER = vm.envOr("GORAL_AAPL_HOLDER", address(0xF5FCB9CDAFcE67d50AfEf298F88E709d2B946BA6));

        // our own Entropy provider on the fork: a 256-long hash chain
        chain.push(keccak256("goral fork provider seed"));
        for (uint256 i = 1; i < 256; i++) chain.push(keccak256(abi.encodePacked(chain[i - 1])));
        vm.prank(provider);
        IEntropyProvider(address(ENTROPY)).register(0, chain[255], "", 256, "");
        chainBase = _providerSeq() - 1;

        goral = new Goral(owner, USDC, ENTROPY, provider, "https://goral.cards/art");
        vm.startPrank(owner);
        nvdaId = goral.addStock(NVDA, NVDA_FEED, 1, "NVDA");
        aaplId = goral.addStock(AAPL, AAPL_FEED, 0, "AAPL");
        nvdaSeries = goral.createSeries(nvdaId, 5, 1e6, W, M, "NVIDIA Foil");
        aaplSeries = goral.createSeries(aaplId, 3, 1e6, W, M, "Apple Foil");
        uint16[] memory ids = new uint16[](2);
        ids[0] = nvdaId;
        ids[1] = aaplId;
        chipsSet = goral.addSet(ids, 1_000, "Silicon Valley");
        vm.stopPrank();

        _stockUp(NVDA, NVDA_HOLDER, nvdaId);
        _stockUp(AAPL, AAPL_HOLDER, aaplId);

        Vm.Wallet[2] memory ws = [alice, bob];
        for (uint256 i; i < 2; i++) {
            vm.prank(USDC_HOLDER);
            USDC.transfer(ws[i].addr, 200e6);
            vm.prank(ws[i].addr);
            USDC.approve(address(goral), type(uint256).max);
            vm.deal(ws[i].addr, 1 ether);
        }
        vm.deal(address(goral), 0.01 ether); // sponsored-rip fund
    }

    /// Fills the vault with real stock: a tenth of what the Aerodrome CL pool holds, moved on the fork only (the pool is
    /// impersonated), then `restock`. On mainnet the treasury buys the stock on a DEX and restocks the same way.
    function _stockUp(IERC20 t, address holder, uint16 id) internal {
        require(holder != address(0), "set GORAL_*_HOLDER");
        uint256 amt = t.balanceOf(holder) / 10;
        vm.startPrank(holder);
        t.approve(address(goral), amt);
        goral.restock(id, amt);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ entropy helpers

    function _providerSeq() internal view returns (uint64) {
        (bool ok, bytes memory r) = address(ENTROPY).staticcall(abi.encodeWithSignature("getProviderInfoV2(address)", provider));
        require(ok, "provider info");
        uint256 seq;
        assembly {
            seq := mload(add(r, add(32, mul(32, 8))))
        }
        return uint64(seq);
    }

    function _revelation(uint64 seq) internal view returns (bytes32) {
        return chain[255 - (seq - chainBase)];
    }

    function _lastRequest(Vm.Log[] memory logs) internal pure returns (uint64 seq, bytes32 userRandom) {
        bytes32 topic = keccak256("Requested(address,address,uint64,bytes32,uint32,bytes)");
        for (uint256 i = logs.length; i > 0; i--) {
            Vm.Log memory l = logs[i - 1];
            if (l.topics.length == 4 && l.topics[0] == topic) {
                seq = uint64(uint256(l.topics[3]));
                (userRandom,,) = abi.decode(l.data, (bytes32, uint32, bytes));
                return (seq, userRandom);
            }
        }
        revert("no Entropy request");
    }

    /// Buys a pack as `who` and reveals it through the real Entropy contract. Returns the pack id and the random number.
    function _rip(Vm.Wallet memory who, uint32 seriesId, bytes32 userSeed) internal returns (uint256 packId, bytes32 random) {
        vm.recordLogs();
        vm.prank(who.addr);
        packId = goral.buyPack{value: 0.001 ether}(seriesId, who.addr, userSeed);
        (uint64 seq, bytes32 ur) = _lastRequest(vm.getRecordedLogs());
        vm.recordLogs();
        vm.prank(keeper);
        IEntropyProvider(address(ENTROPY)).revealWithCallback(provider, seq, ur, _revelation(seq));
        random = goral.pack(packId).random;
        // the number Entropy hands us is keccak(user contribution, provider revelation, 0): anyone can recompute it
        assertEq(random, keccak256(abi.encodePacked(ur, _revelation(seq), bytes32(0))), "Entropy random formula");
    }

    // ------------------------------------------------------------------ tests

    function test_rip_drawsFromEntropyAndBacksEveryCard() public {
        uint256 bal0 = USDC.balanceOf(alice.addr);
        uint256 committed0 = goral.committed(nvdaId);
        (uint256 packId, bytes32 random) = _rip(alice, nvdaSeries, keccak256("alice-1"));
        assertEq(USDC.balanceOf(alice.addr), bal0 - 1e6, "paid one dollar");

        Goral.Pack memory p = goral.pack(packId);
        assertEq(p.state, 2);
        (, int256 px,,,) = NVDA_FEED.latestRoundData();
        assertEq(p.stockPrice, px, "Chainlink price recorded");
        assertEq(p.shareMult, IB20(address(NVDA)).multiplier(), "B20 multiplier recorded");

        uint256 total;
        for (uint256 id = 1; id <= 5; id++) {
            Goral.Card memory c = goral.card(id);
            assertEq(goral.ownerOf(id), alice.addr);
            assertEq(c.packId, packId);
            assertEq(c.rarity, goral.drawRarity(nvdaSeries, random, c.slot), "anyone can re-derive the rarity");
            assertEq(c.units, p.unitsPerX * M[c.rarity] / 10_000, "units = base x multiplier");
            total += c.units;
        }
        assertEq(goral.committed(nvdaId), committed0 + total, "only the drawn stock stays committed");
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId), "fully backed");
    }

    function test_unitsMatchDollarValue() public {
        (uint256 packId,) = _rip(alice, nvdaSeries, keccak256("value"));
        Goral.Pack memory p = goral.pack(packId);
        // a 1x card is worth price / cards = $0.20: units * price * mult / 1e18 / 1e10 ~= 200000 (6 dp)
        uint256 usd6 = p.unitsPerX * uint256(p.stockPrice) * p.shareMult / 1e18 / 1e10;
        assertApproxEqAbs(usd6, 200_000, 2, "a 1x card holds $0.20 of NVDA at the Chainlink price");
    }

    function test_oddsFrozenAndEvPublished() public view {
        // EV = sum(w x m) / 1e6 = 92.139%
        assertEq(goral.expectedValueBps(nvdaSeries), 9213);
        Goral.Series memory s = goral.series(nvdaSeries);
        assertEq(s.oddsHash, keccak256(abi.encode(W, M)));
    }

    function test_createSeries_rejectsBadOdds() public {
        uint32[8] memory w = W;
        w[0] += 1; // sums to 1,000,001
        vm.prank(owner);
        vm.expectRevert(Goral.BadSeries.selector);
        goral.createSeries(nvdaId, 5, 1e6, w, M, "bad");
        uint32[8] memory m = M;
        m[3] = 1; // not ascending
        vm.prank(owner);
        vm.expectRevert(Goral.BadSeries.selector);
        goral.createSeries(nvdaId, 5, 1e6, W, m, "bad");
        vm.prank(alice.addr);
        vm.expectRevert();
        goral.createSeries(nvdaId, 5, 1e6, W, M, "not owner");
    }

    function test_soldOut_whenReserveCannotCoverFiveGrails() public {
        (,,,, uint256 locked, uint256 free,) = goral.quote(nvdaSeries);
        vm.startPrank(owner);
        goral.withdrawFreeStock(nvdaId, owner, free - locked + 1);
        vm.stopPrank();
        (,,,,,, bool canBuy) = goral.quote(nvdaSeries);
        assertFalse(canBuy);
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(Goral.SoldOut.selector, locked - 1, locked));
        goral.buyPack{value: 0.001 ether}(nvdaSeries, alice.addr, bytes32(0));
    }

    function test_redeem_burnsCardAndPaysStock() public {
        _rip(alice, nvdaSeries, keccak256("redeem"));
        Goral.Card memory c = goral.card(1);
        uint256 before = NVDA.balanceOf(alice.addr);
        vm.prank(bob.addr);
        vm.expectRevert(Goral.NotHolder.selector);
        goral.redeem(1);
        vm.prank(alice.addr);
        goral.redeem(1);
        assertEq(NVDA.balanceOf(alice.addr), before + c.units, "stock delivered");
        vm.expectRevert();
        goral.ownerOf(1);
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId));
    }

    function test_trade_thenNewHolderRedeems() public {
        _rip(alice, nvdaSeries, keccak256("trade"));
        Goral.Card memory c = goral.card(2);
        vm.prank(alice.addr);
        goral.transferFrom(alice.addr, bob.addr, 2);
        vm.prank(alice.addr);
        vm.expectRevert(Goral.NotHolder.selector);
        goral.redeem(2);
        uint256 before = NVDA.balanceOf(bob.addr);
        vm.prank(bob.addr);
        goral.redeem(2);
        assertEq(NVDA.balanceOf(bob.addr), before + c.units);
    }

    function test_approvedOperatorRedeemsToHolder() public {
        _rip(alice, nvdaSeries, keccak256("op"));
        Goral.Card memory c = goral.card(3);
        vm.prank(alice.addr);
        goral.approve(bob.addr, 3);
        uint256 before = NVDA.balanceOf(alice.addr);
        vm.prank(bob.addr);
        goral.redeem(3);
        assertEq(NVDA.balanceOf(alice.addr), before + c.units, "stock goes to the holder, not the operator");
    }

    function test_claimSet_growsEachCard() public {
        _rip(alice, nvdaSeries, keccak256("set-n")); // cards 1..5
        _rip(alice, aaplSeries, keccak256("set-a")); // cards 6..8
        uint256[] memory ids = new uint256[](2);
        ids[0] = 1;
        ids[1] = 6;
        uint256 u1 = goral.card(1).units;
        uint256 u6 = goral.card(6).units;
        vm.prank(bob.addr);
        vm.expectRevert(Goral.NotHolder.selector);
        goral.claimSet(chipsSet, ids);
        vm.prank(alice.addr);
        goral.claimSet(chipsSet, ids);
        assertEq(goral.card(1).units, u1 + u1 / 10, "+10% NVDA");
        assertEq(goral.card(6).units, u6 + u6 / 10, "+10% AAPL");
        vm.prank(alice.addr);
        vm.expectRevert(abi.encodeWithSelector(Goral.CardUsedInSet.selector, 1));
        goral.claimSet(chipsSet, ids);
        ids[0] = 2;
        ids[1] = 3; // NVDA in the AAPL slot
        vm.prank(alice.addr);
        vm.expectRevert(Goral.BadSet.selector);
        goral.claimSet(chipsSet, ids);
        assertGe(NVDA.balanceOf(address(goral)), goral.committed(nvdaId));
        assertGe(AAPL.balanceOf(address(goral)), goral.committed(aaplId));
    }

    function test_refundStuckPack() public {
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack{value: 0.001 ether}(nvdaSeries, alice.addr, bytes32("stuck"));
        vm.expectRevert(Goral.NotStuck.selector);
        goral.refundStuck(packId);
        uint256 bal = USDC.balanceOf(alice.addr);
        uint256 committed0 = goral.committed(nvdaId);
        vm.warp(block.timestamp + 1 days);
        goral.refundStuck(packId);
        assertEq(USDC.balanceOf(alice.addr), bal + 1e6);
        assertEq(goral.committed(nvdaId), committed0 - goral.pack(packId).locked);
        assertEq(goral.pendingUsdc(), 0);
    }

    function test_attack_fakeCallbackRefused() public {
        vm.prank(alice.addr);
        goral.buyPack{value: 0.001 ether}(nvdaSeries, alice.addr, bytes32("x"));
        uint64 seq = _providerSeq() - 1;
        vm.expectRevert(Goral.NotEntropy.selector);
        goral._entropyCallback(seq, provider, bytes32(uint256(1)));
        // Entropy itself calling for a request we never made
        vm.prank(address(ENTROPY));
        vm.expectRevert(Goral.UnknownRequest.selector);
        goral._entropyCallback(9_999, provider, bytes32(uint256(1)));
    }

    function test_attack_ownerCannotTakeBackedStockOrPendingUsdc() public {
        _rip(alice, nvdaSeries, keccak256("owner"));
        uint256 free = goral.freeUnits(nvdaId);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Goral.OverFree.selector, free));
        goral.withdrawFreeStock(nvdaId, owner, free + 1);
        vm.prank(bob.addr);
        goral.buyPack{value: 0.001 ether}(nvdaSeries, bob.addr, bytes32("pending"));
        uint256 freeUsdc = USDC.balanceOf(address(goral)) - 1e6;
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Goral.OverFree.selector, freeUsdc));
        goral.withdrawUsdc(owner, freeUsdc + 1);
        vm.prank(owner);
        goral.withdrawUsdc(owner, freeUsdc);
    }

    function test_sponsoredRip_usesContractEth() public {
        uint256 eth0 = address(goral).balance;
        vm.prank(alice.addr);
        goral.buyPack(nvdaSeries, alice.addr, bytes32("sponsored"));
        assertLt(address(goral).balance, eth0, "fee paid from the sponsor fund");
    }

    function test_excessEthRefunded() public {
        uint256 fee = ENTROPY.getFeeV2(provider, goral.callbackGas());
        uint256 eth0 = alice.addr.balance;
        vm.prank(alice.addr);
        goral.buyPack{value: 0.5 ether}(nvdaSeries, alice.addr, bytes32("refund"));
        assertEq(alice.addr.balance, eth0 - fee);
    }

    function test_stalePriceRefused() public {
        vm.warp(block.timestamp + 5 days);
        vm.prank(alice.addr);
        vm.expectRevert(Goral.StalePrice.selector);
        goral.buyPack{value: 0.001 ether}(nvdaSeries, alice.addr, bytes32(0));
    }

    function test_pausedSeriesRefused() public {
        vm.prank(owner);
        goral.setSeriesLive(nvdaSeries, false);
        vm.prank(alice.addr);
        vm.expectRevert(Goral.SeriesPaused.selector);
        goral.buyPack{value: 0.001 ether}(nvdaSeries, alice.addr, bytes32(0));
    }

    function test_restock_withStockBoughtOnUniswap() public {
        uint256 free0 = goral.freeUnits(nvdaId);
        vm.startPrank(USDC_HOLDER);
        USDC.approve(address(ROUTER), 50e6);
        uint256 out = ROUTER.exactInputSingle(
            ISwapRouter02.ExactInputSingleParams(address(USDC), address(NVDA), 3000, USDC_HOLDER, 50e6, 1, 0)
        );
        NVDA.approve(address(goral), out);
        goral.restock(nvdaId, out);
        vm.stopPrank();
        assertEq(goral.freeUnits(nvdaId), free0 + out);
    }

    function test_giftPack_toAnotherWallet() public {
        vm.recordLogs();
        vm.prank(alice.addr);
        uint256 packId = goral.buyPack{value: 0.001 ether}(nvdaSeries, bob.addr, bytes32("gift"));
        (uint64 seq, bytes32 ur) = _lastRequest(vm.getRecordedLogs());
        IEntropyProvider(address(ENTROPY)).revealWithCallback(provider, seq, ur, _revelation(seq));
        assertEq(goral.ownerOf(1), bob.addr);
        assertEq(goral.pack(packId).payer, alice.addr);
    }

    function test_tokenUriIsOnChainJson() public {
        _rip(alice, nvdaSeries, keccak256("uri"));
        string memory u = goral.tokenURI(1);
        assertEq(_prefix(u, 29), "data:application/json;base64,");
    }

    function test_manyPacks_stayFullyBacked() public {
        for (uint256 i; i < 12; i++) _rip(i % 2 == 0 ? alice : bob, nvdaSeries, keccak256(abi.encode("many", i)));
        uint256 sum;
        for (uint256 id = 1; id <= 60; id++) sum += goral.card(id).units;
        assertEq(goral.committed(nvdaId), sum, "committed = every card's stock, nothing locked");
        assertGe(NVDA.balanceOf(address(goral)), sum);
    }

    /// The draw over 40,000 slots lands inside generous bounds of the published odds.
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

    function _prefix(string memory s, uint256 n) internal pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory o = new bytes(n);
        for (uint256 i; i < n; i++) o[i] = b[i];
        return string(o);
    }
}
