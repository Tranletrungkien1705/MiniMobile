import React, { useEffect, useMemo, useState } from 'react';

export default function DataTable({
  rows = [],
  columns = [],
  pageSize = 8,
  emptyText = 'Không có dữ liệu phù hợp.',
  renderActions = null
}) {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [rows.length, totalPages, page]);

  const sliced = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, page, pageSize]);

  if (!rows.length) {
    return <div style={{ padding: 16, color: 'var(--muted)', textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 8 }}>{emptyText}</div>;
  }

  return (
    <div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {renderActions && <th>Thao tác</th>}
              {columns.map(c => <th key={c.key}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {sliced.map((row, i) => (
              <tr key={row.Id || row.AppNo || row.ReqMemberRegisterCodeSys || row.ROID || row.CardNo || row.ProgramCode || i}>
                {renderActions && <td>{renderActions(row)}</td>}
                {columns.map(c => (
                  <td key={c.key}>
                    {c.render ? c.render(row) : (row[c.key] !== null && row[c.key] !== undefined && row[c.key] !== '' ? String(row[c.key]) : '—')}
                  </td>
                ))}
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
            <span>Trang {page}/{totalPages}</span>
            <button type="button" className="ghost sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Sau →</button>
          </div>
        </div>
      )}
    </div>
  );
}
