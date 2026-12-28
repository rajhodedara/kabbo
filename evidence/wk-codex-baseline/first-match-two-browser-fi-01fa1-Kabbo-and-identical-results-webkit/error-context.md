# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-match.spec.ts >> two-browser first match: create, join, peek, exchange, discard, call Kabbo, and identical results
- Location: tests\e2e\first-match.spec.ts:3:1

# Error details

```
Test timeout of 60000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]: "Phase: PLAYING"
    - generic [ref=e6]: "Deck: 44"
    - generic [ref=e7]: "Top: None"
    - generic [ref=e8]: "Turn: Alice"
    - button "Draw" [ref=e9] [cursor=pointer]
    - button "Call Kabbo" [ref=e10] [cursor=pointer]
    - button "Leave room" [ref=e11] [cursor=pointer]
  - region "Kabbo circular game table" [ref=e12]:
    - generic:
      - generic "Draw pile":
        - generic: DRAW
        - generic: "32"
      - generic "Discard pile":
        - generic: DISC
        - generic: K♠
    - region "Alice (Online)" [ref=e13]:
      - generic [ref=e14]:
        - generic "Alice" [ref=e15]
        - 'generic "Status: Online" [ref=e16]': ●
      - generic [ref=e18]:
        - button "c1746309-33eb-4089-aa8e-a6e88977cd5a slot 0" [ref=e19] [cursor=pointer]:
          - generic [ref=e20]: "0"
          - generic [aria-hidden] [ref=e21]: ■
        - button "c1746309-33eb-4089-aa8e-a6e88977cd5a slot 1" [ref=e22] [cursor=pointer]:
          - generic [ref=e23]: "1"
          - generic [aria-hidden] [ref=e24]: ■
        - button "c1746309-33eb-4089-aa8e-a6e88977cd5a slot 2" [ref=e25] [cursor=pointer]:
          - generic [ref=e26]: "2"
          - generic [aria-hidden] [ref=e27]: ■
        - button "c1746309-33eb-4089-aa8e-a6e88977cd5a slot 3" [ref=e28] [cursor=pointer]:
          - generic [ref=e29]: "3"
          - generic [aria-hidden] [ref=e30]: ■
    - region "Bob (Online)" [ref=e31]:
      - generic [ref=e32]:
        - generic "Bob" [ref=e33]
        - 'generic "Status: Online" [ref=e34]': ●
      - generic [ref=e36]:
        - button "5f6ebe92-f371-4fcd-8f5b-edf0def15843 slot 0" [ref=e37] [cursor=pointer]:
          - generic [ref=e38]: "0"
          - generic [aria-hidden] [ref=e39]: ■
        - button "5f6ebe92-f371-4fcd-8f5b-edf0def15843 slot 1" [ref=e40] [cursor=pointer]:
          - generic [ref=e41]: "1"
          - generic [aria-hidden] [ref=e42]: ■
        - button "5f6ebe92-f371-4fcd-8f5b-edf0def15843 slot 2" [ref=e43] [cursor=pointer]:
          - generic [ref=e44]: "2"
          - generic [aria-hidden] [ref=e45]: ■
        - button "5f6ebe92-f371-4fcd-8f5b-edf0def15843 slot 3" [ref=e46] [cursor=pointer]:
          - generic [ref=e47]: "3"
          - generic [aria-hidden] [ref=e48]: ■
```