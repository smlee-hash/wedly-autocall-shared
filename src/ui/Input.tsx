// 원본 위치: ERP src/components/ui/Input.tsx — 글자 그대로 복사(cn 가져오기만 패키지 안 ./cn 으로)
"use client";

import { forwardRef, useId, type InputHTMLAttributes } from "react";
import { cn } from "./cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, "aria-describedby": describedBy, "aria-invalid": invalid, ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const errorId = `${inputId}-error`;
    const descriptions = [...new Set([...(describedBy?.split(/\s+/).filter(Boolean) ?? []), ...(error ? [errorId] : [])])].join(" ") || undefined;
    return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-wedly-t1">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : invalid}
        aria-describedby={descriptions}
        className={cn(
          "h-9 rounded-wedly-input border border-wedly-bd bg-white px-3 text-sm text-wedly-t1",
          "placeholder:text-wedly-muted",
          "focus:outline-none focus:ring-2 focus:ring-wedly-accent focus:border-transparent",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          error && "border-wedly-red focus:ring-wedly-red",
          className
        )}
        {...props}
      />
      {error && <p id={errorId} className="text-xs text-wedly-red">{error}</p>}
    </div>
  );
  }
);

Input.displayName = "Input";
