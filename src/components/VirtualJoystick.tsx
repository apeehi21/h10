import { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onMove: (x: number, y: number) => void;
}

export function VirtualJoystick({ onMove }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const maxRadius = Math.max(24, rect.width * 0.34);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    // Forward is -dy in screen space
    onMove(dx / maxRadius, -dy / maxRadius);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      aria-label="Movement joystick"
      className={`relative w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 [@media(max-height:430px)]:w-24 [@media(max-height:430px)]:h-24 rounded-full border-2 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing transition-colors ${
        active
          ? 'bg-[#17142b]/75 border-amber-300/70'
          : 'bg-[#17142b]/55 border-white/20'
      }`}
    >
      <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 [@media(max-height:430px)]:w-12 [@media(max-height:430px)]:h-12 rounded-full border border-white/10 pointer-events-none" />
      <div
        className="absolute w-10 h-10 sm:w-11 sm:h-11 md:w-12 md:h-12 [@media(max-height:430px)]:w-9 [@media(max-height:430px)]:h-9 rounded-full bg-amber-400 border-2 border-[#fff6db] shadow-lg pointer-events-none"
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      />
    </div>
  );
}
