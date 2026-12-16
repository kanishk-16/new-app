# Stealth Screen-Overlay AI Assistant

Non-activating, content-protected Electron overlay for answering on-screen MCQ, coding, and written questions without stealing browser focus.

## Setup

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `config.example.json` to `config.json` and replace the placeholder API keys (`PASTE_GEMINI_KEY`, etc.) with your own keys before the first capture:
   ```powershell
   Copy-Item config.example.json config.json
   ```
   > **Note:** `config.json` is gitignored so your API keys are never committed. Any fallback entry whose `apiKey` still starts with `PASTE_` is automatically skipped.

## How to Run

### Standard (attached to terminal)
```powershell
npm start
```
Press `Ctrl+C` in the terminal to quit and unregister all shortcuts.

### Background (stays running if you close PowerShell / your IDE)
```powershell
npm run start:bg
```
To stop the background process later:
```powershell
Stop-Process -Name electron
```

> **Tip:** Start the app **before** opening a full-screen browser assessment. It starts as a small `32×32` dot at the top-center of the screen.

## Hotkeys (keep **NumLock ON**)

| Shortcut | Action |
| --- | --- |
| `Numpad 0` | Instant full-screen capture of display under cursor and solve immediately (includes any queued screenshots) |
| `Numpad .` | Capture display under cursor, open 45% dimmed region selector, drag to crop, and solve (includes any queued screenshots) |
| `Numpad +` | Queue a full-screen screenshot (up to 3) for multi-part questions without sending yet |
| `Numpad -` | Send all queued screenshots now, or re-send the last capture batch using the current mode |
| `Numpad 1` | Switch mode to `mcq` |
| `Numpad 2` | Switch mode to `code` |
| `Numpad 3` | Switch mode to `answer` (auto-follows any word/length limit in the screenshot, natural human-like prose) |
| `Numpad 4` | Switch mode to `interview` |
| `Numpad 5` | **Interview Mode Start / Stop Listening** — captures system loopback audio (works with headphones), transcribes via Groq Whisper, and streams a resume-aware answer |
| `Numpad 6` | Cancel active interview recording without sending |
| `Numpad *` | Hide / show the overlay window |
| `Numpad /` | Toggle mouse pass-through (`PASS` ↔ `CLICK`) so you can drag/click the dot, click **Copy** / **Clear** / **−**, or scroll |

### Multi-Screenshot Queue (for long / 2–3 part questions)
- Press `Numpad +` to queue the current screen (up to 3 screenshots). The collapsed dot shows the queued count (`1`, `2`, `3`) and the card header shows `Q: <n>`.
- Scroll to the next part and either press `Numpad 0` / `Numpad .` to capture the final part and send everything together, or press `Numpad +` again and then `Numpad -` to send the queue.
- Pressing `Numpad -` after a batch completes re-runs all screenshots from that batch in the currently selected mode.

### Dot & Card Controls (when `CLICK` mode is active via `Numpad /`)
- **Drag the dot** to reposition it anywhere on screen.
- **Click the dot** to expand the `800×320` answer card.
- **Click `−`** in the card header to collapse back to the dot.
- **Click `Copy` / `Clear`** to copy the answer (code fences stripped in `code` mode) or clear the card and any queued screenshots.

## Configuration (`config.json`)

| Field | Description | Default |
| --- | --- | --- |
| `apiBase` | OpenAI-compatible base URL (Gemini, Groq, OpenRouter, or `http://localhost:11434/v1`) | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `model` | Vision-capable model ID | `gemini-3-flash-preview` |
| `reasoningEffort` | Optional reasoning depth (`minimal`, `low`, `medium`, `high`) to reduce latency | `minimal` |
| `apiKey` | Bearer token for the primary endpoint (**must be set before first capture**) | `PASTE_GEMINI_KEY` |
| `maxWidth` | Maximum width in pixels for captured screenshots before upload | `1600` |
| `autoCopy` | Automatically copy completed response to clipboard (strips code fences in `code` mode) | `true` |
| `fallbacks` | Optional ordered array of fallback `{ apiBase, model, apiKey }` objects | Groq + OpenRouter |

## Manual Verification Script

1. **Focus retention**: Open a browser, click inside any text input so the blinking caret is visible. Start the app (`npm run start:bg`), press `Numpad .`, drag a region (or press `Numpad 0`), and wait for the response. Confirm the blinking caret in the browser never leaves the input field.
2. **Taskbar & Alt-Tab absence**: Confirm no icon appears in the Windows taskbar and the overlay does not appear in `Alt+Tab`.
3. **Content protection**: Start a screen recording (e.g. OBS Display Capture or Windows Snipping Tool recording) or a screen share. Confirm neither the dot, the answer card, nor the region selector appears in the recording.
4. **Cancel & timeout**: Press `Numpad .` and right-click — confirm the selector closes immediately. Press `Numpad .` again and wait 30 seconds without dragging — confirm the selector auto-closes.
5. **Code copy & mouse pass-through**: Press `Numpad 2` (`code` mode), press `Numpad -` to re-run the last crop, and paste into a text editor. Confirm raw code is pasted with no ```` ``` ```` fences. Press `Numpad /` to toggle mouse pass-through off, test **Copy** / **Clear** / **−** / dot drag, then press `Numpad /` again to re-enable pass-through.
6. **Clean exit**: Run `Stop-Process -Name electron` (or `Ctrl+C` if started with `npm start`) and confirm the Numpad hotkeys are no longer registered.
