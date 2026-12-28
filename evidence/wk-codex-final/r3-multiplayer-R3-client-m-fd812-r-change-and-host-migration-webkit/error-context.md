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
- main [ref=e3]:
  - heading "Kabbo" [level=1] [ref=e4]
  - paragraph [ref=e5]: Private multiplayer card table
  - generic [ref=e6]:
    - text: Nickname
    - textbox "Nickname" [ref=e7]
  - button "Create room" [disabled] [ref=e9]
  - generic [ref=e10]:
    - textbox "Room code" [ref=e11]:
      - /placeholder: 6-char code
    - button "Join room" [disabled] [ref=e12]
  - alert [ref=e13]: "Disconnected: EXCLUDED_FROM_REMATCH"
```