// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IERC20Minimal {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
}

interface ISlipstreamPool {
    function swap(
        address recipient,
        bool zeroForOne,
        int256 amountSpecified,
        uint160 sqrtPriceLimitX96,
        bytes calldata data
    ) external returns (int256 amount0, int256 amount1);
    function token0() external view returns (address);
    function token1() external view returns (address);
}

/// @title ConvoySwapper
/// @notice Swaps exact-input USDC into a tokenized-stock ERC-20 through a single
///         Uniswap-V3-style pool, and emits one event per buy.
///
///         Exists because the B20 stock pools are not reachable through any
///         public router: they belong to factory 0x9CB220581b91b0C83223012FE69688b92aD07a76.
///         Routing by pool address is dex-agnostic and needs no registry.
///
///         The event log IS the product database. Audience buys and the agent's
///         own buys are the same event type, told apart by `buyer`; the agent puts
///         its reasoning in `note`, so the reasoning is permanent and public.
///
/// @dev Holds no funds between calls. Pulls exactly `amountIn` from the caller,
///      pays the pool in the swap callback, and never approves anything.
contract ConvoySwapper {
    address public immutable usdc;

    uint160 private constant MIN_SQRT_RATIO = 4295128739;
    uint160 private constant MAX_SQRT_RATIO =
        1461446703485210103287273052203988822378723970342;

    uint256 public constant MAX_NOTE_BYTES = 280;

    event StockBought(
        address indexed buyer,
        address indexed token,
        address indexed recipient,
        uint256 usdcIn,
        uint256 tokensOut,
        string note
    );

    error NotUsdc();
    error PoolDoesNotMatchTokens();
    error NotPool();
    error CallbackOverdraw();
    error InsufficientOutput();
    error NoteTooLong();

    uint256 private _expectedIn;

    constructor(address usdc_) {
        usdc = usdc_;
    }

    /// @param pool       Uniswap-V3-style pool holding usdc/tokenOut
    /// @param tokenOut   tokenized stock ERC-20 to receive
    /// @param amountIn   USDC amount in (6 decimals)
    /// @param minOut     minimum tokenOut out (token decimals), reverts below
    /// @param recipient  receives tokenOut directly
    /// @param note       optional public memo (agent reasoning); <= 280 bytes
    function swapExactUsdcIn(
        address pool,
        address tokenOut,
        uint256 amountIn,
        uint256 minOut,
        address recipient,
        string calldata note
    ) external returns (uint256 amountOut) {
        if (tokenOut == usdc) revert NotUsdc();
        if (bytes(note).length > MAX_NOTE_BYTES) revert NoteTooLong();

        ISlipstreamPool p = ISlipstreamPool(pool);
        address token0 = p.token0();
        address token1 = p.token1();

        bool zeroForOne;
        if (token0 == usdc && token1 == tokenOut) {
            zeroForOne = true;
        } else if (token1 == usdc && token0 == tokenOut) {
            zeroForOne = false;
        } else {
            revert PoolDoesNotMatchTokens();
        }

        IERC20Minimal(usdc).transferFrom(msg.sender, address(this), amountIn);
        _expectedIn = amountIn;

        (int256 amount0, int256 amount1) = p.swap(
            recipient,
            zeroForOne,
            int256(amountIn),
            zeroForOne ? MIN_SQRT_RATIO + 1 : MAX_SQRT_RATIO - 1,
            abi.encode(pool)
        );

        _expectedIn = 0;

        amountOut = uint256(-(zeroForOne ? amount1 : amount0));
        if (amountOut == 0 || amountOut < minOut) revert InsufficientOutput();

        emit StockBought(msg.sender, tokenOut, recipient, amountIn, amountOut, note);
    }

    function uniswapV3SwapCallback(
        int256 amount0Delta,
        int256 amount1Delta,
        bytes calldata data
    ) external {
        address pool = abi.decode(data, (address));
        if (msg.sender != pool) revert NotPool();

        uint256 owed = amount0Delta > 0
            ? uint256(amount0Delta)
            : uint256(amount1Delta);

        if (owed > _expectedIn) revert CallbackOverdraw();
        _expectedIn = 0;

        IERC20Minimal(usdc).transfer(pool, owed);
    }
}
