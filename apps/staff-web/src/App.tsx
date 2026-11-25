import { useEffect, useState } from 'react';
import './index.css';

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(/\/+$/, '');

const roles = [
  {
    glyph: '壹 · QUẦY ĐÓN',
    name: 'Reception',
    note: 'Tiếp đón thực khách, đối chiếu mã đặt bàn, mở phiên dùng bữa tại bàn.',
  },
  {
    glyph: '貳 · GIAN BẾP',
    name: 'Kitchen Display (KDS)',
    note: 'Nhận từng lượt gọi món từ bồi bàn và cập nhật tiến độ chế biến.',
  },
  {
    glyph: '參 · THU NGÂN',
    name: 'Cashier POS',
    note: 'Tổng hợp một hóa đơn duy nhất cho mỗi phiên bàn và tất toán.',
  },
  {
    glyph: '肆 · QUẢN LÝ',
    name: 'Restaurant Management',
    note: 'Quản lý sơ đồ bàn, thực đơn ba nền bếp và tình trạng phục vụ.',
  },
  {
    glyph: '伍 · HỆ THỐNG',
    name: 'System Administration',
    note: 'Phân quyền một vai trò nghiệp vụ cho từng nhân sự và cấu hình vận hành.',
  },
];

export default function App() {
  const [api, setApi] = useState('Checking...');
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
    <div className="console-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <img src="/assets/sanmi-mark.png" width="38" height="38" alt="" />
            <span>SANMI</span>
            <span className="seal" aria-hidden="true">内務</span>
          </span>
          <span className="status-pill" role="status">
            <span className="status-dot" data-online={online === null ? undefined : String(online)} />
            <span>API connection: {api}</span>
          </span>
        </div>
      </header>

      <main className="layout">
        <header className="masthead">
          <span className="eyebrow">DINEFLOW · BÀN ĐIỀU HÀNH NỘI BỘ</span>
          <h1>Operations Console</h1>
          <p className="lead">
             Tông nền trầm chống chói dành cho quầy lễ tân, thu ngân và khu bếp trong không gian đèn ấm của nhà hàng SANMI.
          </p>
        </header>

        <section className="panel">
          <h2>Khung khởi tạo tuần 1 (Placeholder)</h2>
          <p>
            Các phân khu dưới đây mới là thẻ định danh vai trò P0. Chưa kích hoạt đăng nhập nhân viên, phân quyền, xử lý bếp KDS hay thanh toán trên màn hình này.
          </p>
        </section>

        <section className="cards" aria-label="Các phân khu vai trò P0">
          {roles.map(role => (
            <article className="role-plaque" key={role.name}>
              <div className="role-head">
                <span className="role-glyph" aria-hidden="true">{role.glyph}</span>
                <span className="role-tag">Planned P0</span>
              </div>
              <h3>{role.name}</h3>
              <p>{role.note}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="footbar">
        <div className="footbar-inner">
          <span>SANMI · Một nhân sự — một vai trò nghiệp vụ</span>
          <span>DineFlow Staff Operations Web</span>
        </div>
      </footer>
    </div>
  );
}
