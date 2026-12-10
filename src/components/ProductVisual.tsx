import { useState } from 'react';
import { Cpu, Lamp, ShieldCheck, Shirt } from 'lucide-react';

interface ProductVisualProps {
  imageUrl?: string;
  illustrationKey?: string | null;
  title: string;
  category: string;
  className?: string;
}

export function ProductVisual({ imageUrl, illustrationKey, title, category, className = '' }: ProductVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
        <img
          src={imageUrl}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-slate-100 text-slate-700 ${className}`}>
      {illustrationKey === 'hardware_wallet' ? (
        <svg viewBox="0 0 240 180" className="h-36 w-48" aria-hidden="true">
          <rect x="46" y="24" width="148" height="132" rx="14" fill="#0F172A" />
          <rect x="60" y="38" width="120" height="74" rx="6" fill="#F8FAFC" />
          <rect x="72" y="52" width="60" height="8" rx="2" fill="#1D4ED8" />
          <rect x="72" y="68" width="94" height="6" rx="2" fill="#94A3B8" />
          <rect x="72" y="80" width="76" height="6" rx="2" fill="#CBD5E1" />
          <circle cx="120" cy="134" r="10" fill="#1E293B" stroke="#475569" strokeWidth="2" />
        </svg>
      ) : illustrationKey === 'mechanical_keyboard' ? (
        <svg viewBox="0 0 240 180" className="h-36 w-48" aria-hidden="true">
          <rect x="24" y="44" width="192" height="92" rx="10" fill="#1E293B" />
          <rect x="34" y="54" width="172" height="72" rx="6" fill="#E2E8F0" />
          <g fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1">
            <rect x="40" y="60" width="18" height="14" rx="2" />
            <rect x="62" y="60" width="18" height="14" rx="2" />
            <rect x="84" y="60" width="18" height="14" rx="2" />
            <rect x="106" y="60" width="18" height="14" rx="2" />
            <rect x="128" y="60" width="18" height="14" rx="2" />
            <rect x="150" y="60" width="18" height="14" rx="2" />
            <rect x="172" y="60" width="28" height="14" rx="2" fill="#1D4ED8" stroke="none" />
            <rect x="40" y="79" width="24" height="14" rx="2" />
            <rect x="68" y="79" width="18" height="14" rx="2" />
            <rect x="90" y="79" width="18" height="14" rx="2" />
            <rect x="112" y="79" width="18" height="14" rx="2" />
            <rect x="134" y="79" width="18" height="14" rx="2" />
            <rect x="156" y="79" width="44" height="14" rx="2" />
            <rect x="40" y="98" width="28" height="14" rx="2" />
            <rect x="72" y="98" width="76" height="14" rx="2" />
            <rect x="152" y="98" width="48" height="14" rx="2" />
          </g>
        </svg>
      ) : illustrationKey === 'architectural_lamp' ? (
        <svg viewBox="0 0 240 180" className="h-36 w-48" aria-hidden="true">
          <rect x="42" y="136" width="156" height="12" rx="4" fill="#334155" />
          <rect x="112" y="46" width="16" height="90" fill="#475569" />
          <rect x="44" y="34" width="152" height="14" rx="4" fill="#0F172A" />
          <polygon points="56,48 184,48 206,136 34,136" fill="#FEF3C7" opacity="0.45" />
        </svg>
      ) : illustrationKey === 'technical_apparel' ? (
        <svg viewBox="0 0 240 180" className="h-36 w-48" aria-hidden="true">
          <path d="M84 32 L106 24 L134 24 L156 32 L188 64 L172 82 L154 68 L154 148 L86 148 L86 68 L68 82 L52 64 Z" fill="#1E293B" />
          <line x1="120" y1="36" x2="120" y2="148" stroke="#475569" strokeWidth="2.5" />
          <rect x="94" y="76" width="18" height="24" rx="2" fill="#334155" />
        </svg>
      ) : (
        <div className="flex flex-col items-center gap-2 text-slate-500">
          {category === 'Hardware' ? (
            <ShieldCheck className="h-10 w-10" />
          ) : category === 'Home' ? (
            <Lamp className="h-10 w-10" />
          ) : category === 'Apparel' ? (
            <Shirt className="h-10 w-10" />
          ) : (
            <Cpu className="h-10 w-10" />
          )}
          <span className="text-xs font-medium text-slate-600">{category}</span>
        </div>
      )}
    </div>
  );
}
