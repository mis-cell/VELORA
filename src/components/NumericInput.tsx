import React, { useEffect, useRef, useState } from 'react';

export function isZeroOrEmptyNumeric(value: unknown): boolean {
  if (value === '' || value === null || value === undefined || value === 0) return true;
  if (typeof value === 'number') return !Number.isFinite(value) || value === 0;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed === 0;
}

export function formatNonZeroNumeric(value: unknown): string {
  return isZeroOrEmptyNumeric(value) ? '' : String(value);
}

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue'> {
  value?: number | string | null;
}

/**
 * Standardized numeric input for all VELORA forms:
 * - Renders blank ("") whenever the value is 0, "0", null, or undefined.
 * - Preserves in-progress typing (including leading "0." for decimals like 0.165) while focused.
 * - Normalizes back to blank ("") on blur if the resulting numeric value is 0 or empty.
 */
export const NumericInput = React.forwardRef<HTMLInputElement, NumericInputProps>(
  function NumericInput({ value, onFocus, onBlur, onChange, ...rest }, forwardedRef) {
    const innerRef = useRef<HTMLInputElement | null>(null);
    const [isFocused, setIsFocused] = useState(false);

    const assignRef = (node: HTMLInputElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    };

    useEffect(() => {
      const el = innerRef.current;
      if (!el || isFocused) return;
      const formatted = formatNonZeroNumeric(value);
      if (el.value !== formatted) {
        el.value = formatted;
      }
    }, [value, isFocused]);

    return (
      <input
        ref={assignRef}
        type="number"
        defaultValue={formatNonZeroNumeric(value)}
        onFocus={(e) => {
          if (!rest.readOnly && !rest.disabled) {
            setIsFocused(true);
          }
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setIsFocused(false);
          const el = innerRef.current;
          if (el && isZeroOrEmptyNumeric(el.value)) {
            el.value = '';
          }
          onBlur?.(e);
        }}
        onChange={(e) => {
          onChange?.(e);
        }}
        {...rest}
      />
    );
  }
);
