import { parseAbi } from "viem"

/**
 * Human-readable ABI for IMemeLauncher (packages/contracts/src/interfaces/IMemeLauncher.sol).
 * Keep in sync with the Solidity interface; `packages/contracts/test/AbiParity.t.sol` + the chains test guard this.
 */
export const memeLauncherAbi = parseAbi([
  'struct TokenParams { string name; string symbol; uint8 decimals; uint256 totalSupply; string logo; string description; string website; string socials; }',
  'struct LiquidityParams { uint256 ethAmount; uint256 tokenAmount; uint24 fee; int24 tickSpacing; uint160 expectedSqrtPriceX96; uint256 deadline; uint32 lockDuration; uint256 firstBuyEth; uint256 firstBuyMinOut; }',
  'struct FeeCaps { uint256 maxCreationFee; uint256 maxLiquidityFee; }',
  'struct PermitData { uint256 value; uint256 deadline; uint8 v; bytes32 r; bytes32 s; }',
  'event TokenCreated(address indexed creator, address indexed token, string name, string symbol, uint256 totalSupply, uint8 decimals, bytes32 salt, uint256 timestamp)',
  'event PoolCreated(address indexed token, address indexed creator, bytes32 indexed poolId, uint256 positionTokenId, uint24 fee, int24 tickSpacing, uint160 sqrtPriceX96, uint256 ethAmount, uint256 tokenAmount, uint128 liquidity, int24 tickLower, int24 tickUpper)',
  'event FeePaid(uint8 indexed kind, address indexed payer, address indexed token, uint256 amount, address treasury)',
  'event PositionLocked(address indexed token, uint256 indexed positionTokenId, address indexed owner, address lock, uint64 unlockTime)',
  'event FirstBuy(address indexed token, address indexed buyer, uint256 ethIn, uint256 tokensOut)',
  'error Paused()',
  'error FeeAboveCap(uint256 fee, uint256 cap)',
  'error IncorrectValue(uint256 expected, uint256 received)',
  'error InvalidParams(string reason)',
  'error UnsupportedFeeTier(uint24 fee, int24 tickSpacing)',
  'error PriceMismatch(uint160 expected, uint160 computed)',
  'error NotLauncherToken(address token)',
  'error DeadlineExpired()',
  'error TransferFailed()',
  'error FirstBuyTooSmall(uint256 tokensOut, uint256 minOut)',
  'function createToken(TokenParams p, bytes32 salt, uint256 maxCreationFee) payable returns (address token)',
  'function launch(TokenParams p, LiquidityParams l, bytes32 salt, FeeCaps caps) payable returns (address token, bytes32 poolId, uint256 positionTokenId)',
  'function createPool(address token, LiquidityParams l, PermitData permit, uint256 maxLiquidityFee) payable returns (bytes32 poolId, uint256 positionTokenId)',
  'function predictTokenAddress(address creator, bytes32 salt, TokenParams p) view returns (address)',
  'function isLauncherToken(address token) view returns (bool)',
  'function isSupportedFeeTier(uint24 fee, int24 tickSpacing) view returns (bool)',
  'function spacingForFee(uint24 fee) pure returns (int24)',
  'function quote() view returns (uint256 creationFee, uint256 liquidityFee, address treasury, bool paused)',
  'function positionLock() view returns (address)',
  'function computeSqrtPriceX96(uint256 ethAmount, uint256 tokenAmount) pure returns (uint160)',
])

export const launchFeeConfigAbi = parseAbi([
  'event CreationFeeUpdated(uint256 previousFee, uint256 newFee)',
  'event LiquidityFeeUpdated(uint256 previousFee, uint256 newFee)',
  'event TreasuryUpdated(address previousTreasury, address newTreasury)',
  'event PausedUpdated(bool paused)',
  'function creationFee() view returns (uint256)',
  'function liquidityFee() view returns (uint256)',
  'function treasury() view returns (address)',
  'function paused() view returns (bool)',
  'function MAX_FEE() view returns (uint256)',
  'function owner() view returns (address)',
  'function pendingOwner() view returns (address)',
  'function setCreationFee(uint256 fee)',
  'function setLiquidityFee(uint256 fee)',
  'function setTreasury(address treasury)',
  'function setPaused(bool paused)',
])

export const memeTokenAbi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
  'function nonces(address) view returns (uint256)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)',
  'function logo() view returns (string)',
  'function description() view returns (string)',
  'function website() view returns (string)',
  'function socials() view returns (string)',
  'function deployer() view returns (address)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
])

/** Minimal Uniswap v4 read ABIs used by the app (StateView / PositionManager / Permit2 / PoolManager events). */
export const stateViewAbi = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
  'function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)',
  'function getPositionInfo(bytes32 poolId, address owner, int24 tickLower, int24 tickUpper, bytes32 salt) view returns (uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128)',
  'function getFeeGrowthInside(bytes32 poolId, int24 tickLower, int24 tickUpper) view returns (uint256 feeGrowthInside0X128, uint256 feeGrowthInside1X128)',
])

export const positionManagerAbi = parseAbi([
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function nextTokenId() view returns (uint256)',
  'function getPoolAndPositionInfo(uint256 tokenId) view returns (PoolKey poolKey, uint256 info)',
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128 liquidity)',
  'function poolKeys(bytes25 poolId) view returns (address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)',
  'function modifyLiquidities(bytes unlockData, uint256 deadline) payable',
  'function multicall(bytes[] data) payable returns (bytes[] results)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed id)',
])

export const poolManagerAbi = parseAbi([
  'event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)',
  'event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)',
])

export const permit2Abi = parseAbi([
  'function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
])

export const chainlinkAggregatorAbi = parseAbi([
  'function decimals() view returns (uint8)',
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
])

export const positionLockAbi = parseAbi([
  'event Locked(uint256 indexed tokenId, address indexed owner, uint64 unlockTime)',
  'event Extended(uint256 indexed tokenId, uint64 unlockTime)',
  'event Withdrawn(uint256 indexed tokenId, address indexed owner)',
  'event FeesCollected(uint256 indexed tokenId, address indexed owner, address recipient)',
  'event OwnerChanged(uint256 indexed tokenId, address indexed previousOwner, address indexed newOwner)',
  'error NotOwner()',
  'error StillLocked(uint64 unlockTime)',
  'error InvalidDuration()',
  'error UnknownPosition()',
  'error OnlyPositionManager()',
  'error ZeroAddress()',
  'function MIN_LOCK() view returns (uint64)',
  'function MAX_LOCK() view returns (uint64)',
  'function positionManager() view returns (address)',
  'function locks(uint256 tokenId) view returns (address owner, uint64 unlockTime)',
  'function collectFees(uint256 tokenId, address recipient)',
  'function extend(uint256 tokenId, uint64 newUnlockTime)',
  'function withdraw(uint256 tokenId)',
  'function transferOwnership(uint256 tokenId, address newOwner)',
])

/** ERC-721 safeTransferFrom with data, used to lock a position: data = abi.encode(beneficiary, unlockTime). */
export const erc721SafeTransferAbi = parseAbi([
  'function safeTransferFrom(address from, address to, uint256 tokenId, bytes data)',
  'function ownerOf(uint256 tokenId) view returns (address)',
])
