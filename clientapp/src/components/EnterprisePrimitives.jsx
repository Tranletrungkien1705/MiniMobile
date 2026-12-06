/**
 * @fileoverview Bộ thành phần UI doanh nghiệp dùng chung cho hệ sản phẩm Hyundai Me · Mobile Ops.
 * Bao gồm:
 * - {@link Icon}: Biểu tượng vector nét mảnh (Lucide-style 16px)
 * - {@link EnterpriseBarChart}: Biểu đồ cột SVG tương tác cho Dashboard
 * - {@link EnterpriseDonutChart}: Biểu đồ Donut SVG phân bổ tỷ trọng
 * - {@link WorkflowStepper}: Thanh tiến trình phê duyệt nghiệp vụ nhiều bước
 * - {@link CommandPalette}: Hộp tìm nhanh toàn cục (Ctrl+K)
 * - {@link SkeletonRows}: Bảng hiệu ứng tải dữ liệu mượt (Skeleton)
 */
import React, { useEffect, useMemo, useState } from 'react';

/**
 * Biểu tượng vector nét mảnh theo chuẩn SaaS doanh nghiệp.
 * @param {object} props
 * @param {string} props.name Tên biểu tượng ('dashboard' | 'order' | 'car' | 'warehouse' | 'finance' | 'chart' | 'shield' | 'users' | 'settings' | 'search' | 'printer' | 'wrench' | 'qr' | 'layers' | 'calendar' | 'award' | 'news' | 'menu')
 * @param {number} [props.size=16] Kích thước cạnh SVG (px)
 * @returns {JSX.Element}
 */
export function Icon({ name, size = 16 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true'
  };
  switch (name) {
    case 'dashboard':
      return <svg {...props}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>;
    case 'order':
      return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M8 13h8" /><path d="M8 17h5" /></svg>;
    case 'car':
      return <svg {...props}><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></svg>;
    case 'warehouse':
      return <svg {...props}><path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z" /><path d="M6 18h12" /><path d="M6 14h12" /></svg>;
    case 'finance':
      return <svg {...props}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /><path d="M6 15h4" /></svg>;
    case 'chart':
      return <svg {...props}><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" /></svg>;
    case 'shield':
      return <svg {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>;
    case 'users':
      return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case 'settings':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
    case 'search':
      return <svg {...props}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>;
    case 'printer':
      return <svg {...props}><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></svg>;
    case 'wrench':
      return <svg {...props}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" /></svg>;
    case 'qr':
      return <svg {...props}><rect x="3" y="3" width="6" height="6" /><rect x="15" y="3" width="6" height="6" /><rect x="3" y="15" width="6" height="6" /><path d="M15 15h2v2h-2z" /><path d="M19 19h2v2h-2z" /><path d="M15 19h2v2h-2z" /><path d="M19 15h2v2h-2z" /></svg>;
    case 'layers':
      return <svg {...props}><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></svg>;
    case 'calendar':
      return <svg {...props}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></svg>;
    case 'award':
      return <svg {...props}><circle cx="12" cy="8" r="6" /><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" /></svg>;
    case 'news':
      return <svg {...props}><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" /><path d="M18 14h-8" /><path d="M15 18h-5" /><path d="M10 6h8v4h-8V6Z" /></svg>;
    case 'menu':
      return <svg {...props}><line x1="4" x2="20" y1="12" y2="12" /><line x1="4" x2="20" y1="6" y2="6" /><line x1="4" x2="20" y1="18" y2="18" /></svg>;
    case 'external':
      return <svg {...props}><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" x2="21" y1="14" y2="3" /></svg>;
    case 'chevron-left':
      return <svg {...props}><polyline points="15 18 9 12 15 6" /></svg>;
    case 'chevron-right':
      return <svg {...props}><polyline points="9 18 15 12 9 6" /></svg>;
    case 'x':
      return <svg {...props}><line x1="18" x2="6" y1="6" y2="18" /><line x1="6" x2="18" y1="6" y2="18" /></svg>;
    default:
      return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M12 8v4l2.5 2.5" /></svg>;
  }
}

/**
 * Biểu đồ cột SVG tương tác cho Dashboard doanh nghiệp.
 * @param {object} props
 * @param {Array<{label: string, value: number, color?: string}>} [props.data=[]] Danh sách cột dữ liệu
 * @param {number} [props.height=210] Chiều cao SVG
 * @param {string} [props.color='var(--brand)'] Màu mặc định của cột
 * @param {(v: number) => string} [props.valueFmt] Bộ định dạng giá trị tooltip
 * @returns {JSX.Element}
 */
export function EnterpriseBarChart({ data = [], height = 210, color = 'var(--brand)', valueFmt = v => v.toLocaleString('vi-VN') }) {
  const max = Math.max(1, ...data.map(d => Number(d.value) || 0));
  const w = 540;
  const padL = 42, padB = 30, padT = 18, padR = 12;
  const chartW = w - padL - padR;
  const chartH = height - padT - padB;
  const step = data.length ? chartW / data.length : chartW;
  const barW = Math.min(36, step * 0.56);

  return (
    <svg viewBox={`0 0 ${w} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Biểu đồ cột tổng hợp vận hành">
      {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
        const y = padT + chartH * (1 - t);
        return (
          <g key={i}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : '3 3'} />
            <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">{Math.round(max * t)}</text>
          </g>
        );
      })}
      {data.map((d, idx) => {
        const val = Number(d.value) || 0;
        const h = (val / max) * chartH;
        const x = padL + idx * step + (step - barW) / 2;
        const y = padT + chartH - h;
        return (
          <g key={idx}>
            <title>{`${d.label}: ${valueFmt(val)}`}</title>
            <rect x={x} y={y} width={barW} height={Math.max(2, h)} rx="5" fill={d.color || color} opacity="0.92" />
            <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#1e293b">{val > 0 ? val : ''}</text>
            <text x={x + barW / 2} y={height - 9} textAnchor="middle" fontSize="10.5" fill="#64748b">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Biểu đồ Donut SVG phân bổ tỷ trọng trạng thái / hạng thẻ.
 * @param {object} props
 * @param {Array<{label: string, value: number, color: string}>} [props.slices=[]] Các phần tử phân bổ
 * @param {number} [props.size=168] Đường kính SVG (px)
 * @param {string} [props.totalLabel='Tổng bản ghi'] Nhãn hiển thị ở tâm biểu đồ
 * @returns {JSX.Element}
 */
export function EnterpriseDonutChart({ slices = [], size = 168, totalLabel = 'Tổng bản ghi' }) {
  const sum = slices.reduce((s, x) => s + (Number(x.value) || 0), 0);
  const total = sum || 1;
  const r = 58, c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width={size} height={size} viewBox="0 0 160 160" role="img" aria-label={totalLabel}>
        <circle cx="80" cy="80" r={r} fill="none" stroke="#f1f5f9" strokeWidth="20" />
        {slices.map((s, i) => {
          const val = Number(s.value) || 0;
          const frac = val / total;
          const dash = `${frac * c} ${c}`;
          const el = (
            <circle
              key={i}
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="20"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              transform="rotate(-90 80 80)"
            >
              <title>{`${s.label}: ${val} (${Math.round(frac * 100)}%)`}</title>
            </circle>
          );
          offset += frac * c;
          return el;
        })}
        <text x="80" y="76" textAnchor="middle" fontSize="22" fontWeight="800" fill="#0f172a">{sum}</text>
        <text x="80" y="94" textAnchor="middle" fontSize="11" fill="#64748b">{totalLabel}</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: 1, minWidth: 130 }}>
        {slices.map((s, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#334155' }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: s.color }} />
              {s.label}
            </span>
            <b className="tnum">{s.value}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Thanh tiến trình phê duyệt nghiệp vụ nhiều bước (Stepper).
 * @param {object} props
 * @param {string[]} [props.steps=[]] Danh sách nhãn bước theo thứ tự
 * @param {number} [props.currentIdx=0] Chỉ số bước hiện tại (0-based; truyền >= steps.length nếu đã hoàn tất toàn bộ)
 * @returns {JSX.Element}
 */
export function WorkflowStepper({ steps = [], currentIdx = 0 }) {
  return (
    <div className="stepper" role="list" aria-label="Tiến trình xử lý">
      {steps.map((s, i) => {
        const cls = i < currentIdx ? 'done' : i === currentIdx ? 'active' : '';
        return (
          <div key={i} className={`step-node ${cls}`} role="listitem">
            <div className="step-dot">{i < currentIdx ? '✓' : i + 1}</div>
            <span className="step-label">{s}</span>
            {i < steps.length - 1 && <div className="step-line" />}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Hộp tìm nhanh toàn cục Ctrl+K (Command Palette).
 * @param {object} props
 * @param {boolean} props.open Trạng thái mở/đóng modal
 * @param {() => void} props.onClose Callback đóng modal
 * @param {Array<{label: string, path: string, group?: string}>} [props.items=[]] Danh mục điều hướng
 * @param {(path: string) => void} props.onNavigate Callback chuyển phân hệ
 * @returns {JSX.Element|null}
 */
export function CommandPalette({ open, onClose, items = [], onNavigate }) {
  const [q, setQ] = useState('');
  useEffect(() => { if (!open) setQ(''); }, [open]);

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return items.slice(0, 14);
    return items.filter(it => `${it.label} ${it.group || ''} ${it.path || ''}`.toLowerCase().includes(k)).slice(0, 18);
  }, [items, q]);

  if (!open) return null;
  return (
    <div className="modal-bg top" role="dialog" aria-modal="true" aria-label="Tìm nhanh phân hệ" onClick={onClose}>
      <div className="modal cmd-modal" onClick={e => e.stopPropagation()}>
        <input
          autoFocus
          className="cmd-input"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'Enter' && filtered.length > 0) {
              onNavigate(filtered[0].path);
              onClose();
            }
          }}
          placeholder="Tìm nhanh phân hệ, chức năng, báo cáo... (Esc để đóng)"
        />
        <div className="cmd-list">
          {filtered.length === 0 && <div className="muted center" style={{ padding: 20 }}>Không có kết quả phù hợp.</div>}
          {filtered.map((it, idx) => (
            <button
              key={idx}
              type="button"
              className="cmd-item"
              onClick={() => { onNavigate(it.path); onClose(); }}
            >
              <span><b>{it.label}</b></span>
              <span className="pill">{it.group || 'Phân hệ'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Bảng hiệu ứng tải dữ liệu mượt (Skeleton).
 * @param {object} props
 * @param {number} [props.cols=6] Số cột
 * @param {number} [props.rows=5] Số dòng giả lập
 * @returns {JSX.Element}
 */
export function SkeletonRows({ cols = 6, rows = 5 }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c}><div className="skel" style={{ width: c === 0 ? '60%' : '82%' }} /></td>
          ))}
        </tr>
      ))}
    </>
  );
}
