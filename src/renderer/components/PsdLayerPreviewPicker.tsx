import React, { useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  CustomSlotRect,
  ParsedPsdInspection,
  ParsedPsdLayerInfo,
} from '../../shared/types';

interface PsdLayerPreviewPickerProps {
  inspection: ParsedPsdInspection;
  selectedLayerIds: Set<string>;
  onToggleLayer: (id: string) => void;
  hiddenLayerIds?: Set<string>;
  onToggleHideLayer?: (id: string) => void;
  onHideAcrossAll?: (id: string) => void;
  busyHideAll?: boolean;
  customRects?: CustomSlotRect[];
  onRemoveCustomRect?: (idx: number) => void;
  drawMode?: boolean;
  onFinishDrawRect?: (rect: CustomSlotRect) => void;
  showFullList?: boolean;
  maxPreviewHeight?: number;
}

export const PsdLayerPreviewPicker: React.FC<PsdLayerPreviewPickerProps> = ({
  inspection,
  selectedLayerIds,
  onToggleLayer,
  hiddenLayerIds = new Set<string>(),
  onToggleHideLayer,
  onHideAcrossAll,
  busyHideAll = false,
  customRects = [],
  onRemoveCustomRect,
  drawMode = false,
  onFinishDrawRect,
  showFullList = true,
  maxPreviewHeight = 280,
}) => {
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [dragBox, setDragBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null
  );
  const [clickDocPoint, setClickDocPoint] = useState<{ x: number; y: number } | null>(null);
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);
  const [layerQuery, setLayerQuery] = useState('');

  const toNormCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = previewBoxRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toNormCoords(e);
    if (!pt) return;
    if (drawMode) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragBox({ x1: pt.nx, y1: pt.ny, x2: pt.nx, y2: pt.ny });
    } else {
      setClickDocPoint({
        x: pt.nx * inspection.widthPx,
        y: pt.ny * inspection.heightPx,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !dragBox) return;
    const pt = toNormCoords(e);
    if (!pt) return;
    setDragBox((prev) => (prev ? { ...prev, x2: pt.nx, y2: pt.ny } : null));
  };

  const handlePointerUp = () => {
    if (!drawMode || !dragBox) {
      setDragBox(null);
      return;
    }
    const left = Math.min(dragBox.x1, dragBox.x2);
    const top = Math.min(dragBox.y1, dragBox.y2);
    const width = Math.abs(dragBox.x2 - dragBox.x1);
    const height = Math.abs(dragBox.y2 - dragBox.y1);
    setDragBox(null);
    if (width >= 0.04 && height >= 0.04 && onFinishDrawRect) {
      onFinishDrawRect({
        name: `Custom Photo ${selectedLayerIds.size + customRects.length + 1}`,
        x: Math.round(left * inspection.widthPx),
        y: Math.round(top * inspection.heightPx),
        width: Math.round(width * inspection.widthPx),
        height: Math.round(height * inspection.heightPx),
        featherPct: 14,
      });
    }
  };

  const layersAtClickedPoint = useMemo<ParsedPsdLayerInfo[]>(() => {
    if (!clickDocPoint) return [];
    const docArea = Math.max(1, inspection.widthPx * inspection.heightPx);
    const hits = [...inspection.layers]
      .reverse()
      .filter((l) => {
        if (l.hidden || l.width <= 4 || l.height <= 4) return false;
        const areaRatio = (l.width * l.height) / docArea;
        if (areaRatio > 0.96 && !l.hasClippedAbove && !l.isPhotographic) return false;
        return (
          clickDocPoint.x >= l.left &&
          clickDocPoint.x <= l.left + l.width &&
          clickDocPoint.y >= l.top &&
          clickDocPoint.y <= l.top + l.height
        );
      });

    // Prioritize clickable photo slots / photographic cutouts / clipped bases above generic large washes
    return hits.sort((a, b) => {
      const score = (l: ParsedPsdLayerInfo) =>
        (selectedLayerIds.has(l.id) ? 8 : 0) +
        (l.hasClippedAbove ? 5 : 0) +
        (l.isPhotographic ? 4 : 0) +
        (l.autoDetectedSlot ? 3 : 0) -
        (l.isDemoClippedPhoto ? 4 : 0);
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return a.width * a.height - b.width * b.height;
    });
  }, [clickDocPoint, inspection.layers, inspection.widthPx, inspection.heightPx, selectedLayerIds]);

  const filteredListLayers = useMemo(() => {
    const rev = [...inspection.layers].reverse();
    const q = layerQuery.trim().toLowerCase();
    if (!q) return rev;
    return rev.filter((l) => l.name.toLowerCase().includes(q));
  }, [inspection.layers, layerQuery]);

  const hoveredLayer = useMemo(
    () => (hoveredLayerId ? inspection.layers.find((l) => l.id === hoveredLayerId) || null : null),
    [hoveredLayerId, inspection.layers]
  );

  return (
    <div className="space-y-3">
      {/* Exact-Aspect Visual Preview (Click directly on any frame/photo to inspect layers under cursor!) */}
      <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-zinc-950 p-3">
        <div
          ref={previewBoxRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{
            aspectRatio: `${inspection.widthPx} / ${Math.max(1, inspection.heightPx)}`,
            maxHeight: `${maxPreviewHeight}px`,
            width:
              inspection.widthPx >= inspection.heightPx
                ? '100%'
                : `${Math.round((inspection.widthPx / Math.max(1, inspection.heightPx)) * maxPreviewHeight)}px`,
          }}
          className={`relative overflow-hidden rounded-lg bg-zinc-900 select-none ${
            drawMode
              ? 'cursor-crosshair ring-2 ring-sky-400'
              : 'cursor-pointer ring-1 ring-zinc-700'
          }`}
          title={
            drawMode
              ? 'Drag a box over any baked photo to create a soft-feathered frame'
              : 'Click anywhere on a photo or frame to pick its Photoshop layer'
          }
        >
          <img
            src={inspection.previewDataUrl}
            alt="PSD Layers Preview"
            draggable={false}
            className="pointer-events-none block h-full w-full object-fill"
          />

          {/* Selected PSD Layer Slot Boxes */}
          {inspection.layers
            .filter((l) => selectedLayerIds.has(l.id))
            .map((l, idx) => (
              <div
                key={l.id}
                style={{
                  left: `${(l.left / inspection.widthPx) * 100}%`,
                  top: `${(l.top / inspection.heightPx) * 100}%`,
                  width: `${(l.width / inspection.widthPx) * 100}%`,
                  height: `${(l.height / inspection.heightPx) * 100}%`,
                }}
                className="group pointer-events-none absolute flex items-center justify-center border-2 border-amber-400 bg-amber-400/10"
              >
                <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                  Photo {idx + 1}
                </span>
                {!drawMode && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleLayer(l.id);
                    }}
                    title={`Remove frame "${l.name}"`}
                    className="pointer-events-auto absolute right-1 top-1 rounded bg-black/80 p-0.5 text-amber-200 opacity-85 hover:bg-red-600 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}

          {/* Hidden / Watermark-Removed PSD Layers */}
          {inspection.layers
            .filter((l) => hiddenLayerIds.has(l.id))
            .map((l) => (
              <div
                key={`hidden-${l.id}`}
                style={{
                  left: `${(l.left / inspection.widthPx) * 100}%`,
                  top: `${(l.top / inspection.heightPx) * 100}%`,
                  width: `${(l.width / inspection.widthPx) * 100}%`,
                  height: `${(l.height / inspection.heightPx) * 100}%`,
                }}
                className="pointer-events-none absolute flex items-center justify-center border-2 border-dashed border-red-400 bg-red-500/20"
              >
                <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                  Hidden
                </span>
                {!drawMode && onToggleHideLayer && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleHideLayer(l.id);
                    }}
                    title={`Restore layer "${l.name}"`}
                    className="pointer-events-auto absolute right-1 top-1 rounded bg-black/80 p-0.5 text-red-200 opacity-90 hover:bg-zinc-700 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}

          {/* Custom Soft-Feathered Cover Frames */}
          {customRects.map((cr, idx) => (
            <div
              key={`custom-${idx}`}
              style={{
                left: `${(cr.x / inspection.widthPx) * 100}%`,
                top: `${(cr.y / inspection.heightPx) * 100}%`,
                width: `${(cr.width / inspection.widthPx) * 100}%`,
                height: `${(cr.height / inspection.heightPx) * 100}%`,
              }}
              className="pointer-events-none absolute flex items-center justify-center border-2 border-dashed border-emerald-400 bg-emerald-400/15"
            >
              <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                Cover {selectedLayerIds.size + idx + 1}
              </span>
              {onRemoveCustomRect && !drawMode && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveCustomRect(idx);
                  }}
                  title="Remove cover frame"
                  className="pointer-events-auto absolute right-1 top-1 rounded bg-black/75 p-1 text-red-300 hover:bg-red-600 hover:text-white"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}

          {/* Hovered candidate highlight outline */}
          {hoveredLayer && (
            <div
              style={{
                left: `${(hoveredLayer.left / inspection.widthPx) * 100}%`,
                top: `${(hoveredLayer.top / inspection.heightPx) * 100}%`,
                width: `${(hoveredLayer.width / inspection.widthPx) * 100}%`,
                height: `${(hoveredLayer.height / inspection.heightPx) * 100}%`,
              }}
              className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20"
            />
          )}

          {/* Click target marker */}
          {clickDocPoint && !drawMode && (
            <div
              style={{
                left: `${(clickDocPoint.x / inspection.widthPx) * 100}%`,
                top: `${(clickDocPoint.y / inspection.heightPx) * 100}%`,
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            >
              <div className="h-4 w-4 rounded-full border-2 border-sky-300 bg-sky-400/40 shadow" />
            </div>
          )}

          {dragBox && (
            <div
              style={{
                left: `${Math.min(dragBox.x1, dragBox.x2) * 100}%`,
                top: `${Math.min(dragBox.y1, dragBox.y2) * 100}%`,
                width: `${Math.abs(dragBox.x2 - dragBox.x1) * 100}%`,
                height: `${Math.abs(dragBox.y2 - dragBox.y1) * 100}%`,
              }}
              className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20"
            />
          )}
        </div>

        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400">
          <Crosshair className="h-3.5 w-3.5 text-sky-400" />
          <span>
            {drawMode
              ? 'Drag across the baked photo area to add a soft-feathered frame.'
              : 'Tip: Click directly on any photo, frame, or watermark card (like studio branding) above to select or hide it.'}
          </span>
        </div>
      </div>

      {/* Point-Clicked Layer Selector (shows ONLY layers at the spot the editor clicked!) */}
      {clickDocPoint && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/20 p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-sky-200">
              Layers under clicked spot ({layersAtClickedPoint.length}) — click to toggle frame or hide watermark:
            </span>
            <button
              type="button"
              onClick={() => {
                setClickDocPoint(null);
                setHoveredLayerId(null);
              }}
              className="text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              Clear
            </button>
          </div>
          {layersAtClickedPoint.length === 0 ? (
            <p className="text-[11px] text-zinc-400">
              No bounded frame layer at that exact spot — if that photo was flattened onto Background, use{' '}
              <strong className="text-emerald-300">+ Cover Left/Right Photo</strong> or{' '}
              <strong className="text-sky-300">+ Draw Custom Area</strong>.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {layersAtClickedPoint.slice(0, 8).map((l) => {
                const selected = selectedLayerIds.has(l.id);
                const isHidden = hiddenLayerIds.has(l.id);
                const wPct = Math.round((l.width / Math.max(1, inspection.widthPx)) * 100);
                const hPct = Math.round((l.height / Math.max(1, inspection.heightPx)) * 100);
                return (
                  <div
                    key={l.id}
                    onMouseEnter={() => setHoveredLayerId(l.id)}
                    onMouseLeave={() => setHoveredLayerId(null)}
                    className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition ${
                      isHidden
                        ? 'border-red-400/70 bg-red-500/15 text-red-100'
                        : selected
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-sky-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleLayer(l.id)}
                      className="flex items-center gap-2 text-left"
                      title="Use this layer as a fillable photo slot"
                    >
                      {selected ? (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      ) : (
                        <Square className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      )}
                      {l.thumbnailDataUrl && (
                        <img
                          src={l.thumbnailDataUrl}
                          alt=""
                          className="h-7 w-7 shrink-0 rounded border border-zinc-700 bg-zinc-950 object-contain"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="max-w-36 truncate font-medium">
                          {l.clipping ? `↳ ${l.name}` : l.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
                          <span>
                            {wPct}%×{hPct}%
                          </span>
                          {l.hasClippedAbove && (
                            <span className="rounded bg-emerald-500/20 px-1 text-emerald-300">
                              Frame
                            </span>
                          )}
                          {l.isPhotographic && (
                            <span className="rounded bg-amber-500/20 px-1 text-amber-300">
                              Photo
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {onToggleHideLayer && (
                      <button
                        type="button"
                        onClick={() => onToggleHideLayer(l.id)}
                        title={
                          isHidden
                            ? 'Show this layer again'
                            : 'Hide / remove this watermark or overlay card from PSD'
                        }
                        className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition ${
                          isHidden
                            ? 'border-red-400 bg-red-600 text-white hover:bg-red-500'
                            : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:border-red-400 hover:text-red-200'
                        }`}
                      >
                        {isHidden ? (
                          <>
                            <Eye className="h-3 w-3" />
                            Restore
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" />
                            Hide
                          </>
                        )}
                      </button>
                    )}

                    {onHideAcrossAll && !selected && (
                      <button
                        type="button"
                        disabled={busyHideAll}
                        onClick={() => onHideAcrossAll(l.id)}
                        title="Remove this promo/watermark card at the same spot across all imported PSD templates"
                        className="flex items-center gap-1 rounded border border-red-500/40 bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50"
                      >
                        <Sparkles className="h-3 w-3" />
                        {busyHideAll ? 'Removing...' : 'Remove From All PSDs'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Optional Full Searchable Layer List */}
      {showFullList && (
        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
              <Layers className="h-4 w-4 text-amber-400" />
              All PSD Layers ({inspection.layers.length})
            </div>
            <input
              type="search"
              value={layerQuery}
              onChange={(e) => setLayerQuery(e.target.value)}
              placeholder="Filter layers..."
              className="w-40 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div className="max-h-56 divide-y divide-zinc-800/70 overflow-y-auto">
            {filteredListLayers.map((layer) => {
              const checked = selectedLayerIds.has(layer.id);
              const isHidden = hiddenLayerIds.has(layer.id);
              const disabled = layer.width <= 4 || layer.height <= 4;
              const wPct = Math.round((layer.width / Math.max(1, inspection.widthPx)) * 100);
              const hPct = Math.round((layer.height / Math.max(1, inspection.heightPx)) * 100);
              return (
                <div
                  key={layer.id}
                  onMouseEnter={() => setHoveredLayerId(layer.id)}
                  onMouseLeave={() => setHoveredLayerId(null)}
                  style={{ paddingLeft: `${12 + layer.depth * 14}px` }}
                  className={`flex w-full items-center gap-2 py-1.5 pr-3 text-left text-xs transition ${
                    isHidden
                      ? 'bg-red-500/10 text-red-200'
                      : checked
                        ? 'bg-amber-500/15 text-amber-100'
                        : 'text-zinc-300 hover:bg-zinc-900'
                  } ${disabled ? 'opacity-45' : ''}`}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onToggleLayer(layer.id)}
                    className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
                      disabled ? 'cursor-not-allowed' : ''
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-zinc-600" />
                    )}
                    {layer.thumbnailDataUrl && (
                      <img
                        src={layer.thumbnailDataUrl}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded border border-zinc-700 bg-zinc-900 object-contain"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {layer.clipping ? `↳ ${layer.name}` : layer.name}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] text-zinc-500">
                        <span>
                          {layer.width}×{layer.height}px ({wPct}%×{hPct}%)
                        </span>
                        {layer.isGroup && (
                          <span className="rounded bg-zinc-800 px-1 text-zinc-300">Group</span>
                        )}
                        {(layer.hidden || isHidden) && (
                          <span className="rounded bg-red-500/15 px-1 text-red-300">Hidden</span>
                        )}
                        {layer.hasClippedAbove && (
                          <span className="rounded bg-emerald-500/20 px-1 text-emerald-300">
                            Photo Frame
                          </span>
                        )}
                        {layer.isPhotographic && (
                          <span className="rounded bg-amber-500/15 px-1 text-amber-300">
                            Photo Pixels
                          </span>
                        )}
                        {layer.isDemoClippedPhoto && (
                          <span className="rounded bg-sky-500/15 px-1 text-sky-300">
                            Sample Photo
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  {onToggleHideLayer && !disabled && (
                    <button
                      type="button"
                      onClick={() => onToggleHideLayer(layer.id)}
                      title={
                        isHidden
                          ? 'Restore layer in PSD'
                          : 'Hide watermark / promo layer in PSD'
                      }
                      className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                        isHidden
                          ? 'border-red-400 bg-red-600 text-white hover:bg-red-500'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-red-400 hover:text-red-200'
                      }`}
                    >
                      {isHidden ? 'Hidden' : 'Hide'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
