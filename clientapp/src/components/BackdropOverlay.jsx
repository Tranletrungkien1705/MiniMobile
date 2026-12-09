import React, { useEffect, useRef } from 'react';

export function ModalBackdrop({
  onClose,
  children,
  className = 'modal-bg',
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy
}) {
  const backdropMouseDown = useRef(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className={className}
      role={role}
      aria-modal={role === 'dialog' ? 'true' : undefined}
      aria-label={ariaLabel || undefined}
      aria-labelledby={ariaLabelledBy || undefined}
      onMouseDown={(e) => {
        backdropMouseDown.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDown.current && e.target === e.currentTarget) {
          onClose?.();
        }
        backdropMouseDown.current = false;
      }}
    >
      {children}
    </div>
  );
}
