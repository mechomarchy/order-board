# Order Board

A fast, tactile PWA replacing a bakery order & freezer-inventory whiteboard.

**Live site:** https://mechomarchy.github.io/order-board/

## Features

- **Unified Single-Row Top Bar**: Quick `All` / `Open` view filters, inline editable `SHIP` dates & `P.O.` numbers for `WED` (orange), `THURS` (green), and `PFG` (blue), plus safe per-order Clear with confirmation and Undo.
- **Freezer WIP Cases**: Rounded magenta bubbles to the left of each product tracking full cases in the freezer building toward a full pallet, including partial-case (`.`) and zero (`0`) indicators.
- **Standard & Unique Case-Count Pallets**: Toggle circled standard-size pallet counts, individual unique case-count pallet badges, or both together on the same item.
- **Smart Tallies, Checkmarks & Working Ahead**:
  - 1-pallet circled items use a direct checkmark (`✓`) toggle.
  - Multi-pallet circled items count up with grouped 5-bar tally marks, automatically check off when the target is met, and roll extra completed pallets into **working ahead**.
  - Individual non-circled case-count pallets each have their own independent checkmark.
- **Dynamic Categories & Smooth Drag-and-Drop**: Rename, add, delete, and drag categories between left and right columns (including separate-customer categories with their own ship dates like PFG), and live-sort products within each category.
- **Live Multi-Device Sync & Read-Only Mode**: Real-time sync across desktop and mobile via Firebase Realtime Database (`fetch` + SSE). New devices open in clean **View** (read-only) mode by default and unlock editing per device with a synced PIN.
- **Installable Offline PWA**: Auto-saves locally, supports `Ctrl+Z` / toast Undo, works offline via service worker, and prints cleanly.
