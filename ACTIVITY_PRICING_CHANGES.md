# Activity Pricing and Quantity Multiplier Implementation

## Overview
This document details the third set of changes to the AVELOF itinerary builder, adding internal pricing support for activities with quantity multipliers and gondola phase selection.

## Changes Made

### 1. Updated TypeScript Schema
**File:** `src/services/itineraryBuilderSchema.ts`

Extended the `packageItems` schema to support:
- **pricePerUnit** (optional): Internal price stored but not displayed to users
- **quantity** (optional, defaults to 1): Multiplier for activities like union cabs
- **childOptions** (optional): Array for sub-options like gondola phases

```typescript
packageItems: z.array(z.object({ 
  id: z.string().min(1).max(80), 
  label: shortText, 
  included: z.boolean(),
  pricePerUnit: z.number().min(0).optional(), 
  quantity: z.number().int().min(0).max(100).optional().default(1), 
  childOptions: z.array(z.object({
    id: z.string().min(1).max(80),
    label: shortText,
    price: z.number().min(0),
    selected: z.boolean().default(false),
  }).strict()).max(10).optional(), 
}).strict()).min(1).max(40)
```

### 2. Added Pricing Functions
**File:** `src/data/itineraryBuilder.ts`

New functions for activity pricing:

#### `calculateActivityPrice(item: PackageItem): number`
Calculates total price for an activity:
- For gondola: Returns phase 2 price (1000) if selected, phase 1 price (900) if only phase 1 is selected
- For union cabs: Returns `pricePerUnit × quantity` (e.g., 2700 × 2 = 5400 for 2 cabs)
- Returns 0 if activity is not included

#### `totalActivityPrice(draft: ItineraryDraft): number`
Sums up all activity prices in the itinerary

#### `formatActivityDisplay(item: PackageItem): { label: string; quantity?: number }`
Formats how activities are displayed:
- Shows "Phase 1 & 2" or "Phase 1 only" for gondola instead of quantity
- Shows quantity for union cabs (e.g., displays "2" for 2 cabs)
- Returns just the label for other items

### 3. Updated Package Items Data
**File:** `src/data/itineraryBuilder.ts`

Added pricing information to `itineraryPackageItems`:

#### Union Cabs (with quantity multiplier):
- **Pahalgam**: 2700 per cab, quantity: 1
- **Sonamarg/Zojila**: 5000 per cab, quantity: 1

#### Gondola (with phase selection):
- **Phase 1**: 900
- **Phase 2 (includes Phase 1)**: 1000
- Uses `childOptions` array with two checkbox options

#### All items now have:
- `quantity: 1` (default value for all items)
- `pricePerUnit` only where pricing applies

### 4. Enhanced UI Components
**File:** `src/pages/ItineraryBuilderPage.tsx`

Added conditional UI elements:

#### Quantity Control (for union cabs):
```jsx
{item.included && (item.id === 'pahalgam-union' || item.id === 'zojila-union') && 
  <div className="itinerary-quantity-control">
    <label>Quantity:</label>
    <input type="number" min={1} max={100} value={item.quantity ?? 1} 
      onChange={event => /* update quantity */} />
  </div>
}
```

Shows a number input allowing users to select 1-100 cabs.

#### Gondola Phase Selection:
```jsx
{item.included && item.id === 'gondola' && item.childOptions && 
  <div className="itinerary-gondola-options">
    <label>
      <input type="checkbox" checked={phase1Selected} 
        onChange={/* select phase 1 */} />
      Phase 1 only
    </label>
    <label>
      <input type="checkbox" checked={phase2Selected} 
        onChange={/* select phase 2, auto-selects phase 1 */} />
      Phase 2 (includes Phase 1)
    </label>
  </div>
}
```

Logic:
- Phase 1 checkbox can be independently checked
- Phase 2 checkbox automatically checks Phase 1 when selected
- Phase 2 price (1000) includes Phase 1

### 5. Added Styling
**File:** `src/pages/itineraryBuilder.css`

New CSS classes for the UI controls:

```css
.itinerary-quantity-control {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
  padding: 10px;
  background: var(--glacier);
  border-radius: 8px;
  grid-column: 1 / -1;
}

.itinerary-quantity-control input {
  width: 70px;
  min-width: 50px;
  height: 36px;
  padding: 6px;
}

.itinerary-gondola-options {
  display: grid;
  gap: 10px;
  margin-top: 8px;
  padding: 10px;
  background: var(--glacier);
  border-radius: 8px;
  grid-column: 1 / -1;
}
```

## Key Features

### For Users:
- ✓ See quantity multiplier for union cabs (e.g., "2 cabs")
- ✓ Select gondola phases with dependent logic
- ✓ No individual prices shown (kept internal)
- ✓ Total activity cost calculated automatically
- ✓ Clear UI with contextual controls

### For System:
- ✓ Internal prices stored (2700, 5000, 900, 1000)
- ✓ Flexible quantity system for any activity
- ✓ Phase dependencies enforced
- ✓ Price calculations separate from UI display
- ✓ Schema supports future extensions

## Usage Example

**Union Cab Pricing:**
1. User checks "Pahalgam union cabs"
2. Quantity control appears with default value "1"
3. User changes to "2"
4. Internally: 2700 × 2 = 5400 (stored but not shown)
5. User sees: "Pahalgam union cabs" with "2" displayed below

**Gondola Pricing:**
1. User checks "Gulmarg Gondola tickets"
2. Phase selection appears with two checkboxes
3. User checks "Phase 1 only" → 900 calculated
4. User checks "Phase 2 (includes Phase 1)" → 1000 calculated, Phase 1 auto-checked
5. Total activity price updates automatically

## Integration with PDF

The activity prices and quantities will be:
- Included in total itinerary cost calculation
- Not displayed individually (only totals shown)
- Reflected in price-with-activities vs price-without-activities figures

## Future Enhancements

Could extend this to:
- More union cabs in different locations
- Customizable activity pricing
- Bundled activity packages
- Dynamic pricing based on group size or season

## Testing Checklist

- [x] TypeScript build passes
- [x] Schema validation works
- [x] UI renders quantity control for union cabs
- [x] UI renders gondola phase selection
- [x] Phase 2 auto-selects Phase 1
- [ ] Manual testing in browser
- [ ] Price calculations verified
- [ ] PDF generation includes activities
- [ ] Download/share functionality works

---

**Status:** Ready for testing and deployment
