# Sales Analytics and Forecasting Dashboard

An end-to-end student project built with a vanilla HTML/CSS/JavaScript dashboard and a FastAPI/Python analytics API. It uses the supplied Sample Superstore dataset.

## Run it

1. Open a terminal in this folder.
2. Install packages: `py -m pip install --only-binary=:all: -r requirements.txt`
3. Start the application: `py -m uvicorn backend.app:app --reload`
4. Open `http://127.0.0.1:8000` in a browser.

## Features

- Filterable sales, profit, order, quantity, and margin KPIs
- Sales trend, category mix, region performance, and top-product analysis
- Linear Regression, Random Forest, and XGBoost comparison
- Six-month sales forecast using the best-performing model
