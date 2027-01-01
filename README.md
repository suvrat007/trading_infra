<p align="center">
  <img src="docs/assets/banner.png" alt="LowLatencyInfra: build, backtest and paper trade Bitcoin strategies on live prices">
</p>

<h1 align="center">LowLatencyInfra</h1>

<p align="center">
  Watch live Bitcoin prices, build a strategy without writing code, test it on<br>
  years of history, then let it trade with simulated money.
</p>

<p align="center">
  <img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js%2020%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React%2019-087EA4?style=flat-square&logo=react&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="C++" src="https://img.shields.io/badge/C%2B%2B-00599C?style=flat-square&logo=cplusplus&logoColor=white">
  <img alt="ZeroMQ" src="https://img.shields.io/badge/ZeroMQ-DF0000?style=flat-square&logo=zeromq&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white">
</p>

<p align="center">
  <a href="#what-it-does">Features</a> ·
  <a href="#a-quick-tour">Tour</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#run-it-yourself">Run it</a> ·
  <a href="#limits">Limits</a>
</p>

![Demo: building a strategy, backtesting it, checking it on unseen data and paper trading it](docs/assets/demo.gif)

> [!NOTE]
> Simulated trading only. No real orders are ever sent, and nothing here is
> investment advice.

## What it does

- **Live chart** in five timeframes (1m, 5m, 15m, 1h, 1d), with 29 indicators
  calculated on the server
- **Strategy builder** that turns dropdown choices into rules, with no code
- **Backtesting** with fees and slippage included
- **Walk-forward testing** to catch strategies that only look good on the data
  they were tuned on
- **Paper trading** at live prices, long and short, by hand or by a strategy
- **Self-repairing data**: gaps in the price history are found and refilled
- **Optional C++ engine** that can run the EMA crossover strategy over ZeroMQ

## A quick tour

### 1. Build a strategy

Pick indicators from dropdowns to say when to enter and when to exit. Turn any of
them on to see them on the live chart.

![Live chart with indicators and the strategy builder](docs/screenshots/chart-and-strategy-builder.png)

### 2. Backtest a strategy

Pick a saved strategy and run it. You get the return, the worst drop, the win
rate and the costs paid. Every trade is marked on the price chart, next to a
comparison with simply buying and holding.

![Backtest results with trades marked on the chart](docs/screenshots/backtest.png)

A big return here proves little by itself. That is what the next step is for.

### 3. Check that it is not just luck

Walk-forward testing picks the best settings on one stretch of history, then
tests them on the stretch that follows, and repeats. In this run, an RSI strategy
averaged +4.37% on the data it was tuned on and -0.51% on data it had not seen.

![Walk-forward results, tuned versus unseen data](docs/screenshots/walk-forward.png)

### 4. Paper trade it

Open long and short positions at the live price and close each one separately.
Open positions update as the price moves.

![Paper trading panel with an open position](docs/screenshots/paper-trading.png)

### 5. Review the account

The Account page lists every closed trade, charts the running profit and loss,
and starts or stops the built-in strategies.
The trades below were opened and closed within a minute or so, so nearly all of the loss
is fees and slippage.

![Account page with trade history](docs/screenshots/account.png)

## How it works

```mermaid
flowchart LR
    B[Binance] -- WebSocket --> I[Ingest]
    I --> DB[(PostgreSQL)]
    I --> N[Indicators]
    N --> S[Strategy]
    N -. ZeroMQ .-> C[C++ engine, optional]
    S --> P[Paper broker]
    C -.-> P
    P --> DB
    N -- WebSocket --> R[React app]
    P -- WebSocket --> R
```

A few choices worth knowing about:

- **No peeking at the future.** A strategy decides when a candle closes and its
  order fills at the next candle's open. Live trading and backtests share this
  rule and the same default costs.
- **Save first.** A trade is written to the database before the account in memory
  changes, so a failed write cannot leave the two disagreeing.
- **Exact money.** The broker keeps balances and PnL as integers, not floats.
- **Rules are data.** Strategies are stored as validated JSON, and user input is
  never run as code.

## Built with

| Part | Tools |
|---|---|
| [client/](client/) | React 19, Vite, Redux Toolkit, Lightweight Charts |
| [server/](server/README.md) | Node.js, Express, ws, raw SQL through pg |
| [db/](db/) | PostgreSQL, with candles partitioned by timeframe |
| [engine/](engine/README.md) | C++, ZeroMQ |

## Run it yourself

You need Node.js 20 or later and PostgreSQL. The C++ engine is optional.

```bash
git clone https://github.com/suvrat007/trading_infra.git
cd trading_infra

createdb -U postgres trading
psql -U postgres -d trading -f db/schema.sql
for f in db/migrations/*.sql; do psql -U postgres -d trading -f "$f"; done

cd server
npm install
cp .env.example .env
```

Open `server/.env`, set `PGPASSWORD`, and add `STARTING_BALANCE=1000000.00`. The
broker trades whole units only, so the balance has to cover at least one BTC.

```bash
npm start
```

Then, in a second terminal:

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. The first start downloads about 160,000 candles from
Binance, which takes a minute or two.

The EMA crossover strategy starts with the server and places paper trades on its
own. Press **Stop** in the header to turn it off.

API routes and settings are in the [server README](server/README.md).

## Tests

```bash
cd server && npm test
```

## Limits

- There is no login, and the ports listen on every network interface. Run it on
  a network you trust, not on a public server.
- One symbol and one running strategy at a time.
- The C++ engine supports the EMA crossover only.
