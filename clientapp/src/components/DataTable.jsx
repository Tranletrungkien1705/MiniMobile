/**
 * @fileoverview Bảng dữ liệu phân trang dùng chung với hỗ trợ click-to-detail và bàn phím.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { exportTable } from '../api';

/**
 * Bảng dữ liệu có phân trang, hỗ trợ nhấp dòng mở ngăn kéo chi tiết, phím Enter/Space và cột thao tác tách biệt.
 * @param {object} props
 * @param {Array<object>} [props.rows=[]] Dữ liệu hàng
 * @param {Array<{key: string, label: string, render?: (row: object) => React.ReactNode}>} [props.columns=[]] Cấu hình cột
 * @param {number} [props.pageSize=8] Số dòng mỗi trang
 * @param {string} [props.emptyText='Không có dữ liệu phù hợp.'] Thông báo khi rỗng
 * @param {((row: object) => React.ReactNode)|null} [props.renderActions=null] Hàm render nút thao tác
 * @param {((row: object) => void)|null} [props.onRowClick=null] Callback khi nhấp hoặc nhấn Enter/Space vào dòng
 * @param {string} [props.rowCue='Chi tiết →'] Nhãn gợi ý ở cạnh phải mỗi dòng có thể nhấp
 * @returns {JSX.Element}
 */
export default function DataTable({
  rows = [],
  columns = [],
  pageSize = 8,
  emptyText = 'Không có dữ liệu phù hợp.',
  renderActions = null,
  onRowClick = null,
  rowCue = 'Chi tiết →',
  exportTitle = '',
  exportable = true
}) {
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [rows.length, totalPages, page]);

  const sliced = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, page, pageSize]);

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
                key={row.Id || row.AppNo || row.ReqMemberRegisterCodeSys || row.ROID || row.CardNo || row.ProgramCode || row.AutoId || i}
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
      {rows.length > pageSize && (
        <div className="pagination">
          <span>Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, rows.length)} / {rows.length} bản ghi</span>
          <div className="toolbar-group">
            <button type="button" className="ghost sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Trước</button>
            <span className="tnum">Trang {page}/{totalPages}</span>
            <button type="button" className="ghost sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Sau →</button>
          </div>
        </div>
      )}
    </div>
  );
}
