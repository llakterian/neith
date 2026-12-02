// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Minimal surface used from the SPACE ID Agent ID ERC-721 (symbol AI,
/// non-transferable) at 0x60b9262456de011f7d15a54cdd8c48baaa8b022f on BNB Chain.
interface IAgentId {
    function balanceOf(address owner) external view returns (uint256);
}

/// @title Neith
/// @notice On-chain agent authorization ledger for Agent ID (name.ai) holders.
///
/// An Agent ID is the on-chain name of an Agentic Wallet: one per user,
/// non-transferable, claimed inside the Binance App. Neith treats that identity
/// as the root of trust for one question: which agent is allowed to act for
/// this holder, within what scope, up to what value, and until when.
///
/// A holder grants authorization to a specific agent address. The agent then
/// executes actions that consume the grant, up to its cap, until the holder
/// revokes it. Every grant and every change to it is hash-chained to the
/// holder's previous trail head, so the history of who authorized whom, for
/// what, and when, is verifiable after the fact.
///
/// Ownerless by design: no mint, no pause, no tax, no upgrade, no custody. No
/// value moves through this contract. The only gate is an Agent ID balance.
contract Neith {
    /// @notice SPACE ID Agent ID ERC-721, the identity root, on BNB Chain mainnet.
    IAgentId public constant AGENT_ID = IAgentId(0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F);

    struct Grant {
        address principal;
        address agent;
        bytes32 scope;
        uint256 cap;
        uint256 used;
        uint64 expiry;
        uint64 createdAt;
        bytes32 trailRoot;
        bool revoked;
    }

    uint256 public totalGrants;
    mapping(uint256 => Grant) public grants;
    mapping(bytes32 => uint256) private _latestByKey;
    mapping(address => bytes32) public trailHead;
    mapping(address => uint256) public grantCount;

    event Granted(
        uint256 indexed grantId,
        address indexed principal,
        address indexed agent,
        bytes32 scope,
        uint256 cap,
        uint64 expiry,
        bytes32 trailRoot
    );
    event CapIncreased(uint256 indexed grantId, uint256 newCap, bytes32 trailRoot);
    event Executed(uint256 indexed grantId, address indexed agent, uint256 units, uint256 usedAfter);
    event Revoked(uint256 indexed grantId, bytes32 trailRoot);

    error NotAnAgentIdHolder(address caller);
    error ZeroAddress();
    error UnknownGrant(uint256 grantId);
    error NotThePrincipal(address caller, address principal);
    error NotTheAgent(address caller, address agent);
    error GrantRevoked(uint256 grantId);
    error GrantExpired(uint256 grantId, uint64 expiry);
    error CapExceeded(uint256 grantId, uint256 used, uint256 cap);

    modifier holderOnly() {
        if (AGENT_ID.balanceOf(msg.sender) == 0) revert NotAnAgentIdHolder(msg.sender);
        _;
    }

    /// @notice Grant an agent the right to act for the caller inside a scope.
    /// @param agent The agent address being authorized.
    /// @param scope Free-form action tag, for example keccak256("swap").
    /// @param cap Total units the agent may execute under this grant.
    /// @param expiry Unix timestamp after which the grant is dead. 0 means no expiry.
    /// @return grantId Identifier of the created grant.
    function grant(
        address agent,
        bytes32 scope,
        uint256 cap,
        uint64 expiry
    ) external holderOnly returns (uint256 grantId) {
        if (agent == address(0)) revert ZeroAddress();
        grantId = ++totalGrants;
        bytes32 root = _chainRoot(grantId, msg.sender, agent, scope, cap, expiry);
        grants[grantId] = Grant({
            principal: msg.sender,
            agent: agent,
            scope: scope,
            cap: cap,
            used: 0,
            expiry: expiry,
            createdAt: uint64(block.timestamp),
            trailRoot: root,
            revoked: false
        });
        _latestByKey[_key(msg.sender, agent, scope)] = grantId;
        trailHead[msg.sender] = root;
        grantCount[msg.sender] += 1;
        emit Granted(grantId, msg.sender, agent, scope, cap, expiry, root);
    }

    /// @notice Principal only: raise the cap of an existing grant.
    function increaseCap(uint256 grantId, uint256 add) external {
        Grant storage g = _requireGrant(grantId);
        if (msg.sender != g.principal) revert NotThePrincipal(msg.sender, g.principal);
        g.cap += add;
        bytes32 root = _chainRoot(grantId, g.principal, g.agent, g.scope, g.cap, g.expiry);
        g.trailRoot = root;
        trailHead[g.principal] = root;
        emit CapIncreased(grantId, g.cap, root);
    }

    /// @notice Agent only: consume units of the grant's cap. Callers see this as
    /// the agent acting within its mandate.
    function execute(uint256 grantId, uint256 units) external {
        Grant storage g = _requireGrant(grantId);
        if (msg.sender != g.agent) revert NotTheAgent(msg.sender, g.agent);
        if (g.revoked) revert GrantRevoked(grantId);
        if (g.expiry != 0 && block.timestamp > g.expiry) revert GrantExpired(grantId, g.expiry);
        uint256 usedAfter = g.used + units;
        if (usedAfter > g.cap) revert CapExceeded(grantId, g.used, g.cap);
        g.used = usedAfter;
        emit Executed(grantId, msg.sender, units, usedAfter);
    }

    /// @notice Principal only: kill a grant immediately.
    function revoke(uint256 grantId) external {
        Grant storage g = _requireGrant(grantId);
        if (msg.sender != g.principal) revert NotThePrincipal(msg.sender, g.principal);
        g.revoked = true;
        bytes32 root = _chainRoot(grantId, g.principal, g.agent, g.scope, g.cap, g.expiry);
        g.trailRoot = root;
        trailHead[g.principal] = root;
        emit Revoked(grantId, root);
    }

    /// @notice One-shot answer to "is this agent currently allowed to act for
    /// this principal in this scope". Integrators call this before trusting an
    /// agent's action. True means unrevoked, unexpired, and cap remaining.
    function isAuthorized(address principal, address agent, bytes32 scope) external view returns (bool) {
        uint256 id = _latestByKey[_key(principal, agent, scope)];
        if (id == 0) return false;
        Grant storage g = grants[id];
        if (g.revoked) return false;
        if (g.expiry != 0 && block.timestamp > g.expiry) return false;
        return g.used < g.cap;
    }

    /// @notice The grant id standing for this principal, agent and scope.
    function latestGrantId(address principal, address agent, bytes32 scope) external view returns (uint256) {
        return _latestByKey[_key(principal, agent, scope)];
    }

    /// @notice Full state of one grant, for trail display.
    function getGrant(uint256 grantId) external view returns (Grant memory) {
        return grants[grantId];
    }

    function _requireGrant(uint256 grantId) internal view returns (Grant storage g) {
        g = grants[grantId];
        if (g.principal == address(0)) revert UnknownGrant(grantId);
    }

    function _key(address principal, address agent, bytes32 scope) internal pure returns (bytes32) {
        return keccak256(abi.encode(principal, agent, scope));
    }

    function _chainRoot(
        uint256 grantId,
        address principal,
        address agent,
        bytes32 scope,
        uint256 cap,
        uint64 expiry
    ) internal view returns (bytes32) {
        return
            keccak256(
                abi.encode(grantId, principal, agent, scope, cap, expiry, trailHead[principal], block.number)
            );
    }
}