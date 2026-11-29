// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Nivesh Gajengi
pragma solidity ^0.8.28;

/// @notice Chainlink VRF v2.5 request types (from smartcontractkit/chainlink, VRFV2PlusClient.sol).
library VRFV2PlusClient {
    bytes4 internal constant EXTRA_ARGS_V1_TAG = bytes4(keccak256("VRF ExtraArgsV1"));

    struct ExtraArgsV1 {
        bool nativePayment;
    }

    struct RandomWordsRequest {
        bytes32 keyHash;
        uint256 subId;
        uint16 requestConfirmations;
        uint32 callbackGasLimit;
        uint32 numWords;
        bytes extraArgs;
    }

    function _argsToBytes(ExtraArgsV1 memory extraArgs) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(EXTRA_ARGS_V1_TAG, extraArgs);
    }
}

/// @notice The part of Chainlink's VRFCoordinatorV2_5 Goral calls. It calls back `rawFulfillRandomWords` on the consumer.
/// Docs: https://docs.chain.link/vrf/v2-5/supported-networks (Base mainnet section).
interface IVRFCoordinatorV2Plus {
    function requestRandomWords(VRFV2PlusClient.RandomWordsRequest calldata req) external returns (uint256 requestId);
}

/// @notice Chainlink AggregatorV3 (tokenized-equity feeds on Base, 8 decimals, USD per share).
interface IAggregatorV3 {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80);
}

/// @notice Coinbase tokenized stocks (B20) on Base: 8 decimals, plus a share multiplier (1e18 = one share per token).
interface IB20 {
    function multiplier() external view returns (uint256);
}

/// @notice Builds a card's tokenURI (on-chain JSON). Metadata only: it reads Goral and can't change anything.
interface IGoralRenderer {
    function tokenURI(uint256 id) external view returns (string memory);
}
