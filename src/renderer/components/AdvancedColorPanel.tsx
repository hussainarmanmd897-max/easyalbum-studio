import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import {
  applyAdjustmentsToPixelsShared,
  buildToneCurveLut,
  HSL_CHANNELS,
  hasColorGradeAdjustments,
  hasCurveAdjustments,
  hasHslAdjustments,
} from '../../shared/photoEnhance';
import {
  ColorGradeAdjust,
  ColorWheelAdjust,
  HslColorChannel,
  PhotoAdjustments,
  ToneCurveAdjust,
} from '../../shared/types';

interface LiveHistogramProps {
  imageUrl?: string;
  adjustments: PhotoAdjustments;
}

export const LiveHistogram: React.FC<LiveHistogramProps> = ({ imageUrl, adjustments }) => {
  const [bins, setBins] = useState<{ r: number[]; g: number[]; b: number[]; l: number[] } | null>(
    null
  );
  const srcImgRef = useRef<{ url: string; data: Uint8ClampedArray; w: number; h: number } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    if (!imageUrl) {
      setBins(null);
      return;
    }

    const computeFromBase = (base: Uint8ClampedArray) => {
      const copy = new Uint8ClampedArray(base);
      applyAdjustmentsToPixelsShared(copy, adjustments);
      const rB = new Array<number>(64).fill(0);
      const gB = new Array<number>(64).fill(0);
      const bB = new Array<number>(64).fill(0);
      const lB = new Array<number>(64).fill(0);
      for (let i = 0; i < copy.length; i += 4) {
        const rv = copy[i];
        const gv = copy[i + 1];
        const bv = copy[i + 2];
        const lv = Math.round(0.299 * rv + 0.587 * gv + 0.114 * bv);
        rB[rv >> 2]++;
        gB[gv >> 2]++;
        bB[bv >> 2]++;
        lB[Math.max(0, Math.min(255, lv)) >> 2]++;
      }
      const maxVal = Math.max(1, ...rB, ...gB, ...bB, ...lB);
      if (!cancelled) {
        setBins({
          r: rB.map((v) => v / maxVal),
          g: gB.map((v) => v / maxVal),
          b: bB.map((v) => v / maxVal),
          l: lB.map((v) => v / maxVal),
        });
      }
    };

    if (srcImgRef.current && srcImgRef.current.url === imageUrl) {
      const timer = window.setTimeout(() => {
        if (!cancelled && srcImgRef.current) {
          computeFromBase(srcImgRef.current.data);
        }
      }, 120);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const w = 128;
      const h = Math.max(24, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data;
      srcImgRef.current = { url: imageUrl, data: new Uint8ClampedArray(d), w, h };
      computeFromBase(d);
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl, adjustments]);

  const makePath = (arr: number[], closed = true) => {
    const w = 256;
    const h = 58;
    const step = w / Math.max(1, arr.length - 1);
    const pts = arr.map((v, idx) => `${(idx * step).toFixed(1)},${(h - v * (h - 4)).toFixed(1)}`);
    if (!closed) return `M ${pts.join(' L ')}`;
    return `M 0,${h} L ${pts.join(' L ')} L ${w},${h} Z`;
  };

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/90 p-2">
      <div className="mb-1 flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
        <span>Histogram (RGB)</span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
        </span>
      </div>
      <svg viewBox="0 0 256 60" className="h-14 w-full">
        <line x1="64" y1="0" x2="64" y2="60" stroke="#27272a" strokeWidth="1" />
        <line x1="128" y1="0" x2="128" y2="60" stroke="#27272a" strokeWidth="1" />
        <line x1="192" y1="0" x2="192" y2="60" stroke="#27272a" strokeWidth="1" />
        {bins ? (
          <>
            <path d={makePath(bins.l)} fill="rgba(228,228,231,0.14)" />
            <path d={makePath(bins.r)} fill="rgba(239,68,68,0.22)" stroke="#ef4444" strokeWidth="1" />
            <path d={makePath(bins.g)} fill="rgba(34,197,94,0.22)" stroke="#22c55e" strokeWidth="1" />
            <path d={makePath(bins.b)} fill="rgba(59,130,246,0.22)" stroke="#3b82f6" strokeWidth="1" />
          </>
        ) : (
          <line x1="0" y1="58" x2="256" y2="58" stroke="#3f3f46" strokeWidth="1" />
        )}
      </svg>
    </div>
  );
};

interface ColorWheelControlProps {
  label: string;
  value?: ColorWheelAdjust;
  onChange: (next: ColorWheelAdjust) => void;
}

const ColorWheelControl: React.FC<ColorWheelControlProps> = ({ label, value, onChange }) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const cur = value || { h: 0, s: 0, l: 0 };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.min(1, Math.hypot(dx, dy) / Math.max(1, radius));
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const h = Math.round(((angle % 360) + 360) % 360);
    const s = Math.round(dist * 100);
    onChange({ h, s, l: cur.l || 0 });
  };

  const rad = ((cur.h - 90) * Math.PI) / 180;
  const knobX = 50 + Math.cos(rad) * (cur.s / 100) * 44;
  const knobY = 50 + Math.sin(rad) * (cur.s / 100) * 44;

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        ref={wheelRef}
        onPointerDown={(e) => {
          e.preventDefault();
          draggingRef.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onDoubleClick={() => onChange({ h: 0, s: 0, l: 0 })}
        title={`${label}: drag to tint, double-click to reset`}
        className="relative h-18 w-18 cursor-crosshair rounded-full border border-zinc-600 shadow-inner"
        style={{
          background:
            'radial-gradient(circle, #71717a 0%, rgba(113,113,122,0) 70%), conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
        }}
      >
        <div
          style={{
            left: `${knobX}%`,
            top: `${knobY}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className="pointer-events-none absolute h-2.5 w-2.5 rounded-full border-2 border-white bg-zinc-950/60 shadow"
        />
      </div>
      <span className="text-[9.5px] font-semibold text-zinc-300">{label}</span>
      <input
        type="range"
        min={-40}
        max={40}
        value={cur.l || 0}
        onChange={(e) => onChange({ ...cur, l: Number(e.target.value) })}
        title={`${label} Luminance`}
        className="h-1 w-16 accent-amber-500"
      />
    </div>
  );
};

interface AdvancedColorPanelProps {
  adjustments: PhotoAdjustments;
  onChange: (patch: Partial<PhotoAdjustments>) => void;
}

export const AdvancedColorPanel: React.FC<AdvancedColorPanelProps> = ({
  adjustments,
  onChange,
}) => {
  const [openCurve, setOpenCurve] = useState(false);
  const [openMixer, setOpenMixer] = useState(true);
  const [openGrade, setOpenGrade] = useState(false);
  const [hslTab, setHslTab] = useState<'h' | 's' | 'l' | 'all'>('s');

  const curve: ToneCurveAdjust = adjustments.curve || {};
  const curveActive = hasCurveAdjustments(curve);
  const hslActive = hasHslAdjustments(adjustments);
  const gradeActive = hasColorGradeAdjustments(adjustments);

  const curvePath = useMemo(() => {
    const lut = buildToneCurveLut(curve);
    const pts: string[] = [];
    for (let i = 0; i <= 32; i++) {
      const x = Math.round((i / 32) * 255);
      const y = lut ? lut[x] : x;
      const sx = (i / 32) * 160;
      const sy = 90 - (y / 255) * 90;
      pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    return `M ${pts.join(' L ')}`;
  }, [curve]);

  const setHsl = (channel: HslColorChannel, prop: 'h' | 's' | 'l', val: number) => {
    const cur = adjustments.hsl || {};
    onChange({
      hsl: {
        ...cur,
        [channel]: {
          ...(cur[channel] || {}),
          [prop]: val,
        },
      },
    });
  };

  const setGrade = (patch: Partial<ColorGradeAdjust>) => {
    onChange({
      colorGrade: {
        ...(adjustments.colorGrade || {}),
        ...patch,
      },
    });
  };

  return (
    <div className="space-y-2">
      {/* 1. Tone Curve Accordion */}
      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
        <div className="flex items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={() => setOpenCurve((v) => !v)}
            className="flex flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-zinc-200 hover:text-amber-300"
          >
            {openCurve ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span>Curve</span>
            {curveActive && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
          </button>
          {curveActive && (
            <button
              type="button"
              onClick={() => onChange({ curve: undefined })}
              className="text-[10px] text-zinc-400 hover:text-amber-300"
              title="Reset Tone Curve"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
        {openCurve && (
          <div className="space-y-2 border-t border-zinc-800/80 px-3 pb-3 pt-2">
            <svg viewBox="0 0 160 90" className="h-24 w-full rounded-lg border border-zinc-800 bg-zinc-900">
              <line x1="0" y1="90" x2="160" y2="0" stroke="#3f3f46" strokeDasharray="3 3" strokeWidth="1" />
              <line x1="40" y1="0" x2="40" y2="90" stroke="#27272a" strokeWidth="1" />
              <line x1="80" y1="0" x2="80" y2="90" stroke="#27272a" strokeWidth="1" />
              <line x1="120" y1="0" x2="120" y2="90" stroke="#27272a" strokeWidth="1" />
              <path d={curvePath} fill="none" stroke="#fbbf24" strokeWidth="2" />
            </svg>
            {(
              [
                ['highlights', 'Highlights', -100, 100],
                ['lights', 'Lights', -100, 100],
                ['darks', 'Darks', -100, 100],
                ['shadows', 'Shadows', -100, 100],
                ['fade', 'Fade (Matte Lift)', 0, 100],
              ] as const
            ).map(([k, label, min, max]) => {
              const val = curve[k] || 0;
              return (
                <div key={k}>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>{label}</span>
                    <span>{val}</span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    value={val}
                    onChange={(e) =>
                      onChange({ curve: { ...curve, [k]: Number(e.target.value) } })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Photoshop Camera Raw Color Mixer (8-Channel HSL) */}
      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
        <div className="flex items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={() => setOpenMixer((v) => !v)}
            className="flex flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-zinc-200 hover:text-amber-300"
          >
            {openMixer ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span>Color Mixer (HSL)</span>
            {hslActive && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
          </button>
          {hslActive && (
            <button
              type="button"
              onClick={() => onChange({ hsl: undefined })}
              className="text-[10px] text-zinc-400 hover:text-amber-300"
              title="Reset Color Mixer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
        {openMixer && (
          <div className="space-y-2 border-t border-zinc-800/80 px-3 pb-3 pt-2">
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-zinc-900 p-0.5 text-[10px] font-semibold">
              {(
                [
                  ['h', 'Hue'],
                  ['s', 'Sat'],
                  ['l', 'Lum'],
                  ['all', 'All'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setHslTab(id)}
                  className={`rounded-md py-1 transition ${
                    hslTab === id
                      ? 'bg-zinc-700 text-amber-300 shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {HSL_CHANNELS.map((ch) => {
                const entry = adjustments.hsl?.[ch.key] || {};
                const propsToShow: Array<'h' | 's' | 'l'> =
                  hslTab === 'all' ? ['h', 's', 'l'] : [hslTab];
                return (
                  <div key={ch.key} className="space-y-1">
                    {propsToShow.map((prop) => {
                      const val = entry[prop] || 0;
                      const grad =
                        prop === 'h'
                          ? ch.hueGradient
                          : prop === 's'
                          ? ch.satGradient
                          : ch.lumGradient;
                      const tag = hslTab === 'all' ? ` ${prop.toUpperCase()}` : '';
                      return (
                        <div key={prop}>
                          <div className="mb-0.5 flex justify-between text-[10px]">
                            <span className="flex items-center gap-1.5 text-zinc-300">
                              <span
                                style={{ backgroundColor: ch.color }}
                                className="h-2 w-2 rounded-full"
                              />
                              {ch.label}
                              {tag}
                            </span>
                            <span className="tabular-nums text-zinc-400">{val}</span>
                          </div>
                          <div
                            style={{ background: grad }}
                            className="relative flex h-2.5 items-center rounded-full"
                          >
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              value={val}
                              onChange={(e) => setHsl(ch.key, prop, Number(e.target.value))}
                              className="h-2.5 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-zinc-950 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. 3-Way Color Grading Wheels (Shadows / Midtones / Highlights) */}
      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
        <div className="flex items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={() => setOpenGrade((v) => !v)}
            className="flex flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-zinc-200 hover:text-amber-300"
          >
            {openGrade ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <span>Color Grading (Wheels)</span>
            {gradeActive && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
          </button>
          {gradeActive && (
            <button
              type="button"
              onClick={() => onChange({ colorGrade: undefined })}
              className="text-[10px] text-zinc-400 hover:text-amber-300"
              title="Reset Color Grading"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
        {openGrade && (
          <div className="space-y-2.5 border-t border-zinc-800/80 px-3 pb-3 pt-2.5">
            <div className="grid grid-cols-3 gap-1">
              <ColorWheelControl
                label="Shadows"
                value={adjustments.colorGrade?.shadows}
                onChange={(v) => setGrade({ shadows: v })}
              />
              <ColorWheelControl
                label="Midtones"
                value={adjustments.colorGrade?.midtones}
                onChange={(v) => setGrade({ midtones: v })}
              />
              <ColorWheelControl
                label="Highlights"
                value={adjustments.colorGrade?.highlights}
                onChange={(v) => setGrade({ highlights: v })}
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Balance</span>
                <span>{adjustments.colorGrade?.balance || 0}</span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                value={adjustments.colorGrade?.balance || 0}
                onChange={(e) => setGrade({ balance: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
