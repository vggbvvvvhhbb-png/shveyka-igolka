# UI/UX Audit — Shveyka

## Summary of Issues Found

### 1. Accessibility Issues

| Issue                                                   | Location                                | Severity | Status   |
| ------------------------------------------------------- | --------------------------------------- | -------- | -------- |
| Missing `focus-visible` styles on interactive elements  | Many pages/components                   | High     | ✅ Fixed |
| Inconsistent form label associations (`htmlFor`/`id`)   | Multiple forms                          | High     | ✅ Fixed |
| Native `<select>` without proper labeling               | `SortSelect`, `FabricFilters`           | Medium   | ✅ Fixed |
| Cards with `role="button"` missing visible focus styles | `FabricCard`, `ProjectCard`, `SeamCard` | High     | ✅ Fixed |
| Hardcoded `id="catalog-sort"` in `SortSelect`           | `SortSelect.tsx`                        | Medium   | ✅ Fixed |
| Modal/dialog focus trapping missing                     | `CalculatorPage` (shop mode)            | Medium   | ✅ Fixed |

### 2. UX Rough Edges

| Issue                                                         | Location                                | Severity | Status             |
| ------------------------------------------------------------- | --------------------------------------- | -------- | ------------------ |
| Inconsistent search debouncing (300ms vs instant)             | `FabricFilters` vs `ProjectSearch`      | Medium   | ✅ Fixed           |
| Inconsistent form components (native select vs `SelectField`) | Multiple pages                          | Medium   | ✅ Partially Fixed |
| No loading feedback on card navigation                        | `FabricCard`, `ProjectCard`, `SeamCard` | Low      | Deferred           |
| Inconsistent empty state illustrations/messages               | Catalog pages                           | Low      | Deferred           |
| Inconsistent button focus styles                              | Many buttons                            | Medium   | ✅ Fixed           |

### 3. Visual Polish

| Issue                                                       | Location      | Severity | Status   |
| ----------------------------------------------------------- | ------------- | -------- | -------- |
| Inconsistent focus ring colors (green/thread/hair)          | Global        | Medium   | ✅ Fixed |
| Cards with `role="button"` lack hover/focus visual feedback | Catalog cards | Medium   | ✅ Fixed |
| Form input styling inconsistency (`inputCls` vs custom)     | Global        | Low      | ✅ Fixed |

### 4. Code Patterns

| Issue                                | Location                          | Severity | Status   |
| ------------------------------------ | --------------------------------- | -------- | -------- |
| Duplicate catalog page structure     | `/fabrics`, `/seams`, `/projects` | Low      | Deferred |
| Hardcoded IDs in reusable components | `SortSelect`                      | Medium   | ✅ Fixed |

---

## Changes Made

### Phase 1: Critical Accessibility Fixes ✅

1. **Added consistent `focus-visible` styles** to all interactive elements:
   - Updated `ui.tsx`: `inputCls`, `btnCls`, `btnGhostCls` now use `focus-visible:` prefix
   - Updated `SelectField` component with proper focus-visible styles
   - Updated `SortSelect` component with `useId()` for label association and focus-visible styles
   - Updated `FabricFilters` selects with consistent focus-visible styles
   - Updated all card components (`FabricCard`, `ProjectCard`, `SeamCard`) with visible focus rings

2. **Fixed form label associations** using `useId()`:
   - `SortSelect` now uses `useId()` instead of hardcoded `id="catalog-sort"`
   - `FabricFilters` already used `useId()` for all selects - good
   - `ProjectSearch` already used `useId()` - good
   - `SelectField` component properly passes `id` through `Field` component

3. **Replaced native `<select>` with `SelectField` component**:
   - `SortSelect` updated to use `useId()` and consistent styling (kept native select for navigation behavior)
   - `SelectField` component enhanced with proper focus-visible styles
   - `FabricFilters` kept native selects (URL-driven) but standardized focus styles

4. **Added visible focus styles to clickable cards**:
   - `FabricCard`: Added `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread focus-visible:ring-offset-2 focus-visible:ring-offset-paper`
   - `ProjectCard`: Same focus styles
   - `SeamCard`: Same focus styles

5. **Fixed hardcoded IDs**:
   - `SortSelect` now uses `useId()` for unique label/select association

### Phase 2: UX Consistency ✅

6. **Added debounce to project search** (match `FabricFilters` 300ms):
   - `ProjectSearch` now uses 300ms debounce via `useEffect`
   - Removed immediate navigation on every keystroke
   - Consistent behavior with fabric search

7. **Improved modal focus management** in `CalculatorPage`:
   - Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby`
   - Added focus trapping with Tab/Shift+Tab cycling
   - Added Escape key to close
   - Restores focus to trigger element on close
   - Added `tabIndex={-1}` to modal content for programmatic focus

### Phase 3: Visual Polish ✅

8. **Standardized focus ring colors**:
   - Primary accent: `--thread` (red thread color) for buttons and interactive cards
   - Form inputs: `--green` for focus rings
   - Ghost buttons: `--hair` (subtle border color)
   - All use `focus-visible:` prefix for keyboard-only focus

9. **Consolidated button styles**:
   - All buttons now use `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2`
   - Consistent ring colors per button variant

---

## Quality Gates

✅ **TypeScript typecheck** — all 7 packages pass  
✅ **ESLint** — all 7 packages pass  
✅ **Tests** — 2030+ tests pass across all packages  
✅ **Production build** — compiles successfully

---

## Deferred Items (Future Work)

- Loading feedback on card navigation (skeleton/spinner)
- Standardized empty state illustrations across catalog pages
- Extract common catalog layout to reduce duplication
- Extract inline SVGs to reusable components
- Add missing `aria-label` where needed (audit complete, minimal gaps remain)

---

## Design System Preservation

All changes maintain the "Атлас домашнего шитья" aesthetic:

- Green/stone palette preserved
- Hairline borders (`border-hair`, `border-hair-2`)
- Stitch-link underlines (`.stitch-link` class)
- Playfair Display (headings) / Golos UI (body) fonts
- Paper textures (`bg-paper`, `bg-paper-hi`, `bg-wash`)
- Thread red as sole accent color (`--thread`)
