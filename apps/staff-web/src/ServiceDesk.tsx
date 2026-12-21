import type { ReactNode } from 'react';
import type { Item } from './operations';
import { itemLabel } from './desk';
import type { Desk } from './desk';

export function DeskHeader({ desk, title, children }: { desk: Desk; title: string; children: ReactNode }) {
  return <>
    <div className="page-heading">
      <div><h1>{title}</h1><p>{children}</p></div>
      <button className="button secondary" onClick={() => desk.refresh()} disabled={desk.saving || desk.refreshing}>
        {desk.refreshing ? 'Đang cập nhật…' : desk.loadError ? 'Thử lại' : 'Làm mới'}
      </button>
    </div>
    {(desk.loadError || desk.notice) && <div className="notices">
      {desk.loadError && <p role="alert" className="feedback error">{desk.loadError} {desk.data ? 'Dữ liệu hiển thị có thể đã cũ.' : ''}</p>}
      {desk.notice && <div className={'feedback ' + (desk.notice.error ? 'error' : 'success')}>
        <span role={desk.notice.error ? 'alert' : 'status'}>{desk.notice.text}</span>
        <button type="button" onClick={desk.clearNotice} aria-label="Đóng thông báo">×</button>
      </div>}
    </div>}
  </>;
}

export function ItemState({ item }: { item: Item }) {
  return <span className="state-badge" data-state={item.cancellation ? 'approval' : item.state}>
    {item.cancellation ? 'Chờ duyệt hủy' : itemLabel[item.state]}
  </span>;
}

export function Reason({ label = 'Lý do' }: { label?: string }) {
  return <label>{label}
    <input type="text" name="reason" required maxLength={240} pattern=".*\S.*" />
  </label>;
}

export function ReasonAction({ title, busy, submit, children, danger = false }: {
  title: string; busy: boolean; submit: (form: FormData) => Promise<boolean>; children?: ReactNode; danger?: boolean;
}) {
  return <details className="reason">
    <summary>{title}</summary>
    <form className="form-stack" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      if (await submit(new FormData(form))) {
        form.reset();
        form.closest('details')?.removeAttribute('open');
      }
    }}>
      {children}
      <Reason />
      <button className={'button ' + (danger ? 'danger' : 'primary')} disabled={busy}>Xác nhận</button>
    </form>
  </details>;
}
