import { useEffect, useState } from 'react';
import './index.css';

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';

export default function App() {
  const [api, setApi] = useState('Checking...');
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    async function checkApi() {
      try {
        const [healthResponse, infoResponse] = await Promise.all([
          fetch(`${baseUrl}/healthz`, options),
          fetch(`${baseUrl}/api/v1/info`, options),
        ]);
        if (!healthResponse.ok || !infoResponse.ok) {
          throw new Error('DineFlow API check failed');
        }

        const [health, info] = await Promise.all([
          healthResponse.json(),
          infoResponse.json(),
        ]);
        setApi(`${info.restaurant}: ${info.implementation} · health: ${health.status}`);
      } catch {
        if (!controller.signal.aborted) setApi('API unavailable');
      }
    }

    void checkApi();
    return () => controller.abort();
  }, []);
  return (
    <main className="layout">
      <header><span className="eyebrow">SANMI / EAST ASIAN KITCHEN</span><h1>Customer Portal</h1></header>
      <section className="panel"><h2>Week-1 skeleton</h2><p>Restaurant menu and table reservations are part of P0, but are not implemented in this scaffold.</p><p className="muted" role="status">API connection: {api}</p></section>
      <section className="panel"><h2>Next deliverables</h2><p>Menu browsing / Table reservation / Reservation lookup and cancellation</p></section>
    </main>
  );
}
