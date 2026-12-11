'use client';

import React, { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';

export const SPRING_TACTILE = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 0.85,
};

export const SPRING_BOUNCY = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 20,
  mass: 0.75,
};

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Scroll-linked reading progress indicator pinned along the bottom edge of sticky header.
 */
export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none h-[3px] w-full overflow-hidden bg-[var(--surface)]"
    >
      <motion.div
        style={{ scaleX, transformOrigin: '0% 50%' }}
        className="h-full w-full bg-[var(--accent)]"
      />
    </div>
  );
}

/**
 * Editorial kinetic headline: each word rises from a masked baseline with staggered spring timing.
 */
export function KineticHeadline({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const words = text.trim().split(/\s+/);

  return (
    <h1 className={className} aria-label={text}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className="mr-[0.26em] inline-block overflow-hidden pb-[0.08em] align-top"
        >
          <motion.span
            className="inline-block"
            initial={{ y: '108%', opacity: 0, rotate: 1.8 }}
            animate={{ y: '0%', opacity: 1, rotate: 0 }}
            transition={{
              duration: 0.58,
              delay: 0.04 + idx * 0.065,
              ease: EASE_OUT_EXPO,
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </h1>
  );
}

/**
 * Unmistakable scroll-triggered entrance reveal using transform + opacity only.
 */
export function ScrollReveal({
  children,
  className = '',
  direction = 'up',
  delay = 0,
  amount = 0.14,
}: {
  children: React.ReactNode;
  className?: string;
  direction?: 'up' | 'left' | 'right' | 'scale';
  delay?: number;
  amount?: number;
}) {
  const initialMap = {
    up: { opacity: 0, y: 44, scale: 0.97 },
    left: { opacity: 0, x: -42, y: 12, scale: 0.98 },
    right: { opacity: 0, x: 42, y: 12, scale: 0.98 },
    scale: { opacity: 0, y: 24, scale: 0.92 },
  };

  return (
    <motion.div
      className={className}
      initial={initialMap[direction]}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{
        type: 'spring',
        stiffness: 155,
        damping: 22,
        mass: 0.95,
        delay,
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Magnetic spring wrapper for primary CTAs and interactive action buttons.
 */
export function MagneticWrap({
  children,
  className = '',
  strength = 10,
}: {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 320, damping: 20, mass: 0.4 });
  const y = useSpring(rawY, { stiffness: 320, damping: 20, mass: 0.4 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    rawX.set(nx * strength);
    rawY.set(ny * strength);
  };

  const handleLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      whileTap={{ scale: 0.96 }}
      className={`inline-flex ${className}`}
    >
      {children}
    </motion.div>
  );
}

/**
 * Interactive 3D perspective tilt container that reacts gently to pointer coordinates.
 */
export function TiltStage({
  children,
  className = '',
  maxTilt = 5,
}: {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const smoothX = useSpring(pointerX, { stiffness: 220, damping: 26 });
  const smoothY = useSpring(pointerY, { stiffness: 220, damping: 26 });

  const rotateY = useTransform(smoothX, [-1, 1], [-maxTilt, maxTilt]);
  const rotateX = useTransform(smoothY, [-1, 1], [maxTilt, -maxTilt]);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerX.set(Math.max(-1, Math.min(1, nx)));
    pointerY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handleLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <div style={{ perspective: 1000 }} className={className}>
      <motion.div
        ref={ref}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
      >
        {children}
      </motion.div>
    </div>
  );
}
