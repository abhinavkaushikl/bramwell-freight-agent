# How to run

The booking agent and dispatcher screen live in [`bram_frieght_agent/`](bram_frieght_agent/README.md).

```bash
cd bram_frieght_agent
npm install
npm test          # all tests, offline (recorded Shipment Reader output + fake RouteGrid)
npm run dev       # API :3001 + dispatcher screen http://localhost:5173 → "Run morning batch"
```

Optional: put `ANTHROPIC_API_KEY` in `.env` (git-ignored, see `bram_frieght_agent/.env.example`) for live Claude extraction.
Design documents: `Agent_architecture.md`, `bramwell-product-requirements.md`, `bramwell-success-metrics.md`.
