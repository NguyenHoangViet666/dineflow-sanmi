import { useEffect, useState } from 'react';
import './index.css';
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';
const roles = ['Reception', 'Kitchen Display (KDS)', 'Cashier POS', 'Restaurant Management', 'System Administration'];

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
      <header><span className="eyebrow">DINEFLOW / STAFF WEB</span><h1>Operations Console</h1></header>
      <section className="panel"><h2>Week-1 skeleton</h2><p>These are role placeholders only. No authentication, authorization, reservations or payments are active.</p><p className="muted" role="status">API connection: {api}</p></section>
      <section className="cards">{roles.map(role => <article className="panel" key={role}><h3>{role}</h3><p>Planned P0 workspace</p></article>)}</section>
    </main>
  );
}
