import { useEffect, useState } from 'react';
import './index.css';

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(/\/+$/, '');

const modules = [
  {
    glyph: '壹 · 01',
    title: 'Thực đơn Đông Á',
    detail: 'Duyệt 44 món Hàn Quốc, Trung Quốc, Nhật Bản và bàn trà trước khi ghé quán.',
  },
  {
    glyph: '貳 · 02',
    title: 'Giữ bàn trực tuyến',
    detail: 'Chọn ngày, khung giờ phục vụ và quy mô nhóm khách theo cấu hình DineFlow.',
  },
  {
    glyph: '參 · 03',
    title: 'Tra cứu & hủy hẹn',
    detail: 'Đối chiếu trạng thái phiếu hẹn hoặc hủy giữ chỗ bằng mã đặt bàn và số điện thoại.',
  },
];

export default function App() {
  const [api, setApi] = useState('Đang kiểm tra…');
  const [online, setOnline] = useState<boolean | null>(null);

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
        setOnline(true);
      } catch {
        if (!controller.signal.aborted) {
          setApi('API unavailable');
          setOnline(false);
        }
      }
    }

    void checkApi();
    return () => controller.abort();
  }, []);

  return (
    <div className="portal-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <img src="/home/assets/sanmi-mark.png" width="38" height="38" alt="" />
            <span>SANMI</span>
            <span className="seal" aria-hidden="true">三味</span>
          </span>
          <span className="status-pill" role="status">
            <span className="status-dot" data-online={online === null ? undefined : String(online)} />
            <span>API connection: {api}</span>
          </span>
        </div>
      </header>

      <main className="layout">
        <header className="masthead">
          <span className="eyebrow">SANMI · Cổng khách hàng Vite</span>
          <h1>Customer Portal</h1>
          <p className="lead">
            Khung khởi tạo React/Vite của phân hệ khách hàng. Giao diện trải nghiệm đầy đủ của thực khách và luồng đặt bàn SQLite hiện được phục vụ trực tiếp tại đường dẫn <code>/home/</code>.
          </p>
        </header>

        <section className="panel">
          <h2>Trạng thái khung ứng dụng</h2>
          <p>
            Trang gốc Vite này dùng để kiểm tra kết nối môi trường tuần đầu. Hãy mở giao diện Web khách hàng để xem sổ thực đơn 44 món, đặt bàn và tra cứu mã hẹn.
          </p>
          <div className="action-row">
            <a className="btn btn-primary" href={`${baseUrl}/home/`}>
              Mở Web khách hàng có API ({baseUrl}/home/)
            </a>
            <a className="btn" href="/home/index.html">
              Xem bản mô phỏng tĩnh (/home/)
            </a>
          </div>
        </section>

        <section className="cards" aria-label="Phân hệ P0 cho khách hàng">
          {modules.map(item => (
            <article className="station-card" key={item.title}>
              <span className="station-index" aria-hidden="true">{item.glyph}</span>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="footbar">
        <div className="footbar-inner">
          <span>SANMI · Hàn Quốc · Trung Quốc · Nhật Bản</span>
          <span>DineFlow Customer Web Scaffold</span>
        </div>
      </footer>
    </div>
  );
}
