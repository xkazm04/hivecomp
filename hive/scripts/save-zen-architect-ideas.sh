#!/bin/bash

# Zen Architect Ideas for Dashboard Tools Context
# Generated: 2024-12-14
# Context: ctx_1765710574712_1z5l9he

PROJECT_ID="8817ce76-adb5-425a-8308-2dda7a98d43f"
CONTEXT_ID="ctx_1765710574712_1z5l9he"
BASE_URL="http://localhost:3000"

# Step 1: Create scan record
echo "Creating scan record..."
SCAN_RESPONSE=$(curl -s -X POST "$BASE_URL/api/scans" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": \"$PROJECT_ID\",
    \"scan_type\": \"claude_code_zen_architect\",
    \"summary\": \"Claude Code idea generation - Zen Architect - Dashboard Tools context\"
  }")

SCAN_ID=$(echo "$SCAN_RESPONSE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)

if [ -z "$SCAN_ID" ]; then
  echo "Failed to create scan. Response: $SCAN_RESPONSE"
  exit 1
fi

echo "Created scan: $SCAN_ID"

# Step 2: Create ideas

# Idea 1: Unified Alert Banner System
echo "Creating idea 1..."
curl -s -X POST "$BASE_URL/api/ideas" \
  -H "Content-Type: application/json" \
  -d "{
    \"scan_id\": \"$SCAN_ID\",
    \"project_id\": \"$PROJECT_ID\",
    \"context_id\": \"$CONTEXT_ID\",
    \"scan_type\": \"zen_architect\",
    \"category\": \"maintenance\",
    \"title\": \"Unify Alert Banners into Single Polymorphic Component\",
    \"description\": \"BufferOverflowAlert, AvailabilityMismatchAlert, and OpportunityToast share 80%+ identical structure: fixed positioning, gradient backgrounds, pulsing indicators, dismiss buttons, alert lists, and help text. Extract a single AlertBanner<T> component that accepts a severity config, content slots, and alert item renderer. Delete 400+ lines of duplicated DOM structure and styling.\",
    \"reasoning\": \"Three components doing the same thing with different colors is architectural debt masquerading as feature completeness. A unified component ensures consistent UX, reduces maintenance burden 3x, and makes adding new alert types trivial. The current duplication means bugs must be fixed in three places.\",
    \"effort\": 5,
    \"impact\": 7,
    \"risk\": 3
  }"

# Idea 2: Dashboard Icon Registry
echo "Creating idea 2..."
curl -s -X POST "$BASE_URL/api/ideas" \
  -H "Content-Type: application/json" \
  -d "{
    \"scan_id\": \"$SCAN_ID\",
    \"project_id\": \"$PROJECT_ID\",
    \"context_id\": \"$CONTEXT_ID\",
    \"scan_type\": \"zen_architect\",
    \"category\": \"maintenance\",
    \"title\": \"Create Icon Registry - Eliminate 50+ Inline SVGs\",
    \"description\": \"The dashboard tools contain 50+ inline SVG definitions, many duplicated (warning triangle appears 6 times, dismiss X appears 8 times, clock icon 4 times). Create a DashboardIcons registry with named exports. Each icon defined once with configurable size/color props. Components import by name.\",
    \"reasoning\": \"Inline SVGs bloat bundle size and make visual consistency impossible to maintain. When a designer wants to update the warning icon, they must find and modify 6 copies. A registry enables tree-shaking, ensures consistency, and reduces component complexity by ~30 lines each.\",
    \"effort\": 3,
    \"impact\": 5,
    \"risk\": 2
  }"

# Idea 3: Heat Map Color System Generalization
echo "Creating idea 3..."
curl -s -X POST "$BASE_URL/api/ideas" \
  -H "Content-Type: application/json" \
  -d "{
    \"scan_id\": \"$SCAN_ID\",
    \"project_id\": \"$PROJECT_ID\",
    \"context_id\": \"$CONTEXT_ID\",
    \"scan_type\": \"zen_architect\",
    \"category\": \"functionality\",
    \"title\": \"Generalize Heat Map Color System Across Dashboard\",
    \"description\": \"MarketHeatMap has an elegant CSS-variable-based intensity system (HEATMAP_CSS_VARS, getIntensityBucket). Meanwhile OptimizationAdvisor, OpportunityAlertsPanel, and BenchmarkPanel each implement their own severity-to-color mappings with hardcoded Tailwind classes. Extract a DashboardColorIntensity system that provides consistent intensity-based coloring across all visualization components.\",
    \"reasoning\": \"The heat map's approach is superior architecture - CSS variables enable runtime theming and performant updates. Other components' hardcoded classes cannot adapt to themes or density preferences. Generalizing this pattern creates visual coherence and unlocks future theming capabilities.\",
    \"effort\": 4,
    \"impact\": 6,
    \"risk\": 3
  }"

# Idea 4: Extract Dashboard Panel Compound Component
echo "Creating idea 4..."
curl -s -X POST "$BASE_URL/api/ideas" \
  -H "Content-Type: application/json" \
  -d "{
    \"scan_id\": \"$SCAN_ID\",
    \"project_id\": \"$PROJECT_ID\",
    \"context_id\": \"$CONTEXT_ID\",
    \"scan_type\": \"zen_architect\",
    \"category\": \"maintenance\",
    \"title\": \"Extract DashboardPanel Compound Component Pattern\",
    \"description\": \"Every panel follows the same structure: Card with prominence, CardHeader with icon/title/badge, CardContent with loading/empty/content states. Currently each component reimplements this 40-line pattern. Create DashboardPanel compound component with DashboardPanel.Header, DashboardPanel.LoadingState, DashboardPanel.EmptyState, DashboardPanel.Content subcomponents.\",
    \"reasoning\": \"The repetitive Card wrapper pattern creates cognitive overhead and inconsistent implementations. BenchmarkPanel handles loading differently than MarketHeatMap. A compound component enforces consistent accessibility attributes (role, aria-label, aria-roledescription) and loading patterns while reducing each component by 30-40 lines.\",
    \"effort\": 5,
    \"impact\": 6,
    \"risk\": 3
  }"

# Idea 5: Merge Troubleshooting Wizard Steps into Data Configuration
echo "Creating idea 5..."
curl -s -X POST "$BASE_URL/api/ideas" \
  -H "Content-Type: application/json" \
  -d "{
    \"scan_id\": \"$SCAN_ID\",
    \"project_id\": \"$PROJECT_ID\",
    \"context_id\": \"$CONTEXT_ID\",
    \"scan_type\": \"zen_architect\",
    \"category\": \"functionality\",
    \"title\": \"Transform TroubleshootingWizard to Data-Driven Steps\",
    \"description\": \"TroubleshootingWizard has a 100-line switch statement mapping step IDs to async operations. Convert to a declarative step registry: each step defined as {id, runner: async fn, successMessage, failureMessage}. The wizard becomes a generic step executor. New diagnostic steps added by registration, not code modification.\",
    \"reasoning\": \"The current switch-based approach violates Open/Closed principle - adding a new diagnostic requires modifying TroubleshootingWizard.tsx. A registry pattern enables modular diagnostic steps, easier testing of individual steps, and potential for user-customizable diagnostic sequences.\",
    \"effort\": 4,
    \"impact\": 5,
    \"risk\": 4
  }"

echo ""
echo "All ideas created successfully!"
echo "Scan ID: $SCAN_ID"
