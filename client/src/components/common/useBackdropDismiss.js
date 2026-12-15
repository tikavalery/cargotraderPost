import { useRef } from 'react';

/**
 * Dismiss a dialog only when the pointer press starts and ends on the backdrop.
 * A press that begins inside the form and ends on the backdrop stays open.
 */
export function useBackdropDismiss(onClose, { disabled = false } = {}) {
  const pressedOnBackdrop = useRef(false);

  return {
    onMouseDown(event) {
      pressedOnBackdrop.current = event.target === event.currentTarget;
    },
    onClick(event) {
      const pressed = pressedOnBackdrop.current;
      pressedOnBackdrop.current = false;
      if (disabled) return;
      if (pressed && event.target === event.currentTarget) onClose?.();
    }
  };
}
