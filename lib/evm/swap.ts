/**
 * Uniswap v4 swaps on Robinhood Chain, straight from the coin page.
 *
 * Every coin launched by the MemeLauncher sits in one v4 pool: native ETH
 * (currency0 = 0x0) against the token, the launcher's fee tier, no hooks.
 * Quotes come from the V4Quoter (eth_call); swaps go through the Universal
 * Router's V4_SWAP command with SWAP_EXACT_IN_SINGLE → SETTLE_ALL → TAKE_ALL.
 * Buying pays ETH as msg.value; selling needs the Permit2 approval pair.
 */

import { encodeAbiParameters, encodePacked, parseAbi, type Address, type Hex } from "viem";
import { NATIVE_CURRENCY, robinhood } from "./chain";
import { EVM_LP_FEE, EVM_TICK_SPACING } from "./launch";

export const V4_QUOTER: Address = "0x8Dc178eFB8111BB0973Dd9d722ebeFF267c98F94";
export const UNIVERSAL_ROUTER: Address = "0x8876789976dEcBfCbBbe364623C63652db8C0904";
export const PERMIT2: Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

/** Universal Router command + v4 router actions (v4-periphery `Actions`). */
const CMD_V4_SWAP = 0x10;
const ACTION_SWAP_EXACT_IN_SINGLE = 0x06;
const ACTION_SETTLE_ALL = 0x0c;
const ACTION_TAKE_ALL = 0x0f;

export interface PoolKey {
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  hooks: Address;
}

/** The launcher's pool for a coin: ETH (0x0, always currency0) vs the token. */
export function poolKeyFor(token: Address, fee = EVM_LP_FEE, tickSpacing = EVM_TICK_SPACING): PoolKey {
  return { currency0: NATIVE_CURRENCY, currency1: token, fee, tickSpacing, hooks: robinhood.hooks };
}

const poolKeyType = {
  type: "tuple",
  components: [
    { name: "currency0", type: "address" },
    { name: "currency1", type: "address" },
    { name: "fee", type: "uint24" },
    { name: "tickSpacing", type: "int24" },
    { name: "hooks", type: "address" },
  ],
} as const;

export const v4QuoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    // Not `view` on-chain (it reverts internally and catches), but it is meant for eth_call.
    stateMutability: "view",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { ...poolKeyType, name: "poolKey" },
          { name: "zeroForOne", type: "bool" },
          { name: "exactAmount", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
      },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
] as const;

export const universalRouterAbi = parseAbi(["function execute(bytes commands, bytes[] inputs, uint256 deadline) payable"]);
export const erc20ApproveAbi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

/** Build the Universal Router call for an exact-input single-pool swap (pure). */
export function encodeV4Swap(p: { poolKey: PoolKey; zeroForOne: boolean; amountIn: bigint; minAmountOut: bigint; deadlineSec: number }): {
  commands: Hex;
  inputs: Hex[];
  deadline: bigint;
  value: bigint;
} {
  const currencyIn = p.zeroForOne ? p.poolKey.currency0 : p.poolKey.currency1;
  const currencyOut = p.zeroForOne ? p.poolKey.currency1 : p.poolKey.currency0;
  const actions = encodePacked(["uint8", "uint8", "uint8"], [ACTION_SWAP_EXACT_IN_SINGLE, ACTION_SETTLE_ALL, ACTION_TAKE_ALL]);
  const swapParams = encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { ...poolKeyType, name: "poolKey" },
          { name: "zeroForOne", type: "bool" },
          { name: "amountIn", type: "uint128" },
          { name: "amountOutMinimum", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
      },
    ],
    [{ poolKey: p.poolKey, zeroForOne: p.zeroForOne, amountIn: p.amountIn, amountOutMinimum: p.minAmountOut, hookData: "0x" }]
  );
  const settle = encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [currencyIn, p.amountIn]);
  const take = encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [currencyOut, p.minAmountOut]);
  const v4Input = encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [actions, [swapParams, settle, take]]);
  return {
    commands: encodePacked(["uint8"], [CMD_V4_SWAP]),
    inputs: [v4Input],
    deadline: BigInt(p.deadlineSec),
    value: currencyIn === NATIVE_CURRENCY ? p.amountIn : 0n,
  };
}

export function applySlippage(amountOut: bigint, slippageBps: number): bigint {
  return (amountOut * BigInt(10_000 - slippageBps)) / 10_000n;
}
