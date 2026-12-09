import React, { useMemo, useState } from 'react';
import { ModalBackdrop } from './BackdropOverlay';

/**
 * Popup Picker Modal dùng chung cho chọn mã khóa ngoại (Đại lý, Model, Khách hàng/Xe, CVDV, Hạng thẻ, Hội viên giới thiệu).
 */
export default function PickerModal({ open, title, rows = [], columns = [], onPick, onClose, loading = false }) {
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(r =>
      columns.some(c => String(r[c.key] ?? '').toLowerCase().includes(q))
    );
  }, [rows, columns, filter]);

  if (!open) return null;

  return (
    <ModalBackdrop className="modal-bg top" onClose={onClose} ariaLabel={title}>
      <div className="modal">
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="ghost sm" onClick={onClose}>Đóng</button>
        </div>
        <div className="modal-body">
          <div className="toolbar">
            <div className="toolbar-group" style={{ flex: 1 }}>
              <input
                placeholder="Tìm theo mã, tên, SĐT, biển số..."
                value={filter}
                onChange={e => setFilter(e.target.value)}
                style={{ minWidth: 260, flex: 1 }}
                autoFocus
              />
            </div>
            <span className="badge info">{filtered.length} mục</span>
          </div>

          {loading ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>Đang tải dữ liệu...</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>Không có dữ liệu phù hợp.</div>
          ) : (
            <div className="table-wrap" style={{ maxHeight: '58vh' }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 84 }}>Chọn</th>
                    {columns.map(c => <th key={c.key}>{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row, idx) => (
                    <tr
                      key={idx}
                      className="clickable-row"
                      onClick={() => { onPick(row); setFilter(''); onClose(); }}
                    >
                      <td onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          className="secondary sm"
                          onClick={() => { onPick(row); setFilter(''); onClose(); }}
                        >
                          Chọn
                        </button>
                      </td>
                      {columns.map(c => (
                        <td key={c.key}>{c.render ? c.render(row) : (row[c.key] ?? '—')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
