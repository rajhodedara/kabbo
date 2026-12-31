import React, { useEffect, useRef, useState } from 'react';
import { Eye, Layers, Repeat2, Sparkles, Spade, Zap, AlertTriangle } from 'lucide-react';
import { PlayingCard } from './PlayingCard';
import '../styles/howToPlay.css';

export interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideTabId = 'overview' | 'scoring' | 'powers' | 'burst';

const GUIDE_TABS: Array<{ id: GuideTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'scoring', label: 'Scoring' },
  { id: 'powers', label: 'Powers' },
  { id: 'burst', label: 'Burst' },
];

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ open, onClose }) => {
  const [activeTab, setActiveTab] = useState<GuideTabId>('overview');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setActiveTab('overview');
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % GUIDE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + GUIDE_TABS.length) % GUIDE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = GUIDE_TABS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = GUIDE_TABS[nextIdx]!;
    setActiveTab(nextTab.id);
    tabRefs.current[nextIdx]?.focus();
  };

  if (!open) return null;

  return (
    <div
      className="kabbo-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="kabbo-modal kabbo-guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-to-play-title"
        data-testid="how-to-play-dialog"
      >
        <div className="kabbo-modal__header">
          <h2 id="how-to-play-title">How to Play Kabbo</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="kabbo-btn kabbo-btn--compact"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="guide-tabs" role="tablist" aria-label="Game guide sections">
          {GUIDE_TABS.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`guide-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`guide-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                className={`guide-tab${selected ? ' guide-tab--active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          key={activeTab}
          id={`guide-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`guide-tab-${activeTab}`}
          tabIndex={0}
          className="kabbo-rules-list guide-panel"
        >
          {activeTab === 'overview' && (
            <div className="guide-steps">
              <p className="guide-lead">
                Finish with the <strong>lowest total score</strong> across your face-down hand.
              </p>
              <div className="guide-step-card">
                <span className="guide-step-num" aria-hidden="true">1</span>
                <span className="guide-step-card__visual" aria-hidden="true">
                  <PlayingCard occupied />
                </span>
                <div className="guide-step-card__body">
                  <h3>Peek 2 cards</h3>
                  <p>
                    Start with 4 face-down cards. Tap up to 2 to peek privately for 3s, then tap{' '}
                    <strong>Peek done</strong>.
                  </p>
                </div>
              </div>
              <div className="guide-step-card">
                <span className="guide-step-num" aria-hidden="true">2</span>
                <span className="guide-step-card__visual" aria-hidden="true">
                  <PlayingCard card={{ suit: 'diamonds', rank: 5 }} occupied />
                </span>
                <div className="guide-step-card__body">
                  <h3>Play your turn</h3>
                  <p>
                    After the 1.5s lock, <strong>Draw</strong> a card to{' '}
                    <strong>Exchange</strong>, <strong>Discard</strong>, or{' '}
                    <strong>Use power</strong>.
                  </p>
                </div>
              </div>
              <div className="guide-step-card">
                <span className="guide-step-num" aria-hidden="true">3</span>
                <span className="guide-step-card__visual" aria-hidden="true">
                  <PlayingCard card={{ suit: 'hearts', rank: 13 }} occupied />
                </span>
                <div className="guide-step-card__body">
                  <h3>Call Kabbo</h3>
                  <p>
                    Think you&apos;re lowest? Call <strong>Kabbo</strong> to trigger one final turn
                    for everyone else before reveal.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'scoring' && (
            <div className="guide-scoring">
              <div className="guide-score-strip">
                <div className="guide-score-item">
                  <span className="guide-card-wrap" role="img" aria-label="Ace of Spades">
                    <PlayingCard card={{ suit: 'spades', rank: 1 }} occupied />
                  </span>
                  <span className="guide-score-pill guide-score-pill--mint">-1</span>
                  <span className="guide-score-caption">Ace</span>
                </div>
                <div className="guide-score-item">
                  <span className="guide-card-wrap" role="img" aria-label="King of Hearts">
                    <PlayingCard card={{ suit: 'hearts', rank: 13 }} occupied />
                  </span>
                  <span className="guide-score-pill guide-score-pill--royal">0</span>
                  <span className="guide-score-caption">K♥ only</span>
                </div>
                <div className="guide-score-item">
                  <span className="guide-card-wrap" role="img" aria-label="Seven of Diamonds">
                    <PlayingCard card={{ suit: 'diamonds', rank: 7 }} occupied />
                  </span>
                  <span className="guide-score-pill">2–10</span>
                  <span className="guide-score-caption">Face value</span>
                </div>
                <div className="guide-score-item">
                  <span className="guide-card-wrap" role="img" aria-label="Queen of Clubs">
                    <PlayingCard card={{ suit: 'clubs', rank: 12 }} occupied />
                  </span>
                  <span className="guide-score-pill guide-score-pill--court">10</span>
                  <span className="guide-score-caption">J / Q / K♠♦♣</span>
                </div>
              </div>
              <p className="guide-note">
                Lowest total wins; ties share the win. Penalty cards add to your hand total.
              </p>
            </div>
          )}

          {activeTab === 'powers' && (
            <div className="guide-powers">
              <p className="guide-lead">
                Draw a court card and choose <strong>Use power</strong> instead of keeping it.
              </p>
              <div className="guide-power-grid">
                <div className="guide-power-card">
                  <span className="guide-card-wrap" role="img" aria-label="Jack of Spades">
                    <PlayingCard card={{ suit: 'spades', rank: 11 }} occupied />
                  </span>
                  <div className="guide-power-title">
                    <Eye size={15} aria-hidden="true" />
                    <strong>Jack</strong>
                  </div>
                  <p>Peek 1 of your own cards privately.</p>
                </div>
                <div className="guide-power-card">
                  <span className="guide-card-wrap" role="img" aria-label="Queen of Diamonds">
                    <PlayingCard card={{ suit: 'diamonds', rank: 12 }} occupied />
                  </span>
                  <div className="guide-power-title">
                    <Sparkles size={15} aria-hidden="true" />
                    <strong>Queen</strong>
                  </div>
                  <p>Peek 1 opponent&apos;s card privately.</p>
                </div>
                <div className="guide-power-card">
                  <span className="guide-card-wrap" role="img" aria-label="King of Clubs">
                    <PlayingCard card={{ suit: 'clubs', rank: 13 }} occupied />
                  </span>
                  <div className="guide-power-title">
                    <Repeat2 size={15} aria-hidden="true" />
                    <strong>King</strong>
                  </div>
                  <p>Peek 1 opponent&apos;s card, then swap or skip.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'burst' && (
            <div className="guide-burst">
              <div className="guide-match-banner">
                <div className="guide-match-card">
                  <span className="guide-card-wrap guide-card-wrap--sm" role="img" aria-label="Seven of Hearts">
                    <PlayingCard card={{ suit: 'hearts', rank: 7 }} occupied />
                  </span>
                  <span>Discard</span>
                </div>
                <span className="guide-match-op" aria-hidden="true">+</span>
                <div className="guide-match-card">
                  <span className="guide-card-wrap guide-card-wrap--sm" role="img" aria-label="Seven of Clubs">
                    <PlayingCard card={{ suit: 'clubs', rank: 7 }} occupied />
                  </span>
                  <span>Hidden match</span>
                </div>
                <span className="guide-match-op" aria-hidden="true">=</span>
                <span className="guide-match-cta">
                  <Zap size={14} aria-hidden="true" />
                  Tap to Burst!
                </span>
              </div>

              <div className="guide-burst-grid">
                <div className="guide-burst-item guide-burst-item--good">
                  <Layers size={15} aria-hidden="true" />
                  <div>
                    <strong>Own-card burst</strong>
                    <span>Card removed immediately.</span>
                  </div>
                </div>
                <div className="guide-burst-item guide-burst-item--brass">
                  <Repeat2 size={15} aria-hidden="true" />
                  <div>
                    <strong>Opponent-card burst</strong>
                    <span>Requires transferring 1 of your cards.</span>
                  </div>
                </div>
                <div className="guide-burst-item guide-burst-item--warn">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <div>
                    <strong>Mismatch / late tap</strong>
                    <span>Adds +1 penalty card to your hand.</span>
                  </div>
                </div>
              </div>

              <div className="guide-kabbo-box">
                <Spade size={16} aria-hidden="true" />
                <div>
                  <strong>Calling Kabbo</strong>
                  <p>
                    Once per match on your turn (after the 1.5s pre-draw lock, or after your turn
                    action). Every other active player gets one final turn before hands reveal.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
