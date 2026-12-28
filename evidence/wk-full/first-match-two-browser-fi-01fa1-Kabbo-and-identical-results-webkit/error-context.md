# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-match.spec.ts >> two-browser first match: create, join, peek, exchange, discard, call Kabbo, and identical results
- Location: tests\e2e\first-match.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]: "Phase: FINAL_ROUND"
    - generic [ref=e6]: "Deck: 41"
    - generic [ref=e7]: "Top: 6♥"
    - generic [ref=e8]: "Turn: Bob"
    - generic [ref=e9]: KABBO!
    - generic [ref=e10]: "Burst: Open"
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
        - button "398069cd-8519-41f4-8496-4f267bf7a021 slot 0" [ref=e19] [cursor=pointer]:
          - generic [ref=e20]: "0"
          - generic [aria-hidden] [ref=e21]: ■
        - button "398069cd-8519-41f4-8496-4f267bf7a021 slot 1" [ref=e22] [cursor=pointer]:
          - generic [ref=e23]: "1"
          - generic [aria-hidden] [ref=e24]: ■
        - button "398069cd-8519-41f4-8496-4f267bf7a021 slot 2" [ref=e25] [cursor=pointer]:
          - generic [ref=e26]: "2"
          - generic [aria-hidden] [ref=e27]: ■
        - button "398069cd-8519-41f4-8496-4f267bf7a021 slot 3" [ref=e28] [cursor=pointer]:
          - generic [ref=e29]: "3"
          - generic [aria-hidden] [ref=e30]: ■
    - region "Bob (Online)" [ref=e31]:
      - generic [ref=e32]:
        - generic "Bob" [ref=e33]
        - 'generic "Status: Online" [ref=e34]': ●
      - generic [ref=e36]:
        - button "9f707969-e0ca-4738-8278-6a1b56af71f9 slot 0" [ref=e37] [cursor=pointer]:
          - generic [ref=e38]: "0"
          - generic [aria-hidden] [ref=e39]: ■
        - button "9f707969-e0ca-4738-8278-6a1b56af71f9 slot 1" [ref=e40] [cursor=pointer]:
          - generic [ref=e41]: "1"
          - generic [aria-hidden] [ref=e42]: ■
        - button "9f707969-e0ca-4738-8278-6a1b56af71f9 slot 2" [ref=e43] [cursor=pointer]:
          - generic [ref=e44]: "2"
          - generic [aria-hidden] [ref=e45]: ■
        - button "9f707969-e0ca-4738-8278-6a1b56af71f9 slot 3" [ref=e46] [cursor=pointer]:
          - generic [ref=e47]: "3"
          - generic [aria-hidden] [ref=e48]: ■
```