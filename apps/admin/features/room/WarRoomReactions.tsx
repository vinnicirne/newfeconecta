"use client";

import { useCallback, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const reactionSymbols: Record<string, string> = {
  "Amém! 🙏": "🙏",
  "Glória! 🙌": "🙌",
  "🙏": "🙏",
  "👏": "👏",
  "🔥": "🔥",
  "❤️": "❤️",
};

const particles = [[-82, -92], [-48, -145], [12, -169], [61, -135], [89, -72]];

export function useWarRoomReactions() {
  const [bursts, setBursts] = useState<{ id: number; emoji: string }[]>([]);
  const nextId = useRef(0);
  const react = useCallback((content: string) => {
    const emoji = Object.hasOwn(reactionSymbols, content.trim()) ? reactionSymbols[content.trim()] : undefined;
    if (!emoji) return false;
    const id = nextId.current++;
    setBursts(current => [...current.slice(-4), { id, emoji }]);
    return true;
  }, []);
  const dismiss = useCallback((id: number) => setBursts(current => current.filter(burst => burst.id !== id)), []);
  return { bursts, react, dismiss };
}

export function WarRoomReactions({ bursts, dismiss }: Pick<ReturnType<typeof useWarRoomReactions>, "bursts" | "dismiss">) {
  const reducedMotion = useReducedMotion();
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[120] overflow-hidden">
      {bursts.map(({ id, emoji }) => (
        <motion.div key={id} data-room-reaction={emoji} className="absolute bottom-[23%] left-1/2 size-8" initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }}
          transition={{ duration: reducedMotion ? 0.5 : 1.5 }} onAnimationComplete={() => dismiss(id)}>
          {(reducedMotion ? [[0, 0]] : particles).map(([x, y], index) => (
            <motion.span key={index} initial={{ x: -16, y: 0, scale: 0.35 }} animate={{ x: x - 16, y, scale: 1.3 }}
              transition={{ duration: reducedMotion ? 0 : 1.35, ease: "easeOut" }}
              className="absolute text-3xl drop-shadow-lg">
              {emoji}
            </motion.span>
          ))}
        </motion.div>
      ))}
    </div>
  );
}
