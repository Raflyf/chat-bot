'use client';

import React from 'react';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from '@/components/motion/MotionPrimitives';

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}
