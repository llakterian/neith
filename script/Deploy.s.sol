// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Script.sol";
import "../src/Neith.sol";

/// @notice Deploys Neith to the chain given by RPC. Reads DEPLOYER_PRIVATE_KEY
/// from the environment. Usage:
///   forge script script/Deploy.s.sol --rpc-url $BSC_TESTNET --broadcast
contract Deploy is Script {
    function run() external returns (Neith neith) {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(pk);
        console2.log("deployer", deployer);
        vm.startBroadcast(pk);
        neith = new Neith();
        vm.stopBroadcast();
        console2.log("Neith deployed at", address(neith));
    }
}