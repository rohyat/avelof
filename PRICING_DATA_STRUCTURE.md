# Activity Pricing Data Structure

## Package Items with Pricing

```
itineraryPackageItems = [
  
  // ===== PRE-SELECTED BY DEFAULT (8 items) =====
  
  {
    id: 'accommodation',
    label: 'Hotel stays',
    included: true,
    quantity: 1
  },
  
  {
    id: 'breakfast',
    label: 'Breakfast',
    included: true,
    quantity: 1
  },
  
  {
    id: 'dinner',
    label: 'Dinner',
    included: true,
    quantity: 1
  },
  
  {
    id: 'private-cab',
    label: 'Private vehicle throughout the trip',
    included: true,
    quantity: 1
  },
  
  {
    id: 'pickup-drop',
    label: 'Arrival pickup and departure drop',
    included: true,
    quantity: 1
  },
  
  {
    id: 'sightseeing',
    label: 'Transfers and sightseeing as per itinerary',
    included: true,
    quantity: 1
  },
  
  {
    id: 'tolls',
    label: 'Toll taxes',
    included: true,
    quantity: 1
  },
  
  {
    id: 'shikara',
    label: 'Complementary one-hour Shikara ride',
    included: true,
    quantity: 1
  },
  
  // ===== NOT SELECTED BY DEFAULT (8 items) =====
  
  {
    id: 'pahalgam-union',
    label: 'Pahalgam union cabs for Aru Valley, Betaab Valley and Chandanwari',
    included: false,
    pricePerUnit: 2700,        // ₹2,700 per cab
    quantity: 1                // Can be multiplied (1, 2, 3, etc.)
    // UI: Shows quantity input when included
    // Display: "Pahalgam union cabs" with quantity below (e.g., "2")
    // Price: Hidden from user, stored internally
    // Calculation: 2700 × quantity
  },
  
  {
    id: 'chain-vehicle',
    label: 'Changed vehicles in Gulmarg during bad weather',
    included: false,
    quantity: 1
    // No pricing - simple inclusion/exclusion
  },
  
  {
    id: 'zojila-union',
    label: 'Sonamarg union cabs for Zojila Pass',
    included: false,
    pricePerUnit: 5000,        // ₹5,000 per cab
    quantity: 1                // Can be multiplied
    // UI: Shows quantity input when included
    // Display: "Sonamarg union cabs" with quantity below
    // Price: Hidden from user, stored internally
    // Calculation: 5000 × quantity
  },
  
  {
    id: 'gondola',
    label: 'Gulmarg Gondola tickets',
    included: false,
    pricePerUnit: 900,         // Base price (Phase 1)
    quantity: 1,
    childOptions: [
      {
        id: 'gondola-phase1',
        label: 'Phase 1',
        price: 900,            // ₹900 for Phase 1 only
        selected: false
      },
      {
        id: 'gondola-phase2',
        label: 'Phase 2 (includes Phase 1)',
        price: 1000,           // ₹1,000 for Phase 1 + Phase 2
        selected: false
      }
    ]
    // UI: Shows two checkboxes when included
    // Logic: Selecting Phase 2 auto-selects Phase 1
    // Display: "Phase 1 & 2" or "Phase 1 only"
    // Price: Hidden from user, stored internally
    // Calculation: 900 (phase 1) or 1000 (phase 1+2)
  },
  
  {
    id: 'optional-activities',
    label: 'Optional activities in Sonamarg, Gulmarg and Pahalgam',
    included: false,
    quantity: 1
    // No pricing - simple inclusion/exclusion
    // Consolidated from 3 separate items into 1
  },
  
  {
    id: 'winter-clothing',
    label: 'Winter boots, jackets and sweaters',
    included: false,
    quantity: 1
  },
  
  {
    id: 'lunch',
    label: 'Lunch',
    included: false,
    quantity: 1
  },
  
  {
    id: 'flights',
    label: 'Flights and travel insurance',
    included: false,
    quantity: 1
  }
]
```

## Price Calculation Examples

### Example 1: 2 Pahalgam Union Cabs
```
Activity: Pahalgam union cabs
User Selection: quantity = 2
Internal Calculation: 2700 × 2 = 5,400
User Sees: "Pahalgam union cabs" with "2" indicator
Price Shown: NOT shown individually
Total: 5,400 added to total activity cost
```

### Example 2: Gondola Phase 2
```
Activity: Gulmarg Gondola tickets
User Selection: Phase 2 checkbox (auto-selects Phase 1)
Internal Calculation: 1000 (includes both phases)
User Sees: "Phase 2 (includes Phase 1)" checked
Phase 1: Automatically checked (linked)
Price Shown: NOT shown individually
Total: 1,000 added to total activity cost
```

### Example 3: Mixed Activities
```
Selection:
  - Pahalgam union cabs: 2 × ₹2,700 = ₹5,400
  - Gondola Phase 2: 1 × ₹1,000 = ₹1,000
  - Optional activities: (no price)
  - Lunch: (no price)

Total Activity Cost: ₹6,400 (calculated internally)
Shown to User:
  - "Pahalgam union cabs (2)"
  - "Gondola Phase 2"
  - "Optional activities"
  - "Lunch"
  
Price Display:
  - Base price (without activities): ₹X
  - Price with activities: ₹(X + 6,400)
```

## UI Display Logic

### Union Cabs (Quantity Control)
```
When included:
┌─────────────────────────────────┐
│ ☑ Pahalgam union cabs...        │
│                                 │
│ Quantity: [2]                   │
└─────────────────────────────────┘

Visible to user: Quantity number
Hidden from user: Individual price (₹2,700), total (₹5,400)
```

### Gondola (Phase Selection)
```
When included:
┌─────────────────────────────────┐
│ ☑ Gulmarg Gondola tickets       │
│                                 │
│ ☐ Phase 1                       │
│ ☑ Phase 2 (includes Phase 1)    │
│   ☑ Phase 1 (auto-checked)      │
└─────────────────────────────────┘

Visible to user: Phase selection info
Hidden from user: Individual prices (₹900, ₹1,000)
Automatic: Phase 1 linked to Phase 2
```

## Functions

### calculateActivityPrice(item)
```typescript
Input: PackageItem object
Output: number (total price)

Logic:
  - If not included: return 0
  - If gondola with phases:
    - If Phase 2 selected: return 1000
    - If Phase 1 selected: return 900
    - Otherwise: return 0
  - If has pricePerUnit:
    - return pricePerUnit × (quantity || 1)
  - Otherwise: return 0
```

### totalActivityPrice(draft)
```typescript
Input: ItineraryDraft
Output: number (sum of all activity prices)

Logic:
  - Sum calculateActivityPrice() for all packageItems
  - Returns total internal cost
```

### formatActivityDisplay(item)
```typescript
Input: PackageItem object
Output: { label: string; quantity?: number }

Logic:
  - If gondola with phases:
    - If Phase 2: "Phase 1 & 2"
    - If Phase 1: "Phase 1 only"
  - If union cabs with quantity > 1:
    - Return { label, quantity }
  - Otherwise:
    - Return { label }
```

## Schema Validation

✓ All items must have unique IDs
✓ quantity must be 1-100 (or optional, defaults to 1)
✓ pricePerUnit must be ≥ 0
✓ childOptions max 10 items
✓ Phase 2 price (1000) > Phase 1 price (900)

## PDF Integration

The pricing data flows to PDF generation:
- Activity prices calculated at PDF build time
- Quantity multipliers applied
- Phase selections resolved
- Total activity cost included in final price
- Individual activity prices NOT printed
- Only total activity cost shown in final itinerary

## Future Extensions

Could add:
- Group discounts (if guests > X, reduce unit price)
- Seasonal pricing variations
- Dynamic activities from external source
- Custom bundles (3 activities = special price)
- Activity pre-booking with specific dates
