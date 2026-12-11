# COMPOUND — Market data provider review

**Reviewed:** 2026-12-11  
**Status:** Research only. No new provider is enabled by this document.

## Decisions

### Cryptocurrency — CoinGecko

- Keep CoinGecko as the current crypto catalogue, quote, and history adapter for personal development/testing.
- The current Demo tier is documented as 10,000 monthly call credits and 100 requests/minute. It is a test/exploration tier, not a commercial-use license.
- CoinGecko's current support guidance says public/customer-facing commercial display requires a paid plan with standard commercial rights and visible attribution; redistribution/resale requires a separate custom license.
- Before COMPOUND is distributed as a commercial/public product, obtain an appropriate paid plan, place the required attribution next to market data, keep the API key off the client bundle, and review endpoint-specific call-credit consumption.
- Do not treat the free keyless endpoint as a production reliability commitment.

Sources:
- https://www.coingecko.com/en/api/pricing
- https://support.coingecko.com/articles/1043089972-what-are-the-differences-between-commercial-and-custom-licenses
- https://www.coingecko.com/en/api_terms

### Physical gold and silver — no provider selected

Candidates reviewed:

1. **Metals-API** — documents latest and historical metal rates, time-series, bid/ask, and 60-second updates on higher tiers. Published plans currently start at $19.99/month for Copper; the Silver tier is $79.99/month and Gold tier $149.99/month. The displayed plan matrix places historical LME/LBMA endpoints at Silver tier and above. It is a global metal-price feed, not a Turkish jeweller retail buy/sell quote. Cost and local-market fit need validation before adoption.
   - https://metals-api.com/pricing
   - https://metals-api.com/documentation

2. **Mehis** — offers a free Turkish retail gold board API with visible attribution required; prices are sourced from one jeweller's live board and include Turkish retail products. Its own documentation says it does not provide silver, FX, or ounce data. Useful as a possible retail-gold reference, but not a general physical-metal source or an independent market benchmark.
   - https://mehis.com.tr/fiyat-api

3. **Shentaweb** — documents gold, silver, platinum and palladium market prices plus institution buy/sell quotes, refreshed every ten minutes. API key and commercial terms/pricing were not sufficiently established from the public documentation reviewed; do not enable until contract, data origin, redistribution rights, timestamp semantics, and uptime are confirmed.
   - https://api.shentaweb.com/dokumantasyon.php

**Decision:** retain the existing XAUS spot adapter and manual valuation fallback for now. Do not silently replace global spot with a local retail quote. Do not mark provider selection complete until an actual provider account/terms, source timestamps, bid/ask semantics, historical coverage, currency, caching rights, and operational limits are verified.

### BIST equities and investment funds

- Borsa İstanbul states that its market data is distributed through licensed data vendors, on real-time, delayed, and end-of-day bases.
- Use its official vendor directory to shortlist vendors and request API/product terms. Do not scrape broker/web pages or assume a broker's customer API grants redistribution rights to COMPOUND.
- Fund prices/NAVs require a separate check of source authority, publication timing, revisions, and permitted display/use; a BIST equity feed alone does not establish fund-data rights.

Sources:
- https://www.borsaistanbul.com/en/data/data-dissemination
- https://www.borsaistanbul.com/en/data/data-dissemination/data-vendors-directory
- https://www.borsaistanbul.com/sss/veri-dagitim-ve-endeks-lisanslama

## Implementation gate

No new market feed should be enabled until all of the following are recorded:

- Provider and upstream data origin.
- Permitted personal, public display, commercial, and redistribution uses.
- Price definition (spot, exchange close, NAV, retail buy, retail sell).
- Currency, unit, quantity conversion, and precision.
- Observation timestamp, timezone, market calendar, and stale-data behavior.
- Historical coverage and whether points are trades, fixes, or daily closes.
- Rate limits, caching rules, API-key handling, costs, and failure/backoff policy.
- Attribution placement and a test fixture for provider response changes.

This review does not change the current app adapters or claim that any new feed is live.
