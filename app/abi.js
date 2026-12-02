// ABI fragments the dApp needs. Kept human readable so a reviewer can match
// every call against the contract source.

export const NEITH_ABI = [
  "function totalGrants() view returns (uint256)",
  "function grants(uint256) view returns (address principal, address agent, bytes32 scope, uint256 cap, uint256 used, uint64 expiry, uint64 createdAt, bytes32 trailRoot, bool revoked)",
  "function trailHead(address) view returns (bytes32)",
  "function grantCount(address) view returns (uint256)",
  "function latestGrantId(address principal, address agent, bytes32 scope) view returns (uint256)",
  "function isAuthorized(address principal, address agent, bytes32 scope) view returns (bool)",
  "function grant(address agent, bytes32 scope, uint256 cap, uint64 expiry) returns (uint256)",
  "function increaseCap(uint256 grantId, uint256 add)",
  "function execute(uint256 grantId, uint256 units)",
  "function revoke(uint256 grantId)",
  "event Granted(uint256 indexed grantId, address indexed principal, address indexed agent, bytes32 scope, uint256 cap, uint64 expiry, bytes32 trailRoot)",
  "event CapIncreased(uint256 indexed grantId, uint256 newCap, bytes32 trailRoot)",
  "event Executed(uint256 indexed grantId, address indexed agent, uint256 units, uint256 usedAfter)",
  "event Revoked(uint256 indexed grantId, bytes32 trailRoot)",
];

export const AGENT_ID_ABI = ["function balanceOf(address owner) view returns (uint256)"];