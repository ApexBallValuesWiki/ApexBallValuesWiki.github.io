import { useCallback, useEffect, useRef, useState } from 'react';

const KEY_PREFIX = 'apex-fab-pos-v1:';

function clampPosition(x, y, width = 120, height = 46) {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  return {
    x: Math.round(Math.min(Math.max(8, x), maxX)),
    y: Math.round(Math.min(Math.max(8, y), maxY)),
  };
}

function readSavedPos(id) {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
      return clampPosition(parsed.x, parsed.y);
    }
  } catch { /* ignore */ }
  return null;
}

export function useFloatingDrag(id) {
  const elementRef = useRef(null);
  const dragStateRef = useRef(null);
  const movedRef = useRef(false);
  const [position, setPosition] = useState(() => readSavedPos(id));
  const [dragging, setDragging] = useState(false);

  const persist = useCallback((nextPos) => {
    try {
      if (nextPos) localStorage.setItem(`${KEY_PREFIX}${id}`, JSON.stringify(nextPos));
      else localStorage.removeItem(`${KEY_PREFIX}${id}`);
    } catch { /* ignore */ }
  }, [id]);

  useEffect(() => {
    if (!position) return undefined;
    const onResize = () => {
      const rect = elementRef.current?.getBoundingClientRect();
      setPosition((prev) => (prev ? clampPosition(prev.x, prev.y, rect?.width || 120, rect?.height || 46) : null));
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [position]);

  const onPointerDown = useCallback((event) => {
    if (event.button && event.button !== 0) return;
    const el = elementRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    movedRef.current = false;
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
    try { el.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  }, []);

  const onPointerMove = useCallback((event) => {
    const state = dragStateRef.current;
    if (!state) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!movedRef.current && Math.hypot(dx, dy) < 6) return;
    movedRef.current = true;
    setDragging(true);
    const next = clampPosition(state.originLeft + dx, state.originTop + dy, state.width, state.height);
    setPosition(next);
  }, []);

  const endDrag = useCallback((event) => {
    const state = dragStateRef.current;
    if (!state) return;
    dragStateRef.current = null;
    try { elementRef.current?.releasePointerCapture?.(event.pointerId); } catch { /* ignore */ }
    setDragging(false);
    if (movedRef.current) {
      setPosition((curr) => {
        if (curr) persist(curr);
        return curr;
      });
    }
  }, [persist]);

  const onClickCapture = useCallback((event) => {
    if (movedRef.current) {
      event.preventDefault();
      event.stopPropagation();
      movedRef.current = false;
    }
  }, []);

  const resetPosition = useCallback(() => {
    setPosition(null);
    persist(null);
  }, [persist]);

  const style = position
    ? { left: `${position.x}px`, top: `${position.y}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  return {
    ref: elementRef,
    style,
    dragging,
    isCustomPosition: Boolean(position),
    resetPosition,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onClickCapture,
      onDoubleClick: resetPosition,
    },
  };
}
