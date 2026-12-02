// Neith dApp configuration. Set neithAddress after the deploy, and switch the
// chain block for a testnet build.

export const CHAINS = {
  bsc: {
    chainId: 56,
    hexChainId: "0x38",
    name: "BNB Chain",
    rpc: "https://bsc-dataseed.bnbchain.org",
    exploreBase: "https://bscscan.com",
    neithAddress: "0x0000000000000000000000000000000000000000",
  },
  bscTestnet: {
    chainId: 97,
    hexChainId: "0x61",
    name: "BSC Testnet",
    rpc: "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
    exploreBase: "https://testnet.bscscan.com",
    neithAddress: "0x0000000000000000000000000000000000000000",
  },
};

export const AGENT_ID = "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F";

// The live build targets mainnet.
export const ACTIVE = CHAINS.bsc;

export const SCOPES = [
  { label: "Swap", tag: "swap" },
  { label: "Trade", tag: "trade" },
  { label: "Transfer", tag: "transfer" },
  { label: "Sign", tag: "sign" },
];