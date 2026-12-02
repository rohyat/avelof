# Itinerary Builder Changes Summary

## Changes Made

### 1. Added Kokernag & Achal as a Day Excursion Destination

**File Modified:** `src/data/catalog.ts`

- Added new destination "Kokernag & Achal" to the destinations array
- Destination details:
  - ID: `kokernag`
  - Aliases: `['Kokernag', 'Achal', 'Koker Nag']`
  - Distance: 70-80 km
  - Travel time: 2-2.5 hours
  - Category: "Day excursion"
  - Description: Features natural springs where the Jhelum River originates, surrounded by lush greenery and mountain views
  - Highlights mention the "Verinag" historical reference (origin of Jhelum)
  - Uses meadow image from the website gallery
  - Suggested visit: Full day excursion
  - Season: Spring-autumn

**Attractions Listed:**
- Kokernag Springs
- Jhelum River source
- Alpine meadow walks
- Mountain valley scenery
- Achal alpine gardens

**File Modified:** `src/data/itineraryBuilder.ts`

- Updated `destinationDay()` function to handle Kokernag & Achal
- Special handling for variants: "Kokernag & Achal", "Kokernag", or "Achal"
- Uses meadow image for visual representation
- Provides appropriate day type, title, and description for itineraries

### 2. Reorganized Inclusions & Exclusions

**File Modified:** `src/data/itineraryBuilder.ts`

Updated the `itineraryPackageItems` array with the following changes:

**Items by default (included: true):**
1. Hotel stays ✓
2. Breakfast ✓
3. Dinner ✓
4. Private vehicle throughout the trip ✓
5. Arrival pickup and departure drop ✓
6. Transfers and sightseeing as per itinerary ✓
7. Toll taxes ✓
8. **Complementary one-hour Shikara ride** ✓ (changed from false to true)

**Items available but not selected by default:**
9. Pahalgam union cabs for Aru Valley, Betaab Valley and Chandanwari (renamed for clarity)
10. Changed vehicles in Gulmarg during bad weather (renamed from "Chain vehicle")
11. Sonamarg union cabs for Zojila Pass (renamed from "Stone marg union cabs")
12. Gulmarg Gondola tickets
13. **Optional activities in Sonamarg, Gulmarg and Pahalgam** (consolidated 3 items into 1)
14. Winter boots, jackets and sweaters
15. Lunch
16. Flights and travel insurance

**Key Changes:**
- Increased default inclusions from 7 to 8 items (added Shikara ride as default)
- Consolidated optional activities from 3 separate items (Sonamarg, Gulmarg, Pahalgam) into one combined item
- Improved wording for clarity (e.g., "Aru Valley, Betaab Valley and Chandanwari" instead of "ABC Valley")
- Total items reduced from 18 to 16 for better usability

## UI Features (Already Implemented)

The itinerary builder already has full checkbox functionality for managing inclusions and exclusions:

- **Checkboxes:** Each item has a checkbox to toggle inclusion
- **Edit Capability:** Each item can be edited or customized
- **Add/Remove:** Users can add custom items or remove existing ones
- **Summary Display:** Shows count of included vs excluded items
- **PDF Integration:** Selected items appear in the generated PDF

## How to Test

1. Navigate to the itinerary builder: `/admin/panel/itineraries`
2. Create a new itinerary
3. Add a day with "Kokernag & Achal" as the destination
4. Check the "Inclusions & exclusions" section
5. Verify that:
   - 8 items are pre-selected (checked)
   - 8 items are available but not selected
   - Kokernag appears in destination dropdown
   - Meadow image is used for Kokernag
   - Optional activities are combined into one item

## Files Modified

1. `src/data/catalog.ts` - Added Kokernag destination
2. `src/data/itineraryBuilder.ts` - Updated package items and destination handler
