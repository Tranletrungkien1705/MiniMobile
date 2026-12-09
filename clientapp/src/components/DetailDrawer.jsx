/**
 * @fileoverview Ngăn kéo chi tiết trượt ngang (Slide-Over Detail Drawer) dùng chung cho toàn hệ thống.
 */
import React, { useEffect, useRef } from 'react';
import { ModalBackdrop } from './BackdropOverlay';
import { Icon, WorkflowStepper } from './EnterprisePrimitives';

/**
 * Hiển thị chi tiết bản ghi với tiêu đề cố định, thanh tiến trình nghiệp vụ, các nhóm thông tin và thanh tác vụ dưới cùng.
 * @param {object} props
 * @param {boolean} props.open Trạng thái mở/đóng
 * @param {() => void} props.onClose Hàm đóng ngăn kéo
 * @param {string} props.title Tiêu đề chính
 * @param {string} [props.subtitle] Mô tả phụ dưới tiêu đề
 * @param {string} [props.code] Mã định danh nổi bật
 * @param {Array<{label: string, tone?: 'ok'|'warn'|'err'|'info'|'primary'|'neutral'}>} [props.badges=[]] Nhãn trạng thái
 * @param {{title?: string, steps: string[], currentIdx: number, canceled?: boolean}|null} [props.stepper=null] Tiến trình xử lý
 * @param {Array<{title: string, badge?: string, items?: Array<{label: string, value: any, mono?: boolean, full?: boolean, hideEmpty?: boolean}>, custom?: React.ReactNode}>} [props.sections=[]] Nhóm thông tin chi tiết
 * @param {React.ReactNode} [props.actions=null] Các nút thao tác nghiệp vụ ở chân ngăn kéo
 * @returns {JSX.Element|null}
 */
export default function DetailDrawer({
  open,
  onClose,
  title,
  subtitle = '',
  code = '',
  badges = [],
  stepper = null,
  sections = [],
  actions = null
}) {
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus());

    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <ModalBackdrop
      className="detail-drawer-backdrop"
      role="presentation"
      onClose={onClose}
    >
      <aside
        className="detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-drawer-title"
      >
        <header className="detail-drawer-head">
          <div className="detail-drawer-head-main">
            {(code || badges.length > 0) && (
              <div className="detail-drawer-toprow">
                {code && <span className="detail-code-pill">{code}</span>}
                {badges.filter(Boolean).map((b, idx) => (
                  <span key={idx} className={`badge ${b.tone || 'info'}`}>{b.label}</span>
                ))}
              </div>
            )}
            <h2 id="detail-drawer-title" className="detail-drawer-title">{title}</h2>
            {subtitle && <div className="detail-drawer-subtitle">{subtitle}</div>}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="detail-drawer-close"
            onClick={onClose}
            aria-label="Đóng chi tiết"
            title="Đóng (Esc)"
          >
            <Icon name="x" size={17} />
          </button>
        </header>

        <div className="detail-drawer-body">
          {stepper && Array.isArray(stepper.steps) && stepper.steps.length > 0 && (
            <div className="detail-stepper-card">
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--brand)' }}>
                {stepper.title || 'Tiến trình xử lý'}
              </div>
              <WorkflowStepper
                steps={stepper.steps}
                currentIdx={stepper.currentIdx}
                canceled={Boolean(stepper.canceled)}
              />
            </div>
          )}

          {sections.map((sec, idx) => {
            const visibleItems = (sec.items || []).filter(it => !it.hideEmpty || (it.value !== null && it.value !== undefined && it.value !== ''));
            if (!visibleItems.length && !sec.custom) return null;
            return (
              <section className="detail-section" key={idx}>
                <div className="detail-section-head">
                  <span>{sec.title}</span>
                  {sec.badge && <span className="badge secondary">{sec.badge}</span>}
                </div>
                {visibleItems.length > 0 && (
                  <div className="detail-kv-grid">
                    {visibleItems.map((it, k) => {
                      const hasVal = it.value !== null && it.value !== undefined && it.value !== '';
                      return (
                        <div key={k} className={`detail-kv ${it.full ? 'full' : ''}`}>
                          <div className="detail-kv-label">{it.label}</div>
                          <div className={`detail-kv-val ${it.mono ? 'mono' : ''}`}>
                            {hasVal ? it.value : '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {sec.custom && <div style={{ padding: '12px 14px' }}>{sec.custom}</div>}
              </section>
            );
          })}
        </div>

        <footer className="detail-drawer-foot">
          <div className="detail-drawer-actions">
            {actions}
          </div>
          <button type="button" className="btn ghost sm" onClick={onClose}>
            Đóng
          </button>
        </footer>
      </aside>
    </ModalBackdrop>
  );
}
