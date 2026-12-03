import { useEffect, useRef, useState } from 'react';
import { Eraser, Undo2 } from 'lucide-react';

interface KanjiSketchPadProps {
  onSnapshotChange?: (dataUrl: string | null) => void;
  onFirstStroke?: () => void;
  resetTrigger?: string;
}

export function KanjiSketchPad({
  onSnapshotChange,
  onFirstStroke,
  resetTrigger,
}: KanjiSketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const strokeLoggedRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);
  const [hasStrokes, setHasStrokes] = useState(false);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(220, Math.round(rect.width || 240));
    const h = Math.max(180, Math.round(rect.height || 190));

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    historyRef.current = [];
    strokeLoggedRef.current = false;
    setHasStrokes(false);
    onSnapshotChange?.(null);
  };

  useEffect(() => {
    initCanvas();
  }, [resetTrigger]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const getStrokeColor = () => {
    if (document.documentElement.classList.contains('dark')) {
      return '#EDF1EC';
    }
    return '#1E241E';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 30) {
      historyRef.current.shift();
    }

    const pt = getPoint(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = getStrokeColor();
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.stopPropagation();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.stopPropagation();
    isDrawingRef.current = false;
    setHasStrokes(true);
    if (!strokeLoggedRef.current) {
      strokeLoggedRef.current = true;
      onFirstStroke?.();
    }
    if (canvasRef.current) {
      onSnapshotChange?.(canvasRef.current.toDataURL('image/png'));
    }
  };

  const handleUndo = (e: React.MouseEvent) => {
    e.stopPropagation();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const prev = historyRef.current.pop();
    if (prev) {
      ctx.putImageData(prev, 0, 0);
      const stillHas = historyRef.current.length > 0;
      setHasStrokes(stillHas);
      onSnapshotChange?.(stillHas ? canvas.toDataURL('image/png') : null);
    } else {
      initCanvas();
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    initCanvas();
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.09] p-3 space-y-2"
    >
      <div className="flex items-center justify-between text-[11px] font-medium text-[#5E675D] dark:text-[#95A399]">
        <span>Xattotlik taxtasi — qo‘lda chizing</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!hasStrokes}
            className="px-2 py-1 rounded-lg bg-[#FFFDF9] dark:bg-[#1E2723] border border-black/[0.08] dark:border-white/10 disabled:opacity-40 inline-flex items-center gap-1 hover:text-[#2F6F4E] dark:hover:text-[#52B788]"
          >
            <Undo2 className="w-3 h-3" />
            Bekor
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasStrokes}
            className="px-2 py-1 rounded-lg bg-[#FFFDF9] dark:bg-[#1E2723] border border-black/[0.08] dark:border-white/10 disabled:opacity-40 inline-flex items-center gap-1 hover:text-[#c93b32]"
          >
            <Eraser className="w-3 h-3" />
            Tozalash
          </button>
        </div>
      </div>

      <div className="relative w-full h-[180px] rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-dashed border-black/15 dark:border-white/15 overflow-hidden touch-none">
        {/* Kanji Practice Quadrant Guides */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-full h-px border-t border-dashed border-black/[0.08] dark:border-white/[0.08]" />
        </div>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-full w-px border-l border-dashed border-black/[0.08] dark:border-white/[0.08]" />
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="w-full h-full cursor-crosshair block"
        />
      </div>
    </div>
  );
}
