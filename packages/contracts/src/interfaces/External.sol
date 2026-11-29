// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

/// @notice The part of Pyth Entropy v2 Goral uses. Base mainnet: 0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb.
/// Docs: https://docs.pyth.network/entropy
interface IEntropyV2 {
    function requestV2(address provider, bytes32 userRandomNumber, uint32 gasLimit) external payable returns (uint64 seq);
    function getFeeV2(address provider, uint32 gasLimit) external view returns (uint128 fee);
    function getDefaultProvider() external view returns (address);
}

/// @notice Chainlink AggregatorV3 (Coinbase tokenized-equity feeds on Base, 8 decimals, USD per share).
interface IAggregatorV3 {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80);
}

/// @notice Coinbase tokenized stocks (B20) on Base: 8 decimals, plus a share multiplier (1e18 = one share per token).
interface IB20 {
    function multiplier() external view returns (uint256);
}
