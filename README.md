# LowLatencyInfra

A paper-trading platform for BTCUSDT: live Binance candles, 29 indicators, a
rule builder for strategies, a backtester with walk-forward testing, and an
optional C++ engine. No real money is ever traded.

```
Binance ──ws──> ingest ──> Postgres
                  │
                  └──> indicators ──> strategy ──> paper broker ──> trades, positions
                           │              ▲
                           │              └── C++ engine (optional, ZeroMQ)
                           └──> WebSocket ──> React client
```

| Folder | What it is |
|---|---|
| [server/](server/README.md) | Node.js: ingestion, REST API, WebSocket, broker, backtests |
| [client/](client/) | React and Vite: Screener, Backtest and Account pages |
| [engine/](engine/README.md) | C++ execution engine, EMA crossover only |
| [db/](db/) | Schema and migrations |

## Setup

You need Node.js 20 or later and PostgreSQL. The C++ engine is optional.

```bash
createdb -U postgres trading
psql -U postgres -d trading -f db/schema.sql
for f in db/migrations/*.sql; do psql -U postgres -d trading -f "$f"; done

cd server
npm install
cp .env.example .env      # set PGPASSWORD and STARTING_BALANCE
npm start

cd ../client              # in a second terminal
npm install
npm run dev               # http://localhost:5173
```

The first start downloads about 160,000 candles from Binance, which takes a
minute or two.

The broker trades whole units only, so `STARTING_BALANCE` has to cover at least
one BTC.

## Tests

```bash
cd server && npm test
```

## Good to know

- There is no login, and the ports listen on every network interface. Run it on
  a network you trust.
- Strategy signals fill at the next candle's open, with fees and slippage. The
  backtester uses the same rule and defaults.
