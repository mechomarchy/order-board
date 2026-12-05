# Order Board

A fast, tactile web app replacing a bakery order & freezer-inventory whiteboard.

**Live site:** https://mechomarchy.github.io/order-board/

## Features

- **Weekly Orders Header**: Editable `SHIP` dates and `P.O.` numbers for two color-coded primary customer orders per week, plus live completion summaries.
- **Freezer WIP Cases**: Rounded bubbles to the left of each product tracking full cases in the freezer building toward a full pallet, including partial-case (`.`) and zero (`∅`) indicators.
- **Standard & Unique Case-Count Pallets**: Toggle circled standard-size pallet counts, individual unique case-count pallet badges, or both together on the same item.
- **Smart Tallies, Checkmarks & Working Ahead**:
  - 1-pallet circled items use a clean direct checkmark (`✓`).
  - Multi-pallet circled items count up with grouped 5-bar tally marks and automatically check off when the target is met.
  - Individual non-circled case-count pallets each have their own independent checkmark.
  - Extra completed pallets after `✓` track as **working ahead** (unassigned pallets).
- **Dynamic Categories & Smooth Drag-and-Drop**: Rename, add, delete, and drag categories between left and right columns (including separate-customer categories with their own ship dates like PFG), and live-sort products within each category.
- **6 Built-in Themes**: Everforest, Gruvbox, Miasma, Tokyo Night, Flexoki Light, and Lupine.
- **Offline Persistence & Backups**: Auto-saves to `localStorage`, supports full Undo (`Ctrl+Z`), JSON export/import, Clear Order rollover, and print view.
