# Stock Market Volatility Predictor

A web-based machine-learning project that estimates a stock's next trading-day closing price and upcoming short-term volatility using historical daily market data.

## Backend API

- Base URL: https://stock-market-2-backend.onrender.com
- Health: https://stock-market-2-backend.onrender.com/api/health
- Model information: https://stock-market-2-backend.onrender.com/api/model-info

> The uploaded frontend source does not include a public frontend URL or GitHub repository URL. Add those links here after confirming the published addresses.

## Features

- Enter a stock ticker symbol (examples include AAPL, MSFT, TSLA, NVDA, GOOGL and AMZN).
- Fetch historical daily prices using Yahoo Finance through `yfinance`.
- Predict next-day closing price and percentage change.
- Estimate upcoming five-trading-day volatility and annualize it.
- Classify volatility as Low, Moderate, High, or Extreme.
- Display historical closing price and 20-day moving average charts.
- Display 20-day rolling annualized volatility.
- Save and view recent prediction history in MySQL.
- Check backend and database status.

## Architecture

1. **Frontend:** HTML, CSS, JavaScript and Chart.js. It accepts ticker symbols, calls the API, renders result cards and charts, and displays prediction history.
2. **Backend:** Python Flask API with request validation and prediction orchestration.
3. **Market data:** `yfinance` retrieves historical daily price data from Yahoo Finance.
4. **Feature engineering:** pandas and NumPy calculate returns, lags, rolling means and volatility, moving-average ratios, high-low range, volume change, and RSI.
5. **Machine learning:** Two scikit-learn `GradientBoostingRegressor` models estimate next-day log return and next-five-day volatility. The serialized bundle is loaded using joblib.
6. **Database:** MySQL through PyMySQL stores prediction records.
7. **Hosting:** Frontend hosting is independent; the provided `config.js` points to the Render backend URL above.

## Repository structure

### Frontend

```text
stock_market_2_frontend/
├── index.html
├── style.css
├── config.js
├── script.js
└── README.md
```

### Backend

```text
stock_market_2_backend/
├── app.py
├── db.py
├── features.py
├── train.py
├── requirements.txt
├── render.yaml
├── schema.sql
└── model/
    └── volatility_model.joblib
```

## Prediction workflow

1. The user enters a ticker symbol and submits the form.
2. The frontend sends JSON to `POST /api/predict`.
3. The backend validates the symbol and retrieves up to two years of daily historical data. Downloaded data is cached in memory for one hour per ticker.
4. Feature engineering creates the latest complete row of 17 model features using historical information.
5. The return model predicts the next-day log return. The volatility model estimates the standard deviation of the next five daily returns.
6. The API converts the predicted log return into an estimated next close and annualizes volatility using the square root of 252 trading days.
7. The backend attempts to save the prediction in MySQL and returns the result plus up to 120 observations for charting.
8. The frontend updates the result cards, charts, and recent-history table.

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API name and endpoint overview |
| `GET` | `/api/health` | Reports model-file and database status |
| `GET` | `/api/model-info` | Returns feature names and stored evaluation metrics |
| `POST` | `/api/predict` | Runs a prediction for a ticker |
| `GET` | `/api/history` | Returns recent saved predictions |

### Prediction request

Send JSON to `POST /api/predict`:

```json
{
  "ticker": "AAPL"
}
```

Example response fields include:

- `ticker`, `as_of_date`
- `last_close`, `predicted_close`
- `predicted_change_pct`
- `predicted_volatility`, `annualized_volatility`
- `volatility_level`
- `saved_to_db`
- `chart` containing `dates`, `close`, `ma20`, and `vol20`

History supports `limit` and `ticker` query parameters, for example:

```text
GET /api/history?limit=15&ticker=AAPL
```

## Machine-learning features

The feature module calculates 17 features:

- One-day log return and lagged returns
- Absolute return
- 5-, 10-, and 20-day mean returns
- 5-, 10-, and 20-day rolling volatility
- 5-to-20-day volatility ratio
- Price-to-moving-average ratios
- High-low range relative to close
- Log volume change
- RSI-14 (normalized)

The targets are the next trading day's log return and the standard deviation of the following five daily returns. The training script uses a chronological per-ticker train/test split, with the final 20% reserved for testing, and expanding-window time-series cross-validation.

The bundled model metadata identifies Yahoo Finance histories for 16 tickers as its training source. The model bundle stores both estimators, the feature list, and evaluation metrics. These metrics describe the saved training/evaluation run and do not guarantee future results.

## Local setup

### 1. Backend

Use a Python version compatible with the pinned packages in `requirements.txt` (the Render configuration specifies Python 3.12.3).

Windows:

```bat
cd stock_market_2_backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

macOS/Linux:

```bash
cd stock_market_2_backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python app.py
```

The API runs on `http://localhost:5000` by default. Check `http://localhost:5000/api/health`.

The model file must be present at:

```text
model/volatility_model.joblib
```

### 2. Frontend

The provided `config.js` currently contains the deployed API base URL:

```js
window.API_BASE_URL = "https://stock-market-2-backend.onrender.com";
```

For local backend testing, change it to:

```js
window.API_BASE_URL = "http://localhost:5000";
```

Serve the frontend with a local static server. For example:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in a browser. Do not commit environment secrets to the frontend.

## Retraining the model

The backend includes `train.py`. By default it downloads historical data for the configured list of ticker symbols:

```bash
python train.py
```

To specify tickers and history length:

```bash
python train.py --tickers AAPL MSFT TSLA --years 8
```

For an offline synthetic-data demonstration:

```bash
python train.py --synthetic
```

The trained model is written to `model/volatility_model.joblib`. Keep the scikit-learn version compatible with the one used to create the serialized model; changing versions can cause compatibility warnings or loading errors.

## Database configuration

The backend supports either separate MySQL settings or a single connection URI.

### Separate environment variables

- `DB_HOST`
- `DB_PORT` (default `3306`)
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `DB_SSL` (enabled by default)
- `DB_CA_CERT` (optional CA certificate contents)
- `DB_CA_PATH` (optional path to a CA certificate)

### Alternative

- `DATABASE_URL` — MySQL service URI. When present, it takes precedence over the separate DB settings.

The backend creates the `predictions` table automatically. It stores ticker, as-of date, last close, predicted close, predicted change, predicted volatility, annualized volatility, volatility category, and creation timestamp.

**Security:** Set credentials in local environment variables or the hosting provider's secret settings. Never commit `.env`, passwords, or private certificates to GitHub.

## Render deployment

The backend repository contains `render.yaml`. The configured build and start commands are:

```bash
pip install -r requirements.txt
gunicorn app:app --workers 1 --timeout 120 --bind 0.0.0.0:$PORT
```

Set the database environment variables in Render and configure `CORS_ORIGINS` to the actual frontend origin. The supplied deployment YAML uses a wildcard default; restrict this to the published frontend origin for a public deployment.

After deployment, check:

```text
https://stock-market-2-backend.onrender.com/api/health
```

Free hosting plans may sleep while idle, so the first request can be slower. Database history requires a reachable MySQL service; predictions can still be returned when saving fails.

## Limitations and disclaimer

- Short-term stock prices and volatility are inherently uncertain.
- The application depends on an external Yahoo Finance data source and network access.
- The estimates are model outputs, not guaranteed future prices.
- Stored evaluation metrics are not proof of future profitability or general performance.
- The application is an educational project and is not financial advice or a recommendation to buy or sell securities.

## Contributor

- **Torikul Islam Patoary** — Student ID: **242031009**
