import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  accent?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  position: { x: number; y: number } | null;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ position, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!position) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [position, onClose]);

  if (!position) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const left = Math.min(position.x, vw - 250);
  const top = Math.min(position.y, vh - items.length * 38 - 24);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: Math.max(8, left), top: Math.max(8, top) }}
      role="menu"
    >
      {items.map((item) => (
        <div key={item.id}>
          {item.dividerBefore && <div className="context-divider" />}
          <button
            type="button"
            role="menuitem"
            className={`context-item ${item.accent ? 'accent' : ''}`}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.icon && <span className="context-ico">{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
