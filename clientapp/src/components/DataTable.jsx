/**
 * @fileoverview Bảng dữ liệu phân trang chuẩn 15/25/50 dùng chung với hỗ trợ click-to-detail, Export Excel/PDF và bàn phím.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { exportTable } from '../api';

export default function DataTable({
  rows = [],
  columns = [],
  pageSize: initialPageSize = 15,
  emptyText = 'Không có dữ liệu phù hợp.',
  renderActions = null,
  onRowClick = null,
  rowCue = 'Chi tiết →',
  exportTitle = '',
  exportable = true
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState([15, 25, 50].includes(initialPageSize) ? initialPageSize : 15);
  const [exporting, setExporting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(rows.length / size));

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [rows.length, totalPages, page]);

  const sliced = useMemo(() => {
    const start = (page - 1) * size;
    return rows.slice(start, start + size);
  }, [rows, page, size]);

  if (!rows.length) {
    return (
      <div style={{ padding: 18, color: 'var(--muted)', textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 10 }}>
        {emptyText}
      </div>
    );
  }

  const clickable = typeof onRowClick === 'function';

  const handleRowKeyDown = (e, row) => {
    if (!clickable) return;
    if (e.target !== e.currentTarget && e.target.closest('button, a, input, select, textarea')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onRowClick(row);
    }
  };

  const handleExport = async (fmt) => {
    if (exporting || !rows.length) return;
    setExporting(true);
    try {
      await exportTable(fmt, {
        title: exportTitle || 'Dữ liệu Bảng MiniMobile',
        subtitle: `Tổng số ${rows.length} bản ghi`,
        fileName: 'MiniMobile-BangDuLieu',
        columns,
        rows
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      {exportable && columns.length > 0 && (
        <div className="toolbar" style={{ marginBottom: 8, justifyContent: 'flex-end', gap: 6 }}>
          <button type="button" className="ghost xs" disabled={exporting} onClick={() => handleExport('xlsx')}>
            Xuất Excel (.xlsx)
          </button>
          <button type="button" className="ghost xs" disabled={exporting} onClick={() => handleExport('pdf')}>
            In / Tải PDF
          </button>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {renderActions && <th>Thao tác</th>}
              {columns.map(c => <th key={c.key}>{c.label}</th>)}
              {clickable && <th className="row-cue-th" aria-label="Xem chi tiết" />}
            </tr>
          </thead>
          <tbody>
            {sliced.map((row, i) => (
              <tr
                key={row.Id || row.AppNo || row.ReqMemberRegisterCodeSys || row.ROID || row.CardNo || row.ProgramCode || row.AutoId || row.VIN || row.CampaignCode || row.DealerCode || row.AdvisorCode || i}
                className={clickable ? 'clickable-row' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onClick={clickable ? () => onRowClick(row) : undefined}
                onKeyDown={clickable ? (e) => handleRowKeyDown(e, row) : undefined}
              >
                {renderActions && (
                  <td onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    {renderActions(row)}
                  </td>
                )}
                {columns.map(c => (
                  <td key={c.key} className={c.align === 'right' ? 'right tnum' : undefined}>
                    {c.render ? c.render(row) : (row[c.key] !== null && row[c.key] !== undefined && row[c.key] !== '' ? String(row[c.key]) : '—')}
                  </td>
                ))}
                {clickable && (
                  <td className="row-cue-cell">
                    <span className="row-cue-pill">{rowCue}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pagination" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="toolbar-group" style={{ gap: 8 }}>
          <span className="tnum">Trang <b>{page}</b> / {totalPages} · Tổng <b>{rows.length}</b> bản ghi</span>
          <select
            value={size}
            onChange={e => { setSize(Number(e.target.value)); setPage(1); }}
            style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
            aria-label="Số dòng mỗi trang"
          >
            <option value={15}>15 dòng/trang</option>
            <option value={25}>25 dòng/trang</option>
            <option value={50}>50 dòng/trang</option>
          </select>
        </div>
        <div className="toolbar-group">
          <button type="button" className="ghost sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Trước</button>
          <button type="button" className="ghost sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Sau →</button>
        </div>
      </div>
    </div>
  );
}
