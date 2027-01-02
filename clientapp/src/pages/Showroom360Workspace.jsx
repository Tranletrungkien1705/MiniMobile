import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { galleryPlan, MAX_SEQUENCE_BYTES, readRaster, retireObjectUrl, swipeStep, wrapFrame } from './showroom360Model.mjs';
import './showroom-360-workspace.css';

const initialPreview = { owner: '', status: 'loading', frames: [], staticImage: null, staticKind: null, checked: 0 };
const motionQuery = '(prefers-reduced-motion: reduce)';
const motionPermitted = () => {
  if (typeof window === 'undefined' || document.hidden || window.matchMedia(motionQuery).matches) return false;
  const root = document.documentElement;
  return root.getAttribute('data-vc-micro') !== 'off' && !['off', 'lite'].includes(root.getAttribute('data-vm'));
};

function GalleryPlaceholder({ pending }) {
  return (
    <div className="mm360-placeholder">
      <svg viewBox="0 0 180 72" aria-hidden="true" focusable="false">
        <path d="M15 48h10l8-14 32-7 17-12h35l25 19 14 3 8 11h-8m-111 0h95M50 48a11 11 0 1 1-22 0 11 11 0 0 1 22 0Zm106 0a11 11 0 1 1-22 0 11 11 0 0 1 22 0ZM66 28l52 1" />
      </svg>
      <p>{pending ? 'Đang kiểm tra ảnh…' : 'Chưa mở được ảnh xe'}</p>
      <small>{pending ? 'Vị trí ảnh được giữ ổn định trong lúc tải.' : 'Đây là minh họa, không phải ảnh hay mẫu xe đã xác minh.'}</small>
    </div>
  );
}

export default function Showroom360Workspace({ items, status, onRetry, mediaAssets, uploadingMedia, onUpload }) {
  const [selected, setSelected] = useState(0);
  const [retry, setRetry] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [motionAllowed, setMotionAllowed] = useState(motionPermitted);
  const [preview, setPreview] = useState(initialPreview);
  const pointerStart = useRef(null);
  const liveOwner = useRef('');
  const photoRef = useRef(null);
  const ownedUrls = useRef(new Map());

  const selectedIndex = Math.min(selected, Math.max(0, items.length - 1));
  const active = status === 'ready' ? items[selectedIndex] : null;
  const plan = useMemo(() => galleryPlan(active, mediaAssets), [active, mediaAssets]);
  const planKey = active ? JSON.stringify([selectedIndex, active.CarId, active.Color, active.ColorName, plan.frames, plan.staticPaths, retry]) : '';
  // The owner key prevents a stale image from appearing on selection or retry before the effect runs.
  liveOwner.current = planKey;
  const current = preview.owner === planKey && planKey ? preview : initialPreview;
  const isPending = Boolean(active) && current.status !== 'done';
  const frames = current.frames;
  const frameIndex = wrapFrame(index, frames.length);
  const availableImage = frames[frameIndex] || current.staticImage;
  const canStep = current.status === 'done' && frames.length > 1;

  const releaseUrl = url => {
    const lease = ownedUrls.current.get(url);
    if (!lease) return;
    ownedUrls.current.delete(url);
    void retireObjectUrl(url, lease.wasDisplayed);
  };

  // React has committed this exact owner, so the browser gets the src only now.
  // Layout cleanup detaches the exact old element before passive owner retirement.
  useLayoutEffect(() => {
    const image = photoRef.current;
    const lease = ownedUrls.current.get(availableImage);
    if (!availableImage || !image || !lease) return undefined;
    lease.wasDisplayed = true;
    image.setAttribute('src', availableImage);
    return () => { if (image.getAttribute('src') === availableImage) image.removeAttribute('src'); };
  }, [availableImage]);

  useEffect(() => {
    const media = window.matchMedia(motionQuery);
    const sync = () => {
      const next = motionPermitted();
      setMotionAllowed(next);
      if (!next) setPlaying(false);
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vm', 'data-vc-micro'] });
    document.addEventListener('visibilitychange', sync);
    if (media.addEventListener) media.addEventListener('change', sync);
    else media.addListener(sync);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      if (media.removeEventListener) media.removeEventListener('change', sync);
      else media.removeListener(sync);
    };
  }, []);

  useEffect(() => {
    if (!planKey) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const urls = new Set();
    const budget = { remaining: MAX_SEQUENCE_BYTES };
    const acquire = async path => {
      const image = await readRaster(path, signal, budget);
      if (!image) return null;
      if (signal.aborted) { await retireObjectUrl(image.url); return null; }
      urls.add(image.url);
      ownedUrls.current.set(image.url, { wasDisplayed: false });
      return image.url;
    };
    pointerStart.current = null;
    setPreview({ ...initialPreview, owner: planKey });
    setIndex(0);
    setPlaying(false);
    (async () => {
      const verified = [];
      let checked = 0;
      for (const path of plan.frames) {
        if (signal.aborted || budget.remaining <= 0) break;
        const result = await acquire(path);
        if (signal.aborted) return;
        checked += 1;
        if (result) verified.push(result);
      }
      let staticImage = null;
      let staticKind = null;
      if (!verified.length) {
        for (const path of plan.staticPaths) {
          if (signal.aborted || budget.remaining <= 0) break;
          staticImage = await acquire(path);
          if (staticImage) { staticKind = path.startsWith('/api/v1/media/') ? 'uploaded-car' : 'catalog-main'; break; }
        }
      }
      if (!signal.aborted) setPreview({ owner: planKey, status: 'done', frames: verified, staticImage, staticKind, checked });
    })();
    return () => {
      controller.abort();
      urls.forEach(releaseUrl);
    };
    // The complete path plan is part of the key; changes outside the selection do not reload it.
  }, [planKey]);

  useEffect(() => {
    if (!playing || !motionAllowed || !canStep) return undefined;
    const timer = window.setInterval(() => {
      if (liveOwner.current !== planKey) return;
      if (!motionPermitted()) { setPlaying(false); return; }
      setIndex(i => wrapFrame(i + 1, frames.length));
    }, 950);
    return () => window.clearInterval(timer);
  }, [playing, motionAllowed, canStep, frames.length, planKey]);

  const step = direction => {
    setPlaying(false);
    setIndex(i => wrapFrame(i + direction, frames.length));
  };
  const selectFrame = next => { setPlaying(false); setIndex(next); };
  const selectColor = next => { setPlaying(false); setIndex(0); setSelected(next); pointerStart.current = null; };
  const retrySelected = () => { setPlaying(false); setIndex(0); setRetry(n => n + 1); };
  const forgetFailedDisplay = event => {
    if (!availableImage || liveOwner.current !== planKey || event.currentTarget !== photoRef.current ||
      event.currentTarget.getAttribute('src') !== availableImage) return;
    event.currentTarget.removeAttribute('src');
    releaseUrl(availableImage);
    setPlaying(false);
    setPreview(previous => previous.owner === planKey ? {
      ...previous,
      frames: previous.frames.filter(url => url !== availableImage),
      staticImage: previous.staticImage === availableImage ? null : previous.staticImage,
      staticKind: previous.staticImage === availableImage ? null : previous.staticKind,
    } : previous);
  };
  const onStageKey = event => {
    if (!canStep) return;
    if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'Home') selectFrame(0);
    else if (event.key === 'End') selectFrame(frames.length - 1);
    else return;
    event.preventDefault();
  };

  const catalogPending = status === 'idle' || status === 'loading';
  const statusText = isPending ? 'Đang xác minh đường dẫn ảnh'
    : canStep ? 'Chuỗi ảnh mở được'
    : frames.length === 1 ? 'Chỉ có một ảnh mở được'
    : current.staticKind === 'uploaded-car' ? 'Ảnh tải lên theo mã xe · Chưa xác minh màu'
    : current.staticImage ? 'Ảnh tĩnh từ đường dẫn khai báo'
    : 'Không có ảnh mở được';
  const loadedLabel = isPending ? 'Đang kiểm tra' : String(frames.length);
  const photoAlt = frames.length ? `${active?.ColorName || 'Màu xe'} — ảnh ${frameIndex + 1} theo danh mục`
    : current.staticKind === 'uploaded-car' ? 'Ảnh tham khảo theo mã xe; chưa xác minh màu xe'
    : 'Ảnh tĩnh từ đường dẫn khai báo; chưa xác minh góc';

  return (
    <section className="mm360-workspace" aria-labelledby="mm360-title" aria-busy={catalogPending || isPending} data-motion={motionAllowed ? 'on' : 'off'}>
      <header className="mm360-heading">
        <div>
          <h2 id="mm360-title">Thư viện ảnh xe</h2>
          <p>Xem theo màu xe và từng ảnh có thể mở. Chưa xác minh góc hoặc một vòng 360° hoàn chỉnh.</p>
        </div>
        <button type="button" className="mm360-button mm360-secondary" disabled={catalogPending} onClick={onRetry}>Làm mới thư viện</button>
      </header>

      {catalogPending ? (
        <div className="mm360-state" role="status"><span className="mm360-loader" aria-hidden="true" />Đang tải thư viện ảnh xe…</div>
      ) : status === 'error' ? (
        <div className="mm360-state mm360-error" role="alert">Không tải được thư viện ảnh. Hãy thử lại.</div>
      ) : !active ? (
        <div className="mm360-state" role="status">Thư viện chưa có cấu hình màu xe.</div>
      ) : (
        <>
          <div className="mm360-layout">
            <div className="mm360-stage" data-ready={canStep ? 'true' : 'false'} tabIndex={canStep ? 0 : undefined}
              role="group" aria-label="Khung ảnh xe" onKeyDown={onStageKey}
              onPointerDown={e => { if (canStep && e.isPrimary && e.button === 0) pointerStart.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; }}
              onPointerUp={e => {
                const start = pointerStart.current;
                pointerStart.current = null;
                if (!canStep || !start || start.id !== e.pointerId) return;
                const direction = swipeStep(e.clientX - start.x, e.clientY - start.y);
                if (direction) step(direction);
              }}
              onPointerCancel={() => { pointerStart.current = null; }}>
              {availableImage ? <img key={availableImage} ref={photoRef} className="mm360-photo"
                alt={photoAlt} draggable={false} onError={forgetFailedDisplay} />
                : <GalleryPlaceholder pending={isPending} />}
              <div className="mm360-stage-caption">{statusText}</div>
            </div>
            <div className="mm360-inspector">
              <label className="mm360-label" htmlFor="mm360-color">Chọn cấu hình màu</label>
              <select id="mm360-color" value={selectedIndex} onChange={e => selectColor(Number(e.target.value))}>
                {items.map((item, i) => <option key={`${item.CarId}-${item.Color}-${i}`} value={i}>Xe #{item.CarId} · {item.ColorName || 'Chưa có tên màu'}</option>)}
              </select>
              <dl className="mm360-facts">
                <div><dt>Màu xe</dt><dd>{active.ColorName || 'Chưa có tên'}</dd></div>
                <div><dt>Đường dẫn khai báo</dt><dd>{plan.declared}</dd></div>
                <div><dt>Ảnh chuỗi mở được</dt><dd>{loadedLabel}</dd></div>
              </dl>
              {!isPending && (plan.frames.length !== plan.declared || current.checked < plan.frames.length || frames.length < plan.declared) && (
                <p className="mm360-note">Một số đường dẫn không mở được, không hợp lệ, trùng hoặc nằm ngoài giới hạn tải. Không dùng ảnh tĩnh để giả lập ảnh xoay.</p>
              )}
              {isPending ? <p className="mm360-note" role="status"><span className="mm360-loader" aria-hidden="true" /> Đang đọc ảnh của màu đã chọn…</p>
                : <button type="button" className="mm360-button mm360-secondary" onClick={retrySelected}>Kiểm tra lại ảnh</button>}
              <label className="mm360-upload">
                <span>{uploadingMedia ? 'Đang tải lên…' : '+ Tải ảnh thật cho xe này'}</span>
                <input type="file" accept="image/*" disabled={uploadingMedia} onChange={e => onUpload(e, `CAR-${active.CarId}`)} />
              </label>
            </div>
          </div>

          <div className="mm360-controls">
            <div className="mm360-control-caption">
              <strong aria-live={playing ? 'off' : 'polite'}>{canStep ? `Ảnh ${frameIndex + 1} / ${frames.length}` : statusText}</strong>
              <span>{canStep ? 'Vuốt ngang hoặc dùng phím mũi tên' : 'Chỉ xem tĩnh khi chưa có chuỗi ảnh mở được.'}</span>
            </div>
            <div className="mm360-control-row">
              <button type="button" className="mm360-button" disabled={!canStep} onClick={() => step(-1)} aria-label="Ảnh trước">← Trước</button>
              <input type="range" min="0" max={Math.max(1, frames.length - 1)} step="1" value={frameIndex}
                disabled={!canStep} onChange={e => selectFrame(Number(e.target.value))} aria-label="Vị trí trong chuỗi ảnh"
                aria-valuetext={canStep ? `Ảnh ${frameIndex + 1} trên ${frames.length}` : 'Chưa có chuỗi ảnh'} />
              <button type="button" className="mm360-button" disabled={!canStep} onClick={() => step(1)} aria-label="Ảnh sau">Sau →</button>
              <button type="button" className="mm360-button mm360-play" disabled={!canStep || !motionAllowed}
                aria-pressed={playing && canStep && motionAllowed} onClick={() => { if (motionPermitted() && canStep) setPlaying(v => !v); else setPlaying(false); }}>
                {playing && canStep && motionAllowed ? 'Tạm dừng' : 'Tự chuyển ảnh'}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
