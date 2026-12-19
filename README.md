# Thailand Economy & Industry Business Prospects Dashboard

An interactive, responsive (Mobile, iPad, and Notebook) dashboard hosted on **GitHub Pages** that tracks Thailand's macroeconomic trends and corporate business prospects grouped across **7 major industries**:

1. **Macro Overview** — Real GDP (SA), Headline CPI, THB/USD, REER, SET Index, IMF WEO GDP Growth Outlook, *(optional BOT Business Sentiment Index)*
2. **Tourism & Hospitality** — International Travel Receipts, Transport Services Receipts, Tourism & Hospitality SET Corporate Index (`AOT`, `MINT`, `CENTEL`, `ERW`, `AAV`), Recreation CPI, *(optional MOTS/BOT Foreign Tourist Arrivals)*
3. **Retail & Consumption** — Private Household Consumption (Real SA), Retail & Commerce SET Index (`CPALL`, `CRC`, `CPN`, `HMPRO`, `COM7`), Household Credit, Apparel CPI, *(optional BOT PCI)*
4. **Food & Beverage** — Restaurant & Dining Chains Index (`M` MK Restaurant, `AU` After You, `ZEN`, `CENTEL`), F&B Producers Index (`CPF`, `OSP`, `CBG`, `ICHI`, `TU`), Food & Non-Alcoholic CPI, Alcoholic Beverages CPI, *(optional Local/BOT Restaurant Receipts)*
5. **Manufacturing & Exports** — Merchandise Exports, Imports, Trade Balance, Gross Fixed Capital Formation (Capex), Manufacturing & Exporters Index (`DELTA`, `SCC`, `HANA`, `KCE`, `STA`), *(optional OIE/BOT MPI)*
6. **Real Estate & Construction** — Real & Nominal Residential Property Price Indices, Housing & Utilities CPI, Property & Construction Developers Index (`LH`, `AP`, `SPALI`, `SIRI`, `CK`)
7. **Finance & Banking** — Bank of Thailand Policy Rate, Commercial Lending Rate, Credit to Non-Financial Corporations, Private Sector Debt Service Ratio (DSR), Thai Commercial Banks Index (`KBANK`, `SCB`, `BBL`, `KTB`, `TTB`)

---

## Hybrid Data Pipeline (GitHub Actions + Local MacBook ETL)

- **Zero-Key Live Cloud APIs (works out-of-the-box):** Bank for International Settlements (BIS), IMF (IFS, CPI, BOP, WEO via DBnomics), and Yahoo Finance (SET indices & Thai industry leader baskets).
- **Optional Bank of Thailand (BOT) Open API:** Register for a free API key at [portal.api.bot.or.th](https://portal.api.bot.or.th/) and add `BOT_API_KEY` to `.env` (local) or **GitHub Repository Settings → Secrets and variables → Actions** to automatically enable official BOT monthly series (BSI, Tourist Arrivals, PCI, MPI).
- **Local MacBook Fallback & Notifications:** GitHub Actions runs weekly (and on the 2nd of every month). Whenever a cloud source is bot-blocked or a monthly Thai ministry dataset (such as Restaurant Receipts or MOTS Tourist Arrivals) is due for refresh, GitHub automatically opens/updates an Issue labeled `data-refresh-needed` assigned to you (triggering your GitHub email/mobile alert).

### Running Local ETL on Your MacBook

1. *(Optional)* Drop or append `YYYY-MM,value` rows into any CSV template under `data/local_drop/` (for example, `data/local_drop/restaurant_receipts.csv`).
2. Run the one-command local ETL & push script:
   ```bash
   ./scripts/run_local_etl.sh --push
   ```
   This fetches all cloud + BOT + local data, recalculates all YoY/MoM/QoQ metrics and business prospect scores, commits `public/data/`, and pushes to GitHub—automatically rebuilding your live GitHub Pages site.

---

## Publishing to Your GitHub Account

1. Create a new **Public** repository on GitHub (e.g., `thailand-economy-dashboard`).
2. Push this local folder to GitHub:
   ```bash
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/<YOUR_REPO_NAME>.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings → Pages**:
   - Under **Build and deployment → Source**, choose **GitHub Actions**.
4. In **Settings → Actions → General → Workflow permissions**, verify **Read and write permissions** is enabled (so the weekly refresh workflow can commit updated data and open refresh-alert Issues).
5. *(Optional)* Add `BOT_API_KEY` under **Settings → Secrets and variables → Actions → New repository secret**.

Your live dashboard will be available at:
`https://<YOUR_GITHUB_USERNAME>.github.io/<YOUR_REPO_NAME>/`

---

## Local Development

```bash
# 1. Refresh live data locally
./scripts/run_local_etl.sh

# 2. Install frontend dependencies & start dev server
npm install
npm run dev
```
