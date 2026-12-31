import type { CSSProperties, ReactNode } from 'react';
import { isHex } from '../lib/color';

/* Плоские примитивы интерфейса: без рамок, без прозрачности, без градиентов. */

export function Panel({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`bg-[#1C1E22] shadow-flat no-select ${className}`}
      style={{ borderRadius: 4, ...style }}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 pb-1 pt-3">
      <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-[#6B7280]">{children}</span>
      {right}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  inline = false,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  inline?: boolean;
}) {
  return (
    <label className={`block px-3 py-1.5 ${inline ? 'flex items-center justify-between gap-3' : ''}`}>
      {inline ? (
        <>
          <span className="shrink-0 text-[11px] font-medium text-[#9CA3AF]">{label}</span>
          <div className="min-w-0 flex-1 text-right">{children}</div>
        </>
      ) : (
        <>
          <span className="mb-1 block text-[11px] font-medium text-[#9CA3AF]">{label}</span>
          {children}
          {hint ? <span className="mt-1 block text-[10px] leading-tight text-[#5F6570]">{hint}</span> : null}
        </>
      )}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <input
      className="flat-input hide-caret"
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        className="flat-input hide-caret text-right"
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
      {suffix ? <span className="w-6 shrink-0 text-[10px] text-[#6B7280]">{suffix}</span> : null}
    </div>
  );
}

export function Slider({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function ColorField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        value={isHex(value) ? (value.startsWith('#') ? value : `#${value}`) : '#000000'}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label ?? 'Цвет'}
      />
      <input
        className="flat-input hide-caret font-mono text-[11px] uppercase"
        value={value.replace('#', '')}
        onChange={(e) => {
          const v = e.target.value.trim();
          const normalized = v.startsWith('#') ? v : `#${v}`;
          if (isHex(normalized)) onChange(normalized.toLowerCase());
          else onChange(normalized);
        }}
        spellCheck={false}
      />
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  columns,
}: {
  options: Array<{ value: T; label: string; icon?: ReactNode; title?: string }>;
  value: T;
  onChange: (v: T) => void;
  columns?: number;
}) {
  return (
    <div
      className="grid gap-1 rounded-[4px] bg-[#202329] p-1"
      style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.title ?? opt.label}
            onClick={() => onChange(opt.value)}
            className={`flex items-center justify-center gap-1 rounded-[3px] px-1.5 py-1 text-[11px] font-medium transition-colors ${
              active ? 'bg-[#2F333B] text-[#F3F4F6]' : 'text-[#8B929C] hover:bg-[#262930] hover:text-[#D5D8DE]'
            }`}
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-label={label}
      aria-pressed={checked}
      className={`relative h-[16px] w-[28px] shrink-0 rounded-full transition-colors ${
        checked ? 'bg-[#4B7BEC]' : 'bg-[#33373E]'
      }`}
    >
      <span
        className="absolute top-[2px] h-[12px] w-[12px] rounded-full bg-[#F3F4F6] transition-all"
        style={{ left: checked ? 14 : 2 }}
      />
    </button>
  );
}

export function IconBtn({
  children,
  onClick,
  title,
  active,
  danger,
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-[4px] px-2 py-1.5 text-[12px] font-medium transition-colors ${
        active ? 'bg-[#2F333B] text-[#F3F4F6]' : 'text-[#9CA3AF] hover:bg-[#262930] hover:text-[#F3F4F6]'
      } ${danger ? 'hover:bg-[#3A2427] hover:text-[#F08A80]' : ''} ${
        disabled ? 'cursor-not-allowed opacity-40' : ''
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'ghost',
  className = '',
  title,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'ghost' | 'solid' | 'accent' | 'danger';
  className?: string;
  title?: string;
  disabled?: boolean;
}) {
  const styles: Record<string, string> = {
    ghost: 'bg-[#262930] text-[#D5D8DE] hover:bg-[#2E323A]',
    solid: 'bg-[#33373F] text-[#F3F4F6] hover:bg-[#3B4049]',
    accent: 'bg-[#3E5FA8] text-[#FFFFFF] hover:bg-[#476CBB]',
    danger: 'bg-[#3A2427] text-[#F08A80] hover:bg-[#462C2F]',
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
        styles[variant]
      } ${disabled ? 'cursor-not-allowed opacity-40' : ''} ${className}`}
    >
      {children}
    </button>
  );
}

export function Divider() {
  return <div className="mx-3 my-2 h-px bg-[#262930]" />;
}

export function Row({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex items-center gap-1.5 px-3 py-1.5 ${className}`}>{children}</div>;
}

export function Pill({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-semibold"
      style={{ background: '#262930', color: color ?? '#C7CBD3' }}
    >
      {children}
    </span>
  );
}
