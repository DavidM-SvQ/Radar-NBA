import { Globe } from 'lucide-react';
import { getCountryFlagDataUrl, resolveCountryMeta } from '../utils/countryFlags';

interface CountryFlagImgProps {
  country?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CountryFlagImgProps['size']>, string> = {
  xs: 'w-3.5 h-2.5',
  sm: 'w-[18px] h-3',
  md: 'w-5 h-3.5',
};

export function CountryFlagImg({
  country,
  size = 'sm',
  className = '',
}: CountryFlagImgProps) {
  const meta = resolveCountryMeta(country);
  const src = getCountryFlagDataUrl(country);
  const dims = SIZE_CLASSES[size];

  if (!src) {
    return (
      <Globe
        className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${className}`.trim()}
        aria-label={meta.labelEs}
      />
    );
  }

  return (
    <img
      src={src}
      alt={`Bandera de ${meta.labelEs}`}
      title={meta.labelEs}
      loading="lazy"
      decoding="async"
      className={`${dims} rounded-[2px] object-cover ring-1 ring-white/15 shrink-0 inline-block ${className}`.trim()}
    />
  );
}
