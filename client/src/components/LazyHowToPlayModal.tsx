import React, { Suspense } from 'react';
import type { HowToPlayModalProps } from './HowToPlayModal';

const HowToPlayModalImpl = React.lazy(() =>
  import('./HowToPlayModal').then((m) => ({ default: m.HowToPlayModal })),
);

/** Defers loading the guide modal script and CSS until the user opens Help. */
export const LazyHowToPlayModal: React.FC<HowToPlayModalProps> = ({ open, onClose }) =>
  open ? (
    <Suspense fallback={null}>
      <HowToPlayModalImpl open onClose={onClose} />
    </Suspense>
  ) : null;
