# Server

Node.js process that ingests candles, runs strategies, and serves the client.
Subsystems are wired together only in `src/index.js` and meet through event
emitters, so each can be tested alone.

| Subsystem | Entry | Job |
|---|---|---|
| Ingest | `src/ingest.js` | Binance kline socket to Postgres, five timeframes |
| Repair | `src/backfill.js`, `src/history.js`, `src/audit.js` | Fill gaps, deepen history, check every 15 minutes |
| Indicators | `src/indicatorEngine.js` | Compute all indicators on each closed candle |
| Strategy runner | `src/strategyRunner.js` | Run one strategy, fill its signals |
| Broker | `src/PaperBroker.js` | Cash, lots and PnL in exact integers; no I/O |
| Backtest | `src/backtest/` | Replay and walk-forward, in a worker thread |
| Engine bridge | `src/engineBridge.js` | Optional C++ engine over ZeroMQ |
| REST | `src/app.js` | Port 4000 |
| Broadcast | `src/broadcast.js` | WebSocket on port 8080 |

## How an order is filled

1. A strategy signals on the close of candle N.
2. The order fills at the open of candle N+1, plus fees and slippage. If that
   candle was missed, the signal is dropped.
3. The fill is saved to Postgres, and only then applied in memory. If the save
   fails the book is unchanged, and it is reloaded before the next order.

Manual orders fill at once, at the last price plus the same costs.

## API

| Method and path (under `/api`) | Purpose |
|---|---|
| `GET /health` | Server and database status |
| `GET /candles`, `GET /timeframes` | Price history and what is stored |
| `GET /audit` | Data integrity report |
| `GET /balance`, `/positions`, `/trades` | Account state |
| `POST /orders`, `POST /positions/:lotId/close` | Manual trading |
| `GET /strategy/status`, `POST /strategy/start`, `/strategy/stop` | Control the running strategy |
| `/strategies` | Create, read, update, delete, validate and start saved rules |
| `POST /backtest` | Run one backtest |
| `POST /backtest/walk-forward` | Tune on one window, test on the next |

A walk-forward request takes a saved strategy and the values to try for each of
its `params`:

```json
{
  "strategyId": 5,
  "grid": { "oversold": [25, 30, 35], "overbought": [65, 70, 75] },
  "trainBars": 1000,
  "testBars": 250,
  "objective": "sharpe"
}
```

## Settings

Set these in `.env`. Everything except the database password has a default.

| Variable | Default | Meaning |
|---|---|---|
| `STARTING_BALANCE` | `10000.00` | Virtual cash; must cover one whole unit |
| `PAPER_FEE_BPS`, `PAPER_SLIPPAGE_BPS` | `10`, `5` | Live costs per side, whole basis points |
| `STRATEGY` | `ema` | Strategy that starts with the server |
| `EXECUTION_MODE` | `node` | `node`, `shadow` (compare with C++) or `cpp` (C++ trades) |
| `INTERVALS` | all five | Timeframes to ingest |
| `TARGET_CANDLES` | per timeframe | One retention cap for every timeframe |

Default history: 50,000 candles for 1m and 5m, 35,000 for 15m, 20,000 for 1h,
and the full listing for 1d.

`cpp` mode trades only the EMA crossover the engine was started with. Starting
anything else is refused.

## Run

```bash
cp .env.example .env     # then set PGPASSWORD
npm start
npm test
```
