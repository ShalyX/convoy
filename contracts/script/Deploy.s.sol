// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ConvoySwapper} from "../src/ConvoySwapper.sol";

/// @dev Deploy with: forge create src/ConvoySwapper.sol:ConvoySwapper \
///      --rpc-url https://mainnet.base.org --private-key $AGENT_PRIVATE_KEY \
///      --broadcast --constructor-args 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
contract Deploy {
    address internal constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    function run() external returns (ConvoySwapper swapper) {
        swapper = new ConvoySwapper(USDC);
    }
}
