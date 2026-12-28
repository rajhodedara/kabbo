# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: taps.spec.ts >> direct-tap burst attempt shows explicit opportunity status and safe ack feedback
- Location: tests\e2e\taps.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]: "Phase: PLAYING"
    - generic [ref=e6]: "Deck: 42"
    - generic [ref=e7]: "Top: Q♥"
    - generic [ref=e8]: "Turn: Bob"
    - generic [ref=e9]: "Burst: Open"
    - button "Leave room" [ref=e10] [cursor=pointer]
  - region "Kabbo circular game table" [ref=e11]:
    - generic:
      - generic "Draw pile":
        - generic: DRAW
        - generic: "32"
      - generic "Discard pile":
        - generic: DISC
        - generic: K♠
    - region "Alice (Online)" [ref=e12]:
      - generic [ref=e13]:
        - generic "Alice" [ref=e14]
        - 'generic "Status: Online" [ref=e15]': ●
      - generic [ref=e17]:
        - button "cac0ce75-a844-4fe1-99ac-51a30cd27c46 slot 0" [ref=e18] [cursor=pointer]:
          - generic [ref=e19]: "0"
          - generic [aria-hidden] [ref=e20]: ■
        - button "cac0ce75-a844-4fe1-99ac-51a30cd27c46 slot 1" [ref=e21] [cursor=pointer]:
          - generic [ref=e22]: "1"
          - generic [aria-hidden] [ref=e23]: ■
        - button "cac0ce75-a844-4fe1-99ac-51a30cd27c46 slot 2" [ref=e24] [cursor=pointer]:
          - generic [ref=e25]: "2"
          - generic [aria-hidden] [ref=e26]: ■
        - button "cac0ce75-a844-4fe1-99ac-51a30cd27c46 slot 3" [ref=e27] [cursor=pointer]:
          - generic [ref=e28]: "3"
          - generic [aria-hidden] [ref=e29]: ■
    - region "Bob (Online)" [ref=e30]:
      - generic [ref=e31]:
        - generic "Bob" [ref=e32]
        - 'generic "Status: Online" [ref=e33]': ●
      - generic [ref=e34]:
        - generic [ref=e35]:
          - button "ee658f99-2dc7-4d61-99d7-493621b67db5 slot 0" [ref=e36] [cursor=pointer]:
            - generic [ref=e37]: "0"
            - generic [aria-hidden] [ref=e38]: ■
          - button "ee658f99-2dc7-4d61-99d7-493621b67db5 slot 1" [ref=e39] [cursor=pointer]:
            - generic [ref=e40]: "1"
            - generic [aria-hidden] [ref=e41]: ■
          - button "ee658f99-2dc7-4d61-99d7-493621b67db5 slot 2" [ref=e42] [cursor=pointer]:
            - generic [ref=e43]: "2"
            - generic [aria-hidden] [ref=e44]: ■
          - button "ee658f99-2dc7-4d61-99d7-493621b67db5 slot 3" [ref=e45] [cursor=pointer]:
            - generic [ref=e46]: "3"
            - generic [aria-hidden] [ref=e47]: ■
        - region "ee658f99-2dc7-4d61-99d7-493621b67db5 penalty cards (1)" [ref=e48]:
          - button "ee658f99-2dc7-4d61-99d7-493621b67db5 slot 4 penalty" [ref=e49] [cursor=pointer]:
            - generic [ref=e50]: "4"
            - generic [aria-hidden] [ref=e51]: ■
```