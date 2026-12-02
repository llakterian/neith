// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "../src/Neith.sol";

contract MockAgentId {
    mapping(address => uint256) public balanceOf;

    function mint(address to) external {
        balanceOf[to] += 1;
    }
}

contract NeithTest is Test {
    Neith neith;
    MockAgentId mock;
    address constant AGENT_ID_ADDR = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address agentOne = address(0xA9E7);
    address agentTwo = address(0xA9E8);
    address outsider = address(0x0D05);
    bytes32 scope = keccak256("swap");

    function setUp() public {
        mock = new MockAgentId();
        vm.etch(AGENT_ID_ADDR, address(mock).code);
        neith = new Neith();
        MockAgentId(payable(AGENT_ID_ADDR)).mint(alice);
        MockAgentId(payable(AGENT_ID_ADDR)).mint(bob);
    }

    function testGrantRevertsForNonHolder() public {
        vm.expectRevert(abi.encodeWithSelector(Neith.NotAnAgentIdHolder.selector, outsider));
        vm.prank(outsider);
        neith.grant(agentOne, scope, 100, 0);
    }

    function testGrantCreatesTrailChain() public {
        vm.prank(alice);
        uint256 id1 = neith.grant(agentOne, scope, 100, 0);
        bytes32 head1 = neith.trailHead(alice);
        assertEq(id1, 1);
        assertTrue(head1 != bytes32(0), "first grant must set a non-zero trail root");

        vm.prank(alice);
        uint256 id2 = neith.grant(agentTwo, scope, 100, 0);
        bytes32 head2 = neith.trailHead(alice);
        assertEq(id2, 2);
        assertTrue(head1 != head2, "second grant must chain to a new root");
        assertEq(neith.grantCount(alice), 2);

        assertEq(neith.trailHead(bob), bytes32(0), "an independent holder keeps an independent trail");
    }

    function testExecuteWithinCap() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);

        vm.prank(agentOne);
        neith.execute(1, 40);
        Neith.Grant memory g = neith.getGrant(1);
        assertEq(g.used, 40);
        assertEq(g.cap, 100);
    }

    function testExecuteRevertsWhenCapExceeded() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        vm.prank(agentOne);
        neith.execute(1, 90);
        vm.expectRevert(abi.encodeWithSelector(Neith.CapExceeded.selector, 1, 90, 100));
        vm.prank(agentOne);
        neith.execute(1, 20);
    }

    function testExecuteRevertsForNonAgent() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        vm.expectRevert(abi.encodeWithSelector(Neith.NotTheAgent.selector, bob, agentOne));
        vm.prank(bob);
        neith.execute(1, 10);
    }

    function testExecuteRevertsWhenRevoked() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        vm.prank(alice);
        neith.revoke(1);
        vm.expectRevert(abi.encodeWithSelector(Neith.GrantRevoked.selector, 1));
        vm.prank(agentOne);
        neith.execute(1, 10);
    }

    function testExecuteRevertsWhenExpired() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 1);
        vm.warp(1000);
        vm.expectRevert(abi.encodeWithSelector(Neith.GrantExpired.selector, 1, 1));
        vm.prank(agentOne);
        neith.execute(1, 10);
    }

    function testRevokeRevertsForNonPrincipal() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        vm.expectRevert(abi.encodeWithSelector(Neith.NotThePrincipal.selector, bob, alice));
        vm.prank(bob);
        neith.revoke(1);
    }

    function testIncreaseCapReRootsTheTrail() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        bytes32 head1 = neith.trailHead(alice);
        vm.prank(alice);
        neith.increaseCap(1, 50);
        bytes32 head2 = neith.trailHead(alice);
        assertTrue(head1 != head2, "cap change must re-root the trail");
        Neith.Grant memory g = neith.getGrant(1);
        assertEq(g.cap, 150);
    }

    function testIsAuthorizedLifecycle() public {
        assertFalse(neith.isAuthorized(alice, agentOne, scope), "no grant yet");
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        assertTrue(neith.isAuthorized(alice, agentOne, scope));
        vm.prank(agentOne);
        neith.execute(1, 100);
        assertFalse(neith.isAuthorized(alice, agentOne, scope), "cap exhausted");

        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        assertTrue(neith.isAuthorized(alice, agentOne, scope));
        vm.prank(alice);
        neith.revoke(2);
        assertFalse(neith.isAuthorized(alice, agentOne, scope), "revoked");
    }

    function testLatestGrantIdTracksKey() public {
        vm.prank(alice);
        neith.grant(agentOne, scope, 100, 0);
        assertEq(neith.latestGrantId(alice, agentOne, scope), 1);
        assertEq(neith.latestGrantId(alice, agentTwo, scope), 0);
    }
}