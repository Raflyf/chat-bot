'use client';

import React from 'react';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from '@/components/motion/MotionPrimitives';

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}
