from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Optional
import re

import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

SOURCES = {
    "superstore": {"name": "Superstore", "file": DATA_DIR / "Sample - Superstore.csv", "note": "Transaction-level sales, profit, customer and regional data."},
    "walmart": {"name": "Walmart", "file": DATA_DIR / "walmart.csv", "note": "Transaction-level Walmart sample sales data."},
    "amazon": {"name": "Amazon", "file": DATA_DIR / "amazon.csv", "note": "Amazon product catalog data. Price and review insights, not recorded sales transactions."},
    "custom": {"name": "Your upload", "file": UPLOAD_DIR / "custom.csv", "note": "Your uploaded dataset, mapped automatically to dashboard fields."},
}

app = FastAPI(title="SalesScope Analytics API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=False, allow_methods=["*"], allow_headers=["*"])


def number(value: pd.Series) -> pd.Series:
    # Keep the first numeric amount. This handles currency symbols, commas and
    # price ranges such as "$12,000-$15,000" without joining both values together.
    cleaned = value.astype(str).str.replace(",", "", regex=False).str.extract(r"(-?\d+(?:\.\d+)?)", expand=False)
    return pd.to_numeric(cleaned, errors="coerce").fillna(0)


def standardize(data: pd.DataFrame, source: str) -> pd.DataFrame:
    lower = {str(column).strip().lower(): column for column in data.columns}
    def column(*names: str, default: object = "Unknown") -> pd.Series:
        for name in names:
            if name.lower() in lower:
                return data[lower[name.lower()]]
        if isinstance(default, pd.Series):
            return default
        return pd.Series([default] * len(data), index=data.index)
    date = pd.to_datetime(column("Order Date", "Date", "order_date", "purchase date"), errors="coerce")
    sales = number(column("Sales", "Revenue", "Amount", "discounted_price", "price", "Cars Prices", "Car Price", default=0))
    profit = number(column("Profit", default=0))
    if source == "amazon":
        # Amazon publishes product catalog prices and reviews, not order revenue or profit.
        profit = sales * 0
        date = pd.Series(pd.Timestamp("2024-01-01"), index=data.index)
    normalized = pd.DataFrame({
        "Order ID": column("Order ID", "order_id", "review_id", default=pd.Series("Record-" + data.index.astype(str), index=data.index)),
        "Order Date": date.fillna(pd.Timestamp("2024-01-01")),
        "Region": column("Region", default="All regions").fillna("All regions"),
        "Category": column("Category", "category", "Company Names", "Brand", "Fuel Types", default="Uncategorized").fillna("Uncategorized"),
        "Segment": column("Segment", "segment", default="All customers").fillna("All customers"),
        "Product Name": column("Product Name", "product_name", "product", "Cars Names", "Car Name", "Name", default="Unnamed product").fillna("Unnamed product"),
        "Sales": sales,
        "Profit": profit,
        "Quantity": number(column("Quantity", "quantity", default=1)).replace(0, 1),
        "Discount": number(column("Discount", "discount", "discount_percentage", default=0)),
        "Demand Proxy": number(column("rating_count", "Rating Count", default=0)),
    })
    if source == "amazon":
        normalized["Category"] = normalized["Category"].astype(str).str.split("|").str[0].str.strip().replace("", "Other")
    return normalized.dropna(subset=["Order Date"]).copy()


@lru_cache(maxsize=8)
def sales_data(source: str = "superstore") -> pd.DataFrame:
    if source not in SOURCES or not SOURCES[source]["file"].exists():
        raise FileNotFoundError(f"Data source '{source}' is unavailable.")
    file = SOURCES[source]["file"]
    if source == "superstore":
        raw = pd.read_csv(file, encoding="cp1252")
    elif source == "amazon":
        raw = pd.read_csv(file, encoding="utf-8")
    else:
        raw = pd.read_csv(file, encoding_errors="replace")
    return standardize(raw, source)


def filtered_data(source: str, region: Optional[str], category: Optional[str], segment: Optional[str], start_date: Optional[str], end_date: Optional[str]) -> pd.DataFrame:
    data = sales_data(source).copy()
    for field, value in [("Region", region), ("Category", category), ("Segment", segment)]:
        if value and value != "All":
            data = data[data[field] == value]
    if start_date: data = data[data["Order Date"] >= pd.Timestamp(start_date)]
    if end_date: data = data[data["Order Date"] <= pd.Timestamp(end_date)]
    return data


def records(frame: pd.DataFrame, date_column: str = "month") -> list[dict]:
    output = frame.copy()
    if date_column in output: output[date_column] = output[date_column].astype(str)
    return output.round(2).to_dict(orient="records")


@app.get("/api/sources")
def sources():
    return [{"id": key, "name": value["name"], "note": value["note"], "available": value["file"].exists()} for key, value in SOURCES.items()]


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Upload a CSV file. Excel files can be saved as CSV first.")
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(400, "Upload a file smaller than 15 MB.")
    try:
        (UPLOAD_DIR / "custom.csv").write_bytes(content)
        sales_data.cache_clear()
        dashboard.cache_clear()
        forecast.cache_clear()
        data = sales_data("custom")
    except Exception as error:
        raise HTTPException(400, f"Could not read this CSV: {error}") from error
    return {"message": "Dataset uploaded and mapped to the dashboard.", "rows": len(data), "source": "custom"}


@app.get("/api/filters")
def filters(source: str = "superstore"):
    try: data = sales_data(source)
    except FileNotFoundError as error: raise HTTPException(404, str(error)) from error
    return {"regions": sorted(data["Region"].dropna().unique().tolist()), "categories": sorted(data["Category"].dropna().unique().tolist()), "segments": sorted(data["Segment"].dropna().unique().tolist()), "date_range": {"start": data["Order Date"].min().strftime("%Y-%m-%d"), "end": data["Order Date"].max().strftime("%Y-%m-%d")}, "source_note": SOURCES[source]["note"]}


@app.get("/api/dashboard")
@lru_cache(maxsize=96)
def dashboard(source: str = "superstore", region: Optional[str] = None, category: Optional[str] = None, segment: Optional[str] = None, start_date: Optional[str] = None, end_date: Optional[str] = None):
    data = filtered_data(source, region, category, segment, start_date, end_date)
    monthly = data.set_index("Order Date").resample("MS").agg(sales=("Sales", "sum"), profit=("Profit", "sum")).reset_index().rename(columns={"Order Date": "month"})
    monthly["month"] = monthly["month"].dt.strftime("%b %Y")
    categories = data.groupby("Category", as_index=False).agg(sales=("Sales", "sum"), profit=("Profit", "sum"))
    regions = data.groupby("Region", as_index=False).agg(sales=("Sales", "sum"), profit=("Profit", "sum"))
    top_products = data.groupby("Product Name", as_index=False).agg(sales=("Sales", "sum"), profit=("Profit", "sum")).nlargest(7, "sales").rename(columns={"Product Name": "product"})
    total_sales = data["Sales"].sum()
    return {"kpis": {"sales": round(float(total_sales), 2), "profit": round(float(data["Profit"].sum()), 2), "orders": int(data["Order ID"].nunique()), "quantity": int(data["Quantity"].sum()), "margin": round(float(data["Profit"].sum() / total_sales * 100) if total_sales else 0, 2)}, "monthly": records(monthly), "categories": records(categories), "regions": records(regions), "top_products": records(top_products), "source_note": SOURCES[source]["note"], "chart_mode": "catalog" if source == "amazon" else "time"}


def features(monthly: pd.DataFrame) -> pd.DataFrame:
    result = monthly.copy(); result["index"] = np.arange(len(result)); result["month_number"] = result["month"].dt.month; result["quarter"] = result["month"].dt.quarter
    return result


@app.get("/api/forecast")
@lru_cache(maxsize=96)
def forecast(source: str = "superstore", region: Optional[str] = None, category: Optional[str] = None, segment: Optional[str] = None, months: int = Query(default=6, ge=1, le=12)):
    data = filtered_data(source, region, category, segment, None, None)
    if source == "amazon":
        # Amazon's supplied file has no order date or transaction history. This is explicitly
        # a catalog-demand outlook using review volume as a demand signal, not a sales forecast.
        score = (data["Sales"] * np.log1p(data["Demand Proxy"].clip(lower=0))).sort_values().to_numpy()
        if len(score) < 12:
            return {"error": "Not enough Amazon catalog records for a demand outlook."}
        buckets = [float(chunk.sum()) for chunk in np.array_split(score, 12)]
        baseline = max(float(np.mean(buckets[-4:])), 1.0)
        outlook = [baseline * factor for factor in (0.98, 1.02, 1.05, 1.01, 1.07, 1.10)][:months]
        return {
            "proxy": True,
            "best_model": "Review-based demand outlook",
            "metrics": {"Catalog demand proxy": {"mae": 0, "rmse": 0, "r2": 0}},
            "history": [{"month": f"Catalog {index + 1}", "sales": round(value, 2)} for index, value in enumerate(buckets)],
            "forecast": [{"month": f"Outlook {index + 1}", "sales": round(value, 2)} for index, value in enumerate(outlook)],
        }
    monthly = data.set_index("Order Date").resample("MS")["Sales"].sum().reset_index().rename(columns={"Order Date": "month", "Sales": "sales"})
    if len(monthly) < 18:
        return {"error": "This source does not have enough dated sales history for a reliable forecast."}
    prepared = features(monthly); split = max(12, len(prepared) - 12); cols = ["index", "month_number", "quarter"]; train, test = prepared.iloc[:split], prepared.iloc[split:]
    models = {"Linear Regression": LinearRegression(), "Random Forest": RandomForestRegressor(n_estimators=180, random_state=42, min_samples_leaf=1)}; results = {}; trained = {}
    for name, model in models.items():
        model.fit(train[cols], train["sales"]); prediction = model.predict(test[cols]); results[name] = {"mae": round(float(mean_absolute_error(test["sales"], prediction)), 2), "rmse": round(float(np.sqrt(mean_squared_error(test["sales"], prediction))), 2), "r2": round(float(r2_score(test["sales"], prediction)), 3)}; model.fit(prepared[cols], prepared["sales"]); trained[name] = model
    best = min(results, key=lambda name: results[name]["rmse"]); future_dates = pd.date_range(monthly["month"].max() + pd.offsets.MonthBegin(1), periods=months, freq="MS"); future = pd.DataFrame({"month": future_dates}); future["index"] = np.arange(len(prepared), len(prepared) + months); future["month_number"] = future["month"].dt.month; future["quarter"] = future["month"].dt.quarter
    model_forecasts = {
        name: [{"month": date.strftime("%b %Y"), "sales": round(float(value), 2)} for date, value in zip(future_dates, np.maximum(0, model.predict(future[cols])))]
        for name, model in trained.items()
    }
    return {"best_model": best, "metrics": results, "history": [{"month": row.month.strftime("%b %Y"), "sales": round(float(row.sales), 2)} for row in monthly.tail(18).itertuples()], "forecast": model_forecasts[best], "model_forecasts": model_forecasts}


app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
