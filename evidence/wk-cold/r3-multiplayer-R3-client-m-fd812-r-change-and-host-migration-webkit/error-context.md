# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: r3-multiplayer.spec.ts >> R3 client & multiplayer completion >> two consecutive matches with rematch roster change and host migration
- Location: tests\e2e\r3-multiplayer.spec.ts:63:3

# Error details

```
Test timeout of 90000ms exceeded.
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]: "Phase: FINAL_ROUND"
    - generic [ref=e6]: "Deck: 38"
    - generic [ref=e7]: "Top: 2♦"
    - generic [ref=e8]: "Turn: Charlie"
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
        - button "b99d6b5a-5280-4bad-b2bb-ba46d5d00aa6 slot 0" [ref=e19] [cursor=pointer]:
          - generic [ref=e20]: "0"
          - generic [aria-hidden] [ref=e21]: ■
        - button "b99d6b5a-5280-4bad-b2bb-ba46d5d00aa6 slot 1" [ref=e22] [cursor=pointer]:
          - generic [ref=e23]: "1"
          - generic [aria-hidden] [ref=e24]: ■
        - button "b99d6b5a-5280-4bad-b2bb-ba46d5d00aa6 slot 2" [ref=e25] [cursor=pointer]:
          - generic [ref=e26]: "2"
          - generic [aria-hidden] [ref=e27]: ■
        - button "b99d6b5a-5280-4bad-b2bb-ba46d5d00aa6 slot 3" [ref=e28] [cursor=pointer]:
          - generic [ref=e29]: "3"
          - generic [aria-hidden] [ref=e30]: ■
    - region "Bob (Online)" [ref=e31]:
      - generic [ref=e32]:
        - generic "Bob" [ref=e33]
        - 'generic "Status: Online" [ref=e34]': ●
      - generic [ref=e36]:
        - button "db8fa1b5-3b2b-46b6-beb6-404de8a03b75 slot 0" [ref=e37] [cursor=pointer]:
          - generic [ref=e38]: "0"
          - generic [aria-hidden] [ref=e39]: ■
        - button "db8fa1b5-3b2b-46b6-beb6-404de8a03b75 slot 1" [ref=e40] [cursor=pointer]:
          - generic [ref=e41]: "1"
          - generic [aria-hidden] [ref=e42]: ■
        - button "db8fa1b5-3b2b-46b6-beb6-404de8a03b75 slot 2" [ref=e43] [cursor=pointer]:
          - generic [ref=e44]: "2"
          - generic [aria-hidden] [ref=e45]: ■
        - button "db8fa1b5-3b2b-46b6-beb6-404de8a03b75 slot 3" [ref=e46] [cursor=pointer]:
          - generic [ref=e47]: "3"
          - generic [aria-hidden] [ref=e48]: ■
    - region "Charlie (Online)" [ref=e49]:
      - generic [ref=e50]:
        - generic "Charlie" [ref=e51]
        - 'generic "Status: Online" [ref=e52]': ●
      - generic [ref=e54]:
        - button "dfc15e40-dcc9-495d-ae0c-4e7967e90398 slot 0" [ref=e55] [cursor=pointer]:
          - generic [ref=e56]: "0"
          - generic [aria-hidden] [ref=e57]: ■
        - button "dfc15e40-dcc9-495d-ae0c-4e7967e90398 slot 1" [ref=e58] [cursor=pointer]:
          - generic [ref=e59]: "1"
          - generic [aria-hidden] [ref=e60]: ■
        - button "dfc15e40-dcc9-495d-ae0c-4e7967e90398 slot 2" [ref=e61] [cursor=pointer]:
          - generic [ref=e62]: "2"
          - generic [aria-hidden] [ref=e63]: ■
        - button "dfc15e40-dcc9-495d-ae0c-4e7967e90398 slot 3" [ref=e64] [cursor=pointer]:
          - generic [ref=e65]: "3"
          - generic [aria-hidden] [ref=e66]: ■
```