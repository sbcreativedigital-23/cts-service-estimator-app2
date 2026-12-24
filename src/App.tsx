/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Printer,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Types & JSON Schema
// ---------------------------------------------------------------------------

type PresetKey = 'hvac' | 'landscaping' | 'nursery';

interface QuoteOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  urgent?: boolean;
  tierRing?: boolean;
  base?: number;
  add?: number;
  mult?: number;
}

interface QuoteQuestion {
  id: string;
  stepTitle: string;
  label: string;
  helpText?: string;
  type: 'radio' | 'select';
  required?: boolean;
  options: QuoteOption[];
}

interface QuoteConfig {
  id: PresetKey | string;
  presetLabel: string;
  business_name: string;
  trade_category: string;
  tagline: string;
  service_area: string;
  phone_display: string;
  license_note: string;
  lead_range_pct: number;
  min_estimate?: number;
  webhook_url: string;
  disclaimer: string;
  cta_label: string;
  currency_symbol?: string;
  license_key?: string;
  questions: QuoteQuestion[];
}

interface BreakdownItem {
  questionId: string;
  stepTitle: string;
  optionLabel: string;
  modifierLabel: string;
  impactNote: string;
  urgent?: boolean;
  tierRing?: boolean;
  badge?: string;
}

interface EstimateResult {
  subtotal: number;
  baseTotal: number;
  multiplier: number;
  addTotal: number;
  low: number;
  high: number;
  rangePct: number;
  hasUrgent: boolean;
  breakdown: BreakdownItem[];
}

interface LeadPayload {
  id: string;
  submitted_at: string;
  mode: 'demo' | 'live' | 'fallback_demo';
  webhook_status: string;
  preset_id: string;
  business_name: string;
  estimate: {
    low: number;
    high: number;
    midpoint: number;
    range_pct: number;
    currency: string;
  };
  contact: {
    name: string;
    phone: string;
    email: string;
    notes: string;
  };
  answers: Array<{
    question_id: string;
    step: string;
    value: string;
    label: string;
    modifier: string;
  }>;
  source: {
    hostname: string;
    embed: boolean;
    license_status: string;
  };
}

interface LicenseConfig {
  licenseKey: string;
}

// ---------------------------------------------------------------------------
// Storage Keys & Preloaded Trade Presets
// ---------------------------------------------------------------------------

const STORAGE_LEADS_KEY = 'cts_quote_leads_v1';
const STORAGE_LICENSE_KEY = 'cts_quote_license_v2';

const DEFAULT_LICENSE: LicenseConfig = {
  licenseKey: '',
};

const DEFAULT_PRESETS: Record<PresetKey, QuoteConfig> = {
  hvac: {
    id: 'hvac',
    presetLabel: 'HVAC & Trades',
    business_name: 'Apex Climate & Mechanical',
    trade_category: 'HVAC & Mechanical',
    tagline: 'Instant ballpark estimate for system replacements, repairs, and seasonal maintenance.',
    service_area: 'Metro & Surrounding Counties',
    phone_display: '(555) 019-2834',
    license_note: 'Licensed, Bonded & Insured · EPA Section 608 Certified',
    lead_range_pct: 12,
    min_estimate: 125,
    webhook_url: '',
    disclaimer:
      'This ballpark range reflects standard labor, equipment allowances, and your selections. Final pricing is confirmed after an on-site Manual J load check, ductwork inspection, and electrical verification.',
    cta_label: 'Request Official Quote',
    currency_symbol: '$',
    questions: [
      {
        id: 'service_type',
        stepTitle: 'Service Type',
        label: 'What heating or cooling service do you need?',
        helpText: 'Select the primary scope so we can anchor equipment and labor allowances.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'ac_heat_pump',
            label: 'Central AC or Heat Pump Replacement',
            description: 'Matched condenser, evaporator coil, line set flush, and startup balancing.',
            base: 6850,
            badge: 'Popular',
            tierRing: true,
          },
          {
            value: 'furnace_replacement',
            label: 'Gas Furnace Replacement',
            description: 'Removal of existing unit, venting inspection, and calibrated ignition setup.',
            base: 4950,
          },
          {
            value: 'full_hvac_system',
            label: 'Complete Dual-Fuel / Full HVAC System',
            description: 'Simultaneous furnace, air handler, and condenser replacement with warranty.',
            base: 10900,
            badge: 'Best Value',
            tierRing: true,
          },
          {
            value: 'urgent_diagnostic',
            label: 'Diagnostic & Urgent Repair Visit',
            description: 'Priority troubleshooting for no-cool, no-heat, or electrical fault conditions.',
            base: 295,
            badge: 'Emergency',
            urgent: true,
          },
          {
            value: 'seasonal_tuneup',
            label: 'Seasonal Precision Tune-Up',
            description: '21-point safety inspection, coil cleaning, refrigerant check, and filter swap.',
            base: 175,
          },
        ],
      },
      {
        id: 'home_size',
        stepTitle: 'Home Size',
        label: 'Approximately how large is your conditioned living area?',
        helpText: 'Total heated and cooled square footage determines system tonnage and labor time.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'under_1400',
            label: 'Under 1,400 sq ft (1.5–2 Ton)',
            description: 'Compact single-story homes, condos, or townhomes.',
            mult: 0.92,
          },
          {
            value: '1400_2000',
            label: '1,400 – 2,000 sq ft (2.5–3 Ton)',
            description: 'Typical mid-size single-family home baseline.',
            mult: 1.0,
          },
          {
            value: '2000_2800',
            label: '2,000 – 2,800 sq ft (3.5–4 Ton)',
            description: 'Two-story homes or open-plan layouts with high ceilings.',
            mult: 1.18,
          },
          {
            value: '2800_3800',
            label: '2,800 – 3,800 sq ft (4–5 Ton)',
            description: 'Larger residences often requiring zoning adjustments.',
            mult: 1.38,
          },
          {
            value: 'over_3800',
            label: 'Over 3,800 sq ft (Dual Zone / 5+ Ton)',
            description: 'Estate homes or multi-system mechanical rooms.',
            mult: 1.62,
          },
        ],
      },
      {
        id: 'efficiency_tier',
        stepTitle: 'Equipment Tier',
        label: 'Which efficiency and comfort tier fits your goals?',
        helpText: 'Higher SEER2/AFUE ratings lower utility bills and run quieter during peak weather.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'standard',
            label: 'Standard Efficiency (14–15 SEER2 / 80% AFUE)',
            description: 'Dependable single-stage operation with manufacturer 10-year parts coverage.',
            add: 0,
            badge: 'Standard',
            tierRing: true,
          },
          {
            value: 'high_efficiency',
            label: 'High Efficiency (16–17 SEER2 / 96% AFUE)',
            description: 'Two-stage comfort control, steadier temperatures, and utility rebate eligible.',
            add: 1650,
            badge: 'Most Selected',
            tierRing: true,
          },
          {
            value: 'variable_speed',
            label: 'Variable-Speed Inverter (18–20+ SEER2)',
            description: 'Whisper-quiet modulation, superior dehumidification, and peak energy savings.',
            add: 3400,
            badge: 'Premier',
            tierRing: true,
          },
        ],
      },
      {
        id: 'ductwork_readiness',
        stepTitle: 'Ducts & Controls',
        label: 'What best describes your ductwork and thermostat setup?',
        helpText: 'Include optional upgrades you would like priced into your ballpark range.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'ready',
            label: 'Existing ductwork & breaker panel are in good shape',
            description: 'No major plenum modifications anticipated.',
            add: 0,
          },
          {
            value: 'seal_wire',
            label: 'Minor duct sealing & low-voltage thermostat wiring',
            description: 'Mastic sealing accessible joints plus new control wire pull.',
            add: 650,
          },
          {
            value: 'smart_iaq',
            label: 'Add Smart Thermostat + MERV-13 Media Filtration',
            description: 'Includes Wi-Fi thermostat commissioning and 4-inch cabinet filter rack.',
            add: 1150,
          },
          {
            value: 'partial_duct_mod',
            label: 'Partial ductwork modification or return air upgrade',
            description: 'Correcting undersized supply trunks or adding a return drop.',
            add: 2250,
          },
        ],
      },
      {
        id: 'schedule_priority',
        stepTitle: 'Scheduling',
        label: 'How soon would you like work completed?',
        helpText: 'Standard booking avoids dispatch surcharges. Urgent slots depend on technician availability.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'standard',
            label: 'Standard Booking (5–10 business days)',
            description: 'Ideal for planned upgrades, replacements, and seasonal service.',
            add: 0,
          },
          {
            value: 'priority',
            label: 'Priority Window (48–72 hours)',
            description: 'Reserved next-available installation or diagnostic crew.',
            add: 275,
          },
          {
            value: 'same_day_emergency',
            label: 'Same-Day Emergency Dispatch',
            description: 'Immediate dispatch for complete heating or cooling outages.',
            add: 450,
            badge: 'Emergency',
            urgent: true,
          },
        ],
      },
    ],
  },
  landscaping: {
    id: 'landscaping',
    presetLabel: 'Landscaping & Turf',
    business_name: 'Summit Turf & Landscape',
    trade_category: 'Landscaping & Synthetic Turf',
    tagline: 'Instant estimate calculator for turf installations, grading, sod, and full yard refreshes.',
    service_area: 'Regional Residential & Light Commercial',
    phone_display: '(555) 014-6280',
    license_note: 'Licensed Landscape Contractor · Insured Crew',
    lead_range_pct: 15,
    min_estimate: 500,
    webhook_url: '',
    disclaimer:
      'Estimates assume standard soil conditions and clear equipment access. Final proposal pricing is verified after an on-site measurement, elevation check, and utility locate confirmation.',
    cta_label: 'Book Site Walkthrough',
    currency_symbol: '$',
    questions: [
      {
        id: 'project_scope',
        stepTitle: 'Project Scope',
        label: 'Which outdoor project are you planning?',
        helpText: 'Choose the primary service scope for your property.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'artificial_turf',
            label: 'Artificial Turf Installation',
            description: 'Excavation, compacted crushed-rock base, seamed turf, and infill brushing.',
            base: 4400,
            badge: 'Popular',
            tierRing: true,
          },
          {
            value: 'yard_renovation',
            label: 'Complete Front or Backyard Renovation',
            description: 'Clearing, soil amendment, bed shaping, planting pockets, and edging.',
            base: 6600,
          },
          {
            value: 'sod_grading',
            label: 'Natural Sod Installation & Fine Grading',
            description: 'Laser-leveled topsoil prep with locally grown turfgrass rolls.',
            base: 2650,
          },
          {
            value: 'mulch_cleanup',
            label: 'Seasonal Mulch, Bed Edging & Pruning',
            description: 'Deep spade edging, weed barrier touch-up, and fresh hardwood mulch.',
            base: 1150,
          },
        ],
      },
      {
        id: 'area_size',
        stepTitle: 'Work Area',
        label: 'What is the approximate size of the project area?',
        helpText: 'Total square footage drives material volume, base aggregate, and disposal trips.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'under_400',
            label: 'Compact — Under 400 sq ft',
            description: 'Side yards, dog runs, or small courtyard spaces.',
            mult: 0.78,
          },
          {
            value: '400_800',
            label: 'Standard — 400 to 800 sq ft',
            description: 'Average urban backyard or front lawn section.',
            mult: 1.0,
          },
          {
            value: '800_1400',
            label: 'Expanded — 800 to 1,400 sq ft',
            description: 'Full family lawn zone or wrap-around yard.',
            mult: 1.48,
          },
          {
            value: '1400_2500',
            label: 'Large — 1,400 to 2,500 sq ft',
            description: 'Quarter-acre landscaped footprint.',
            mult: 2.15,
          },
          {
            value: 'over_2500',
            label: 'Estate — Over 2,500 sq ft',
            description: 'Multi-zone lawn and turf conversion.',
            mult: 2.85,
          },
        ],
      },
      {
        id: 'material_grade',
        stepTitle: 'Material Grade',
        label: 'Select your preferred turf or planting material grade',
        helpText: 'Upgraded options include denser blade architecture, drainage backing, or warranty extensions.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'essential',
            label: 'Essential Landscape Grade',
            description: 'Clean natural appearance engineered for light-to-moderate foot traffic.',
            add: 0,
            badge: 'Standard',
            tierRing: true,
          },
          {
            value: 'pet_cooling',
            label: 'Pet-Safe Drainage & Cooling Infill System',
            description: 'Perforated backing, antimicrobial infill, and cooler surface yarns.',
            add: 1250,
            badge: 'Pet-Safe',
            tierRing: true,
          },
          {
            value: 'architectural',
            label: 'Architectural Estate / Putting Grade',
            description: 'High-density multi-tone blade profile with reinforced perimeter nailers.',
            add: 2450,
            badge: 'Premier',
            tierRing: true,
          },
        ],
      },
      {
        id: 'site_access',
        stepTitle: 'Site Prep',
        label: 'How easy is equipment access and existing ground prep?',
        helpText: 'Narrow gates or heavy demolition add wheelbarrow labor and haul-away fees.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'clear_wide',
            label: 'Flat clear yard with wide gate access (36"+)',
            description: 'Ready for direct skid-steer or wheelbarrow staging.',
            add: 0,
          },
          {
            value: 'turf_removal',
            label: 'Existing lawn removal & soil haul-away needed',
            description: 'Sod cutting, loading, and licensed green-waste disposal.',
            add: 950,
          },
          {
            value: 'grading_drainage',
            label: 'Grading correction, French drain, or tight access',
            description: 'Addresses standing water or manual cart-in access.',
            add: 1650,
          },
          {
            value: 'irrigation_reroute',
            label: 'Cap or re-route existing irrigation lines',
            description: 'Valve testing, capping sprinkler heads, or adding drip zones.',
            add: 1350,
          },
        ],
      },
      {
        id: 'start_window',
        stepTitle: 'Timeline',
        label: 'What is your preferred installation window?',
        helpText: 'Urgent drainage work is prioritized for standing-water hazards.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'flexible',
            label: 'Flexible Schedule (3–5 weeks)',
            description: 'Lowest scheduling surcharge with optimal crew routing.',
            add: 0,
          },
          {
            value: 'soon',
            label: 'Target Start (1–2 weeks)',
            description: 'Reserved crew slot aligned with material delivery.',
            add: 350,
          },
          {
            value: 'urgent_drainage',
            label: 'Urgent Storm / Drainage Remediation',
            description: 'Expedited mobilization for runoff or erosion issues.',
            add: 600,
            badge: 'Emergency',
            urgent: true,
          },
        ],
      },
    ],
  },
  nursery: {
    id: 'nursery',
    presetLabel: 'Nursery & Hardscape',
    business_name: 'Stonebrook Nursery & Hardscape',
    trade_category: 'Hardscape & Specimen Planting',
    tagline: 'Ballpark estimator for paver patios, retaining walls, fire terraces, and specimen trees.',
    service_area: 'Local Delivery & Installation Radius (40 mi)',
    phone_display: '(555) 017-9421',
    license_note: 'ICPI Certified Paver Installers · Grower-Direct Stock',
    lead_range_pct: 14,
    min_estimate: 900,
    webhook_url: '',
    disclaimer:
      'Pricing reflects typical excavation depth, base aggregate, and grower-direct stock availability. Final costs are confirmed on site after grade shoots, stone selection, and soil drainage review.',
    cta_label: 'Schedule Design Visit',
    currency_symbol: '$',
    questions: [
      {
        id: 'hardscape_feature',
        stepTitle: 'Core Feature',
        label: 'What centerpiece feature are you building?',
        helpText: 'Select the primary hardscape or nursery installation scope.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'paver_patio',
            label: 'Paver Patio & Entry Walkways',
            description: 'Compacted gravel base, screeded bedding sand, pavers, and edge restraint.',
            base: 5800,
            badge: 'Popular',
            tierRing: true,
          },
          {
            value: 'retaining_wall',
            label: 'Engineered Retaining Wall System',
            description: 'Trenched leveling pad, drainage stone backfill, and geogrid reinforcement.',
            base: 4700,
          },
          {
            value: 'tree_planting',
            label: 'Native Tree & Specimen Planting Package',
            description: 'Nursery selection, delivery, augered planting pits, staking, and mulch ring.',
            base: 2950,
          },
          {
            value: 'fire_pit_terrace',
            label: 'Fire Pit Terrace & Curved Seating Wall',
            description: 'Dedicated patio pad with masonry fire ring and perimeter bench wall.',
            base: 7400,
            badge: 'Signature',
            tierRing: true,
          },
        ],
      },
      {
        id: 'project_scale',
        stepTitle: 'Footprint',
        label: 'What scale best fits your space?',
        helpText: 'Approximate square footage or specimen count for material takeoff.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'compact',
            label: 'Compact (Under 250 sq ft / 3–5 specimen trees)',
            description: 'Bistro patio, small stoop, or privacy screening cluster.',
            mult: 0.85,
          },
          {
            value: 'standard',
            label: 'Standard (250–450 sq ft / 6–10 specimen trees)',
            description: 'Outdoor dining set footprint or medium bed border.',
            mult: 1.0,
          },
          {
            value: 'entertaining',
            label: 'Entertaining (450–750 sq ft / 11–18 specimen trees)',
            description: 'Multi-zone lounge and dining terrace or long retaining run.',
            mult: 1.45,
          },
          {
            value: 'estate',
            label: 'Estate (750+ sq ft / Full Property Planting Plan)',
            description: 'Expansive architectural masonry and multi-season canopy.',
            mult: 1.95,
          },
        ],
      },
      {
        id: 'stone_tier',
        stepTitle: 'Stone & Stock',
        label: 'Choose your stone texture and nursery stock tier',
        helpText: 'All materials are sourced from vetted quarries and local wholesale growers.',
        type: 'radio',
        required: true,
        options: [
          {
            value: 'classic',
            label: 'Classic Architectural Pavers / Standard Stock',
            description: 'Clean-lined concrete pavers or 5-gallon field-grown shrubs and trees.',
            add: 0,
            badge: 'Classic',
            tierRing: true,
          },
          {
            value: 'textured',
            label: 'Textured Bluestone-Look / Mature B&B Trees',
            description: 'Multi-piece slab patterns paired with balled-and-burlapped privacy stock.',
            add: 1900,
            badge: 'Selected',
            tierRing: true,
          },
          {
            value: 'natural_stone',
            label: 'Natural Quarried Stone / Specimen Nursery Picks',
            description: 'Thermal flagstone, cleft-face wall block, and focal-point mature trees.',
            add: 3900,
            badge: 'Artisan',
            tierRing: true,
          },
        ],
      },
      {
        id: 'finishing_lighting',
        stepTitle: 'Finishing',
        label: 'Add finishing details or low-voltage lighting?',
        helpText: 'Optional enhancements installed cleanly while trenches and bases are open.',
        type: 'select',
        required: true,
        options: [
          {
            value: 'core_only',
            label: 'Core installation only',
            description: 'Standard edge restraint and joint sweep included.',
            add: 0,
          },
          {
            value: 'poly_edging',
            label: 'Polymeric Sand Upgrade + Steel Landscape Edging',
            description: 'Locks joints against weeds, washout, and freeze-thaw shift.',
            add: 650,
          },
          {
            value: 'lighting',
            label: 'Low-Voltage Path & Wall Cap Lighting',
            description: 'Transformer, buried wiring, and brass warm-white fixtures.',
            add: 1850,
          },
          {
            value: 'drip_lighting_bundle',
            label: 'Drip Irrigation + Low-Voltage Lighting Bundle',
            description: 'Dedicated watering zone for new plantings plus evening illumination.',
            add: 2650,
          },
        ],
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Utility Helpers
// ---------------------------------------------------------------------------

function roundTo25(value: number): number {
  return Math.round(value / 25) * 25;
}

function formatMoney(amount: number, symbol = '$'): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `${symbol}${safe.toLocaleString('en-US')}`;
}

function normalizeRangePct(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0.12;
  return raw > 1 ? Math.min(raw / 100, 0.5) : Math.min(raw, 0.5);
}

function getDefaultAnswers(config: QuoteConfig): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const q of config.questions) {
    if (q.options.length > 0) {
      defaults[q.id] = q.options[0].value;
    }
  }
  return defaults;
}

function formatModifierLabel(option: QuoteOption, symbol = '$'): string {
  const parts: string[] = [];
  if (typeof option.base === 'number') parts.push(`Base ${formatMoney(option.base, symbol)}`);
  if (typeof option.mult === 'number') parts.push(`×${option.mult.toFixed(2)}`);
  if (typeof option.add === 'number') {
    parts.push(option.add === 0 ? 'Included' : `${option.add > 0 ? '+' : '-'}${formatMoney(Math.abs(option.add), symbol)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Included';
}

function calculateEstimate(config: QuoteConfig, answers: Record<string, string>): EstimateResult {
  const symbol = config.currency_symbol || '$';
  let baseTotal = 0;
  let multiplier = 1;
  let addTotal = 0;
  let hasUrgent = false;
  const breakdown: BreakdownItem[] = [];

  for (const q of config.questions) {
    const selectedValue = answers[q.id] ?? q.options[0]?.value;
    const option = q.options.find((opt) => opt.value === selectedValue) ?? q.options[0];
    if (!option) continue;

    if (typeof option.base === 'number') baseTotal += option.base;
    if (typeof option.mult === 'number') multiplier *= option.mult;
    if (typeof option.add === 'number') addTotal += option.add;
    if (option.urgent) hasUrgent = true;

    let impactNote = 'No additional charge';
    if (typeof option.base === 'number') impactNote = `Anchors base at ${formatMoney(option.base, symbol)}`;
    else if (typeof option.mult === 'number') impactNote = `Scales base scope by ${option.mult.toFixed(2)}×`;
    else if (typeof option.add === 'number' && option.add > 0) impactNote = `Adds ${formatMoney(option.add, symbol)} allowance`;
    else if (typeof option.add === 'number' && option.add < 0) impactNote = `Credits ${formatMoney(Math.abs(option.add), symbol)}`;

    breakdown.push({
      questionId: q.id,
      stepTitle: q.stepTitle,
      optionLabel: option.label,
      modifierLabel: formatModifierLabel(option, symbol),
      impactNote,
      urgent: option.urgent,
      tierRing: option.tierRing,
      badge: option.badge,
    });
  }

  const rawSubtotal = baseTotal * multiplier + addTotal;
  const subtotal = Math.max(rawSubtotal, config.min_estimate ?? 0);
  const rangePct = normalizeRangePct(config.lead_range_pct);

  let low = roundTo25(subtotal * (1 - rangePct));
  let high = roundTo25(subtotal * (1 + rangePct));
  if (subtotal > 0 && high <= low) {
    high = low + 25;
  }
  if (low < 0) low = 0;

  return {
    subtotal: Math.round(subtotal),
    baseTotal: Math.round(baseTotal),
    multiplier,
    addTotal: Math.round(addTotal),
    low,
    high,
    rangePct: Math.round(rangePct * 100),
    hasUrgent,
    breakdown,
  };
}

function isPlaceholderWebhook(url: string): boolean {
  const trimmed = (url || '').trim().toLowerCase();
  if (!trimmed) return true;
  if (
    trimmed.includes('example.com') ||
    trimmed.includes('your-webhook') ||
    trimmed.includes('placeholder') ||
    trimmed.includes('hooks.example') ||
    trimmed.includes('changeme')
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol !== 'http:' && parsed.protocol !== 'https:';
  } catch {
    return true;
  }
}

const CTS_KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CTS_SIG_SALT = 'CTS-WL-QUOTE-2026::creativetech.studio';

function normalizeDomain(input: string): string {
  let value = (input || '').trim().toLowerCase();
  if (!value) return '';
  // Strip scheme
  value = value.replace(/^https?:\/\//, '');
  // Strip credentials if accidentally pasted
  value = value.replace(/^[^@/]+@/, '');
  // Strip path, query, hash
  value = value.split(/[/?#]/)[0];
  // Strip port
  value = value.replace(/:\d+$/, '');
  // Strip leading www.
  value = value.replace(/^www\./, '');
  // Strip trailing dot(s)
  value = value.replace(/\.+$/, '');
  return value;
}

function isOwnerHost(hostname: string): boolean {
  const host = normalizeDomain(hostname);
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'ai.studio' ||
    host.endsWith('.ai.studio') ||
    host === 'creativetech.studio' ||
    host.endsWith('.creativetech.studio')
  );
}

function mixHash32(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 16;
  }
  return h >>> 0;
}

function encodeChunk4(value: number): string {
  let v = value >>> 0;
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CTS_KEY_ALPHABET[v % CTS_KEY_ALPHABET.length];
    v = Math.floor(v / CTS_KEY_ALPHABET.length);
  }
  return out;
}

function generateBuyerLicenseKey(rawDomain: string): string {
  const domain = normalizeDomain(rawDomain);
  if (!domain) return '';
  const payload = `${CTS_SIG_SALT}|${domain}|${domain.length}`;
  const h1 = mixHash32(payload, 0x811c9dc5);
  const h2 = mixHash32(`${domain}:${CTS_SIG_SALT}`, h1 ^ 0x9e3779b9);
  const h3 = mixHash32(`${h1.toString(16)}-${domain}-${h2.toString(16)}`, 0xc2b2ae35);
  return `CTS-${encodeChunk4(h1)}-${encodeChunk4(h2)}-${encodeChunk4(h3)}`;
}

function evaluateLicense(
  licenseKey: string,
  currentHostname: string
): {
  status: 'valid' | 'demo' | 'invalid';
  label: string;
  detail: string;
  normalizedHost: string;
} {
  const normalizedHost = normalizeDomain(currentHostname) || 'localhost';
  const key = (licenseKey || '').trim().toUpperCase();
  const formatValid = /^CTS-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key);
  const expectedKey = generateBuyerLicenseKey(normalizedHost);

  if (!key || key.includes('DEMO')) {
    return {
      status: 'demo',
      label: 'Unlicensed Demo',
      detail: `No active domain license detected for "${normalizedHost}". Enter a valid CTS-XXXX-XXXX-XXXX key paired with this domain.`,
      normalizedHost,
    };
  }

  if (!formatValid) {
    return {
      status: 'invalid',
      label: 'Unlicensed Demo',
      detail: `Key format must be CTS-XXXX-XXXX-XXXX. Running in Unlicensed Demo mode on "${normalizedHost}".`,
      normalizedHost,
    };
  }

  if (key === expectedKey) {
    return {
      status: 'valid',
      label: 'Licensed',
      detail: `Signature verified for "${normalizedHost}". Demo notices are hidden in embed mode.`,
      normalizedHost,
    };
  }

  return {
    status: 'invalid',
    label: 'Unlicensed Demo',
    detail: `This key does not match the signature for "${normalizedHost}". Confirm the domain matches the buyer's issued license.`,
    normalizedHost,
  };
}

function validateConfigShape(candidate: unknown): { valid: boolean; error?: string; config?: QuoteConfig } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { valid: false, error: 'Root configuration must be a JSON object.' };
  }
  const obj = candidate as Record<string, unknown>;
  if (typeof obj.business_name !== 'string' || !obj.business_name.trim()) {
    return { valid: false, error: 'Missing required string field: "business_name".' };
  }
  if (typeof obj.lead_range_pct !== 'number' || Number.isNaN(obj.lead_range_pct) || obj.lead_range_pct < 0) {
    return { valid: false, error: 'Field "lead_range_pct" must be a non-negative number (e.g. 12).' };
  }
  if (!Array.isArray(obj.questions) || obj.questions.length < 1) {
    return { valid: false, error: 'Field "questions" must be a non-empty array of steps.' };
  }
  for (let i = 0; i < obj.questions.length; i++) {
    const q = obj.questions[i] as Record<string, unknown>;
    if (!q || typeof q.id !== 'string' || !q.id.trim()) {
      return { valid: false, error: `Question #${i + 1} is missing a string "id".` };
    }
    if (q.type !== 'radio' && q.type !== 'select') {
      return { valid: false, error: `Question "${q.id}" must have type "radio" or "select".` };
    }
    if (!Array.isArray(q.options) || q.options.length < 1) {
      return { valid: false, error: `Question "${q.id}" must contain at least one option.` };
    }
    for (let j = 0; j < q.options.length; j++) {
      const opt = q.options[j] as Record<string, unknown>;
      if (!opt || typeof opt.value !== 'string' || typeof opt.label !== 'string') {
        return { valid: false, error: `Option #${j + 1} in "${q.id}" requires string "value" and "label".` };
      }
    }
  }
  return { valid: true, config: candidate as QuoteConfig };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function resolveInitialPreset(): PresetKey {
  if (typeof window === 'undefined') return 'hvac';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('preset') || '').trim().toLowerCase();
  if (raw === 'landscaping' || raw === 'turf' || raw === 'landscape') return 'landscaping';
  if (raw === 'nursery' || raw === 'hardscape' || raw === 'stone') return 'nursery';
  return 'hvac';
}

function resolveInitialEmbed(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const val = (params.get('embed') || '').trim().toLowerCase();
  return val === '1' || val === 'true' || val === 'yes';
}

function resolveInitialLicenseParam(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('license') || '').trim();
}

function loadStoredLeads(): LeadPayload[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_LEADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStoredLicense(): LicenseConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_LICENSE_KEY);
    if (!raw) return DEFAULT_LICENSE;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.licenseKey === 'string') {
      return { licenseKey: parsed.licenseKey };
    }
    return DEFAULT_LICENSE;
  } catch {
    return DEFAULT_LICENSE;
  }
}

// ---------------------------------------------------------------------------
// Main Application Component
// ---------------------------------------------------------------------------

export default function App() {
  const [presetKey, setPresetKey] = useState<PresetKey>(() => resolveInitialPreset());
  const [config, setConfig] = useState<QuoteConfig>(() => structuredClone(DEFAULT_PRESETS[resolveInitialPreset()]));
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    getDefaultAnswers(DEFAULT_PRESETS[resolveInitialPreset()])
  );
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [isUrlEmbed] = useState<boolean>(() => resolveInitialEmbed());
  const [embedMode, setEmbedMode] = useState<boolean>(() => resolveInitialEmbed());
  const [urlLicenseParam] = useState<string>(() => resolveInitialLicenseParam());

  // Lead capture drawer state
  const [leadDrawerOpen, setLeadDrawerOpen] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadNotes, setLeadNotes] = useState('');
  const [leadErrors, setLeadErrors] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [submittingLead, setSubmittingLead] = useState(false);
  const [submittedPayload, setSubmittedPayload] = useState<LeadPayload | null>(null);
  const [webhookWarning, setWebhookWarning] = useState<string | null>(null);

  // Leads log
  const [leads, setLeads] = useState<LeadPayload[]>(() => (typeof window !== 'undefined' ? loadStoredLeads() : []));

  // White-label config & license drawer state
  const [configDrawerOpen, setConfigDrawerOpen] = useState(false);
  const [configTab, setConfigTab] = useState<'json' | 'license' | 'leads'>('json');
  const [jsonDraft, setJsonDraft] = useState<string>(() =>
    JSON.stringify(DEFAULT_PRESETS[resolveInitialPreset()], null, 2)
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonNotice, setJsonNotice] = useState<string | null>(null);

  const [license, setLicense] = useState<LicenseConfig>(() =>
    typeof window !== 'undefined' ? loadStoredLicense() : DEFAULT_LICENSE
  );
  const [licenseDraft, setLicenseDraft] = useState<string>(() =>
    typeof window !== 'undefined' ? loadStoredLicense().licenseKey : ''
  );
  const [licenseSavedNotice, setLicenseSavedNotice] = useState<string | null>(null);

  // Owner-only buyer license key generator state
  const [genDomainInput, setGenDomainInput] = useState<string>('');

  // Copy feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Focus refs
  const leadFirstInputRef = useRef<HTMLInputElement | null>(null);

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const showOwnerGenerator = useMemo(() => isOwnerHost(currentHostname), [currentHostname]);
  const baseOrigin =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://creativetech.studio/quote/';

  // Key precedence: URL ?license= -> config.license_key -> localStorage key
  const effectiveLicenseKey = (urlLicenseParam || config.license_key || license.licenseKey || '').trim();
  const licenseCheck = useMemo(
    () => evaluateLicense(effectiveLicenseKey, currentHostname),
    [effectiveLicenseKey, currentHostname]
  );
  const generatedKey = useMemo(() => generateBuyerLicenseKey(genDomainInput), [genDomainInput]);
  const normalizedGenDomain = useMemo(() => normalizeDomain(genDomainInput), [genDomainInput]);

  const estimate = useMemo(() => calculateEstimate(config, answers), [config, answers]);
  const totalQuestionSteps = config.questions.length;
  const reviewStepIndex = totalQuestionSteps;
  const isReviewStep = currentStep >= reviewStepIndex;
  const activeQuestion = !isReviewStep ? config.questions[currentStep] : null;
  const currency = config.currency_symbol || '$';

  // Keep localStorage synced when leads change
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_LEADS_KEY, JSON.stringify(leads));
    } catch {
      // ignore storage quota errors in restricted frames
    }
  }, [leads]);

  // Escape key closes open drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (leadDrawerOpen) setLeadDrawerOpen(false);
        else if (configDrawerOpen) setConfigDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leadDrawerOpen, configDrawerOpen]);

  // Focus name input when lead drawer opens
  useEffect(() => {
    if (leadDrawerOpen && !submittedPayload) {
      const t = window.setTimeout(() => {
        leadFirstInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [leadDrawerOpen, submittedPayload]);

  // Lock page scroll while a drawer is open
  useEffect(() => {
    if (leadDrawerOpen || configDrawerOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [leadDrawerOpen, configDrawerOpen]);

  const copyText = (text: string, id: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore fallback error
      }
      document.body.removeChild(el);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const handleSelectPreset = (key: PresetKey) => {
    const nextConfig = structuredClone(DEFAULT_PRESETS[key]);
    setPresetKey(key);
    setConfig(nextConfig);
    setAnswers(getDefaultAnswers(nextConfig));
    setCurrentStep(0);
    setJsonDraft(JSON.stringify(nextConfig, null, 2));
    setJsonError(null);
    setJsonNotice(null);
    setSubmittedPayload(null);
    setWebhookWarning(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('preset', key);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore in sandboxed iframes
    }
  };

  const handleResetWizard = () => {
    setAnswers(getDefaultAnswers(config));
    setCurrentStep(0);
    setSubmittedPayload(null);
    setWebhookWarning(null);
  };

  const handleOptionChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleOpenLeadDrawer = () => {
    setSubmittedPayload(null);
    setWebhookWarning(null);
    setLeadErrors({});
    setLeadDrawerOpen(true);
  };

  const handleApplyJson = () => {
    setJsonError(null);
    setJsonNotice(null);
    try {
      const parsed = JSON.parse(jsonDraft);
      const check = validateConfigShape(parsed);
      if (!check.valid || !check.config) {
        setJsonError(check.error || 'Invalid configuration schema.');
        return;
      }
      const next = check.config;
      setConfig(next);
      setAnswers((prev) => {
        const merged: Record<string, string> = {};
        for (const q of next.questions) {
          const existing = prev[q.id];
          const validOption = q.options.some((opt) => opt.value === existing);
          merged[q.id] = validOption ? existing : q.options[0].value;
        }
        return merged;
      });
      setCurrentStep((prev) => Math.min(prev, next.questions.length));
      setJsonNotice('Configuration applied live to the calculator.');
    } catch (err) {
      setJsonError(err instanceof Error ? `JSON syntax error: ${err.message}` : 'Unable to parse JSON.');
    }
  };

  const handleResetJson = () => {
    const fresh = structuredClone(DEFAULT_PRESETS[presetKey]);
    setConfig(fresh);
    setAnswers(getDefaultAnswers(fresh));
    setCurrentStep(0);
    setJsonDraft(JSON.stringify(fresh, null, 2));
    setJsonError(null);
    setJsonNotice(`Reset to default ${fresh.presetLabel} preset.`);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cts-quote-config-${String(config.id || presetKey).toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveLicense = () => {
    const cleaned: LicenseConfig = {
      licenseKey: licenseDraft.trim().toUpperCase(),
    };
    setLicense(cleaned);
    setLicenseDraft(cleaned.licenseKey);
    try {
      window.localStorage.setItem(STORAGE_LICENSE_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore storage error
    }
    setLicenseSavedNotice('License key saved locally.');
    window.setTimeout(() => setLicenseSavedNotice(null), 2200);
  };

  const handleResetLicense = () => {
    setLicense(DEFAULT_LICENSE);
    setLicenseDraft('');
    try {
      window.localStorage.removeItem(STORAGE_LICENSE_KEY);
    } catch {
      // ignore storage error
    }
    setLicenseSavedNotice('Cleared saved license key.');
    window.setTimeout(() => setLicenseSavedNotice(null), 2200);
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { name?: string; phone?: string; email?: string } = {};
    if (leadName.trim().length < 2) errs.name = 'Please enter your full name.';
    const digits = leadPhone.replace(/\D/g, '');
    if (digits.length < 7) errs.phone = 'Please enter a valid phone number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leadEmail.trim())) {
      errs.email = 'Please enter a valid email address.';
    }

    if (Object.keys(errs).length > 0) {
      setLeadErrors(errs);
      return;
    }

    setLeadErrors({});
    setSubmittingLead(true);
    setWebhookWarning(null);

    const answerSummary = config.questions.map((q) => {
      const val = answers[q.id] ?? q.options[0]?.value ?? '';
      const opt = q.options.find((o) => o.value === val) ?? q.options[0];
      return {
        question_id: q.id,
        step: q.stepTitle,
        value: val,
        label: opt?.label || val,
        modifier: opt ? formatModifierLabel(opt, currency) : 'Included',
      };
    });

    const isDemo = isPlaceholderWebhook(config.webhook_url);
    const payload: LeadPayload = {
      id: `lead_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      submitted_at: new Date().toISOString(),
      mode: isDemo ? 'demo' : 'live',
      webhook_status: isDemo ? 'demo_logged_locally' : 'sending',
      preset_id: String(config.id || presetKey),
      business_name: config.business_name,
      estimate: {
        low: estimate.low,
        high: estimate.high,
        midpoint: estimate.subtotal,
        range_pct: estimate.rangePct,
        currency: 'USD',
      },
      contact: {
        name: leadName.trim(),
        phone: leadPhone.trim(),
        email: leadEmail.trim(),
        notes: leadNotes.trim(),
      },
      answers: answerSummary,
      source: {
        hostname: currentHostname,
        embed: embedMode,
        license_status: licenseCheck.status,
      },
    };

    if (!isDemo) {
      try {
        const res = await fetch(config.webhook_url.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          payload.webhook_status = `http_${res.status}`;
        } else {
          payload.mode = 'fallback_demo';
          payload.webhook_status = `http_${res.status}_logged_locally`;
          setWebhookWarning(`Webhook returned HTTP ${res.status}. Lead was saved safely to the local log.`);
        }
      } catch {
        payload.mode = 'fallback_demo';
        payload.webhook_status = 'network_or_cors_logged_locally';
        setWebhookWarning(
          'Could not reach webhook_url (network or CORS restriction). Payload was captured in the local log.'
        );
      }
    }

    setLeads((prev) => [payload, ...prev]);
    setSubmittedPayload(payload);
    setSubmittingLead(false);
    setLeadName('');
    setLeadPhone('');
    setLeadEmail('');
    setLeadNotes('');
  };

  const handleExportCsv = () => {
    if (leads.length === 0) return;
    const headers = [
      'ID',
      'Submitted At',
      'Mode',
      'Webhook Status',
      'Preset',
      'Business',
      'Name',
      'Phone',
      'Email',
      'Estimate Low',
      'Estimate High',
      'Range %',
      'Selections',
      'Notes',
    ];
    const rows = leads.map((lead) => [
      lead.id,
      lead.submitted_at,
      lead.mode,
      lead.webhook_status,
      lead.preset_id,
      lead.business_name,
      lead.contact.name,
      lead.contact.phone,
      lead.contact.email,
      lead.estimate.low,
      lead.estimate.high,
      lead.estimate.range_pct,
      lead.answers.map((a) => `${a.step}: ${a.label}`).join(' | '),
      lead.contact.notes,
    ]);
    const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cts-quote-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleClearLeads = () => {
    setLeads([]);
    try {
      window.localStorage.removeItem(STORAGE_LEADS_KEY);
    } catch {
      // ignore
    }
  };

  const licenseQuerySuffix =
    effectiveLicenseKey && licenseCheck.status === 'valid'
      ? `&license=${encodeURIComponent(effectiveLicenseKey)}`
      : '';
  const embedUrl = `${baseOrigin}?preset=${encodeURIComponent(presetKey)}&embed=1${licenseQuerySuffix}`;
  const iframeSnippet = `<iframe\n  src="${embedUrl}"\n  title="${config.business_name} Instant Estimate"\n  style="width:100%;height:780px;border:0;display:block;background:#ECECE8;"\n  loading="lazy"\n></iframe>`;
  const scriptSnippet = `<div id="cts-quote-widget" data-preset="${presetKey}"></div>\n<script>\n(function(){var d=document,c=d.getElementById('cts-quote-widget');if(!c)return;var f=d.createElement('iframe');f.src='${embedUrl}';f.title='${config.business_name.replace(/'/g, "\\'")} Instant Estimate';f.style.cssText='width:100%;height:780px;border:0;display:block;background:#ECECE8;';f.loading='lazy';c.appendChild(f);})();\n</script>`;

  const handlePrintSummary = () => {
    window.print();
  };

  // Progress ratio across question steps + final review step
  const progressPct = Math.round(((currentStep + 1) / (totalQuestionSteps + 1)) * 100);

  return (
    <div className="min-h-screen bg-[#ECECE8] text-[#221113] flex flex-col">
      {/* Interactive App Shell (hidden during print) */}
      <div className="print:hidden min-h-screen flex flex-col">
      {/* Top Bar — omitted in embed mode for clean WordPress/WooCommerce embeds */}
      {!embedMode && (
        <header className="bg-[#FFFFFF] border-b border-[#D7D6D0]">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
            {/* Zone 1: Single-line Brand Wordmark */}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setCurrentStep(0);
              }}
              className="font-display font-extrabold text-[17px] tracking-tight text-[#221113] whitespace-nowrap shrink-0 flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] rounded-sm"
            >
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-sm bg-[#221113] inline-flex items-center justify-center shrink-0"
              >
                <span className="w-2 h-2 bg-[#14505F] rounded-[1px]" />
              </span>
              CreativeTech.Studio
            </a>

            {/* Zone 2: Preset Switcher Tabs (desktop) */}
            <nav aria-label="Trade presets" className="hidden md:flex items-center gap-1 bg-[#ECECE8] p-1 rounded-md">
              {(Object.keys(DEFAULT_PRESETS) as PresetKey[]).map((key) => {
                const active = presetKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectPreset(key)}
                    className={`px-3.5 py-1.5 text-[13px] font-medium rounded-[4px] whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] ${
                      active
                        ? 'bg-[#FFFFFF] text-[#221113] border border-[#F99741]'
                        : 'text-[#594F50] hover:text-[#221113] border border-transparent'
                    }`}
                  >
                    {DEFAULT_PRESETS[key].presetLabel}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  setJsonDraft(JSON.stringify(config, null, 2));
                  setJsonError(null);
                  setJsonNotice(null);
                  setConfigDrawerOpen(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>White-Label Config</span>
              </button>
            </div>
          </div>

          {/* Mobile Preset Selector */}
          <div className="md:hidden border-t border-[#D7D6D0] px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto bg-[#FFFFFF]">
            {(Object.keys(DEFAULT_PRESETS) as PresetKey[]).map((key) => {
              const active = presetKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPreset(key)}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#ECECE8] text-[#221113] border border-[#F99741]'
                      : 'text-[#594F50] border border-[#D7D6D0] bg-[#FFFFFF]'
                  }`}
                >
                  {DEFAULT_PRESETS[key].presetLabel}
                </button>
              );
            })}
          </div>
        </header>
      )}

      {/* Main Content — flush with zero outer margin/padding in embed mode */}
      <main
        id="top"
        className={`flex-1 w-full ${
          embedMode
            ? 'max-w-none m-0 p-0 pb-20 lg:pb-0'
            : 'max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 pb-28 lg:pb-16'
        }`}
      >
        {/* Editorial Intro Heading (compact flush bar in embed mode) */}
        {!embedMode ? (
          <section className="mb-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-[#D7D6D0] pb-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#594F50] mb-2">
                <span>{config.trade_category}</span>
                <span aria-hidden="true">·</span>
                <span>{config.service_area}</span>
                {licenseCheck.status !== 'valid' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#14505F] font-semibold">{licenseCheck.label}</span>
                  </>
                )}
              </div>
              <h1 className="font-display font-extrabold text-[28px] sm:text-[36px] leading-[1.12] tracking-tight text-[#221113] text-balance">
                {config.business_name}
              </h1>
              <p className="mt-2 text-[15px] leading-[1.55] text-[#594F50] max-w-xl">{config.tagline}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#594F50] shrink-0">
              <span className="tabular-nums font-medium text-[#221113]">{config.phone_display}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleResetWizard}
                className="inline-flex items-center gap-1.5 text-[#594F50] hover:text-[#221113] underline underline-offset-4 decoration-[#D7D6D0] hover:decoration-[#221113] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Answers
              </button>
            </div>
          </section>
        ) : (
          <div className="bg-[#FFFFFF] border-b border-[#D7D6D0] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display font-bold text-[18px] leading-tight text-[#221113] truncate">
                  {config.business_name}
                </h1>
                {licenseCheck.status !== 'valid' && (
                  <span className="text-[11px] font-medium text-[#594F50] border border-[#D7D6D0] rounded-sm px-1.5 py-0.5 whitespace-nowrap shrink-0">
                    Unlicensed Demo
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#594F50] truncate mt-0.5">{config.tagline}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden sm:inline text-[12px] font-medium text-[#221113] tabular-nums whitespace-nowrap">
                {config.phone_display}
              </span>
              {!isUrlEmbed && (
                <button
                  type="button"
                  onClick={() => setEmbedMode(false)}
                  className="text-[12px] font-medium text-[#14505F] hover:text-[#0E3C47] whitespace-nowrap px-2.5 py-1 rounded-md border border-[#D7D6D0] bg-[#FFFFFF]"
                >
                  Exit Preview
                </button>
              )}
            </div>
          </div>
        )}

        {/* Domain / License Notice Banner (full studio mode only for mismatched non-empty keys) */}
        {!embedMode && licenseCheck.status === 'invalid' && (
          <div
            role="alert"
            className="mb-6 bg-[#FFFFFF] border border-[#E31C2F] rounded-md px-4 py-3 flex items-start gap-3 text-[13px]"
          >
            <AlertTriangle className="w-4 h-4 text-[#E31C2F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold text-[#E31C2F]">License domain mismatch: </span>
              <span className="text-[#221113]">{licenseCheck.detail}</span>
            </div>
          </div>
        )}

        {/* Core 2-Column Calculator Workspace */}
        <div className={embedMode ? 'p-4 sm:p-5' : ''}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Dynamic Multi-Step Wizard */}
          <section
            aria-label="Estimate calculator wizard"
            className="lg:col-span-7 bg-[#FFFFFF] border border-[#D7D6D0] rounded-lg overflow-hidden"
          >
            {/* Progress Track & Clickable Step Navigation */}
            <div className="px-6 pt-5 pb-4 border-b border-[#D7D6D0]">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[12px] font-semibold text-[#14505F] tabular-nums">
                  {isReviewStep
                    ? `Final Review · Step ${totalQuestionSteps + 1} of ${totalQuestionSteps + 1}`
                    : `Step ${currentStep + 1} of ${totalQuestionSteps + 1} · ${activeQuestion?.stepTitle}`}
                </span>
                <span className="text-[12px] text-[#594F50] tabular-nums">{progressPct}% complete</span>
              </div>

              {/* Clean Geometric Step Segments */}
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Wizard steps">
                {config.questions.map((q, idx) => {
                  const isCurrent = idx === currentStep;
                  const isDone = idx < currentStep;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`Go to step ${idx + 1}: ${q.stepTitle}`}
                      onClick={() => setCurrentStep(idx)}
                      className="group flex-1 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] rounded-sm"
                    >
                      <span
                        className={`block h-1.5 w-full rounded-[2px] transition-colors duration-150 ${
                          isCurrent
                            ? 'bg-[#14505F]'
                            : isDone
                              ? 'bg-[#221113]'
                              : 'bg-[#ECECE8] group-hover:bg-[#D7D6D0]'
                        }`}
                      />
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isReviewStep}
                  aria-label="Go to estimate review step"
                  onClick={() => setCurrentStep(reviewStepIndex)}
                  className="group flex-1 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] rounded-sm"
                >
                  <span
                    className={`block h-1.5 w-full rounded-[2px] transition-colors duration-150 ${
                      isReviewStep ? 'bg-[#14505F]' : 'bg-[#ECECE8] group-hover:bg-[#D7D6D0]'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Active Question or Review Body */}
            <div className="p-6 sm:p-7">
              {!isReviewStep && activeQuestion ? (
                <div>
                  <h2 className="font-display font-bold text-[22px] sm:text-[24px] leading-[1.22] text-[#221113] text-balance">
                    {activeQuestion.label}
                  </h2>
                  {activeQuestion.helpText && (
                    <p className="mt-2 text-[14px] leading-[1.55] text-[#594F50]">{activeQuestion.helpText}</p>
                  )}

                  {/* Radio Option Cards */}
                  {activeQuestion.type === 'radio' && (
                    <div
                      role="radiogroup"
                      aria-label={activeQuestion.label}
                      className="mt-6 space-y-3"
                    >
                      {activeQuestion.options.map((option) => {
                        const selected = answers[activeQuestion.id] === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => handleOptionChange(activeQuestion.id, option.value)}
                            className={`w-full text-left px-4 py-4 rounded-md border transition-colors duration-150 flex items-start justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-1 ${
                              selected
                                ? 'border-[#14505F] bg-[#F4F8F9]'
                                : 'border-[#D7D6D0] bg-[#FFFFFF] hover:border-[#221113]'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                aria-hidden="true"
                                className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                  selected ? 'border-[#14505F] bg-[#14505F]' : 'border-[#8D8586] bg-[#FFFFFF]'
                                }`}
                              >
                                {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#FFFFFF]" />}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[15px] font-semibold text-[#221113] leading-snug">
                                    {option.label}
                                  </span>
                                  {option.badge && option.urgent && (
                                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-none rounded-sm bg-[#E31C2F] text-[#FFFFFF]">
                                      {option.badge}
                                    </span>
                                  )}
                                  {option.badge && !option.urgent && option.tierRing && (
                                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium leading-none rounded-full border border-[#F99741] text-[#221113] bg-[#FFFFFF]">
                                      {option.badge}
                                    </span>
                                  )}
                                  {option.badge && !option.urgent && !option.tierRing && (
                                    <span className="text-[11px] font-medium text-[#14505F]">
                                      {option.badge}
                                    </span>
                                  )}
                                </div>
                                {option.description && (
                                  <p className="mt-1 text-[13px] leading-[1.45] text-[#594F50]">
                                    {option.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <span className="text-[13px] font-semibold text-[#221113] tabular-nums whitespace-nowrap shrink-0 mt-0.5">
                              {formatModifierLabel(option, currency)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Select Dropdown Input + Accessible Option Detail Preview */}
                  {activeQuestion.type === 'select' && (
                    <div className="mt-6">
                      <label
                        htmlFor={`select-${activeQuestion.id}`}
                        className="block text-[13px] font-medium text-[#221113] mb-2"
                      >
                        Choose an option
                      </label>
                      <div className="relative">
                        <select
                          id={`select-${activeQuestion.id}`}
                          value={answers[activeQuestion.id] ?? activeQuestion.options[0]?.value ?? ''}
                          onChange={(e) => handleOptionChange(activeQuestion.id, e.target.value)}
                          className="w-full appearance-none bg-[#FFFFFF] border border-[#221113] rounded-md px-4 py-3.5 pr-11 text-[15px] font-medium text-[#221113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-1 cursor-pointer"
                        >
                          {activeQuestion.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label} ({formatModifierLabel(opt, currency)})
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-4 h-4 text-[#221113] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      </div>

                      {/* Quick reference table of all options in this select step */}
                      <div className="mt-5 border-t border-[#D7D6D0]">
                        {activeQuestion.options.map((opt) => {
                          const active = answers[activeQuestion.id] === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleOptionChange(activeQuestion.id, opt.value)}
                              className={`w-full text-left py-3 px-2 border-b border-[#D7D6D0] flex items-center justify-between gap-4 transition-colors ${
                                active ? 'bg-[#F4F8F9]' : 'hover:bg-[#ECECE8]/50'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className={`text-[13.5px] ${active ? 'font-semibold text-[#14505F]' : 'font-medium text-[#221113]'}`}>
                                  {opt.label}
                                </p>
                                {opt.description && (
                                  <p className="text-[12px] text-[#594F50] mt-0.5">{opt.description}</p>
                                )}
                              </div>
                              <span className="text-[12.5px] font-semibold text-[#221113] tabular-nums whitespace-nowrap shrink-0">
                                {formatModifierLabel(opt, currency)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Final Estimate Review Step — Full Ballpark Shown BEFORE Contact Details */
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="text-[12px] font-semibold text-[#14505F]">
                      Instant Ballpark Estimate Ready
                    </span>
                    {estimate.hasUrgent && (
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-none rounded-sm bg-[#E31C2F] text-[#FFFFFF]">
                        Urgent Priority Selected
                      </span>
                    )}
                  </div>

                  <h2 className="font-display font-extrabold text-[32px] sm:text-[40px] leading-[1.08] tracking-tight text-[#221113] tabular-nums">
                    {formatMoney(estimate.low, currency)} – {formatMoney(estimate.high, currency)}
                  </h2>

                  <p className="mt-2 text-[14px] text-[#594F50]">
                    Rounded to the nearest {currency}25 using a ±{estimate.rangePct}% planning band around your{' '}
                    <span className="font-semibold text-[#221113] tabular-nums">
                      {formatMoney(estimate.subtotal, currency)}
                    </span>{' '}
                    baseline configuration.
                  </p>

                  {/* Full Selections Summary Table */}
                  <div className="mt-6 border-t border-[#D7D6D0]">
                    {estimate.breakdown.map((item, idx) => (
                      <div
                        key={item.questionId}
                        className="py-3.5 border-b border-[#D7D6D0] flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[12px] text-[#594F50]">
                            <span className="tabular-nums font-medium">{String(idx + 1).padStart(2, '0')}</span>
                            <span>{item.stepTitle}</span>
                            {item.urgent && (
                              <span className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold leading-none rounded-sm bg-[#E31C2F] text-[#FFFFFF]">
                                Emergency
                              </span>
                            )}
                          </div>
                          <p className="text-[14px] font-semibold text-[#221113] mt-0.5">{item.optionLabel}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[13px] font-semibold text-[#221113] tabular-nums block">
                            {item.modifierLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCurrentStep(idx)}
                            className="text-[12px] text-[#14505F] hover:text-[#0E3C47] underline underline-offset-2 mt-0.5"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* On-Site Verification Disclaimer */}
                  <p className="mt-5 text-[12.5px] leading-[1.55] text-[#594F50] bg-[#ECECE8]/65 px-4 py-3 rounded-md border border-[#D7D6D0]">
                    <span className="font-semibold text-[#221113]">On-site verification required: </span>
                    {config.disclaimer}
                  </p>

                  {/* Primary Action — Opens Lead Capture Drawer */}
                  <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenLeadDrawer}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-[14px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
                    >
                      <span>{config.cta_label}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleResetWizard}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 text-[13px] font-medium text-[#221113] border border-[#D7D6D0] hover:border-[#221113] rounded-md transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Start Over
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Wizard Footer Navigation */}
            <div className="px-6 sm:px-7 py-4 border-t border-[#D7D6D0] bg-[#FAF9F7] flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setCurrentStep((s) => Math.max(0, s - 1))}
                disabled={currentStep === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium text-[#221113] rounded-md border border-[#D7D6D0] bg-[#FFFFFF] hover:border-[#221113] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back
              </button>

              {!isReviewStep ? (
                <button
                  type="button"
                  onClick={() => setCurrentStep((s) => Math.min(reviewStepIndex, s + 1))}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
                >
                  <span>{currentStep === totalQuestionSteps - 1 ? 'Review Estimate' : 'Continue'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenLeadDrawer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-[#FFFFFF] bg-[#14505F] hover:bg-[#0E3C47] rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
                >
                  <span>Send Quote Request</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </section>

          {/* Right Column: Live Instant Estimate Summary (Always Visible Before Contact Form) */}
          <aside
            aria-label="Live ballpark estimate summary"
            className="lg:col-span-5 lg:sticky lg:top-6 bg-[#FFFFFF] border border-[#D7D6D0] rounded-lg p-6"
          >
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#D7D6D0]">
              <span className="text-[12px] font-semibold text-[#594F50]">Live Ballpark Estimate</span>
              <span className="text-[12px] font-medium text-[#14505F] tabular-nums">±{estimate.rangePct}% range</span>
            </div>

            <div className="mt-5">
              <div className="font-display font-extrabold text-[30px] sm:text-[34px] leading-[1.1] tracking-tight text-[#221113] tabular-nums">
                {formatMoney(estimate.low, currency)} – {formatMoney(estimate.high, currency)}
              </div>
              <p className="mt-1.5 text-[12.5px] text-[#594F50]">
                Instant estimate before contact details · Rounded to nearest {currency}25
              </p>

              {/* Geometric Range Indicator Bar */}
              <div className="mt-5" aria-hidden="true">
                <div className="relative h-2 bg-[#ECECE8] rounded-[2px] overflow-hidden">
                  <div className="absolute inset-y-0 left-[14%] right-[14%] bg-[#14505F] rounded-[2px]" />
                  <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-[#FFFFFF]" />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-[#594F50] tabular-nums">
                  <span>Low: {formatMoney(estimate.low, currency)}</span>
                  <span className="text-[#221113] font-medium">Mid: {formatMoney(estimate.subtotal, currency)}</span>
                  <span>High: {formatMoney(estimate.high, currency)}</span>
                </div>
              </div>
            </div>

            {/* Compact Calculation Math Summary */}
            <dl className="mt-6 pt-4 border-t border-[#D7D6D0] space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#594F50]">Base scope allowance</dt>
                <dd className="font-medium text-[#221113] tabular-nums">{formatMoney(estimate.baseTotal, currency)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#594F50]">Size / scale multiplier</dt>
                <dd className="font-medium text-[#221113] tabular-nums">×{estimate.multiplier.toFixed(2)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#594F50]">Selected upgrades &amp; options</dt>
                <dd className="font-medium text-[#221113] tabular-nums">
                  {estimate.addTotal >= 0 ? '+' : '-'}
                  {formatMoney(Math.abs(estimate.addTotal), currency)}
                </dd>
              </div>
            </dl>

            {/* Current Selections Quick Jump List */}
            <div className="mt-5 pt-4 border-t border-[#D7D6D0]">
              <p className="text-[12px] font-semibold text-[#221113] mb-2.5">Selected inputs</p>
              <ul className="space-y-2">
                {estimate.breakdown.map((item, idx) => (
                  <li key={item.questionId} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(idx)}
                      className="text-left text-[#594F50] hover:text-[#14505F] transition-colors truncate max-w-[68%]"
                    >
                      <span className="tabular-nums text-[#221113] font-medium mr-1.5">{idx + 1}.</span>
                      {item.optionLabel}
                    </button>
                    <span className="text-[#221113] font-medium tabular-nums shrink-0">
                      {item.modifierLabel}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {estimate.hasUrgent && (
              <div className="mt-4 pt-3 border-t border-[#D7D6D0] flex items-center gap-2 text-[12px] font-medium text-[#E31C2F]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Emergency / urgent dispatch item included.</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleOpenLeadDrawer}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-[14px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
            >
              <span>{config.cta_label}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <p className="mt-3 text-[11.5px] leading-[1.5] text-[#594F50]">
              No payment or obligation. Final quote verified on site by {config.business_name}.
            </p>
          </aside>
        </div>
        </div>
      </main>

      {/* Mobile Compact Estimate Action Bar (< 15% viewport height) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-[#FFFFFF] border-t border-[#D7D6D0] px-4 py-3 flex items-center justify-between gap-3 z-20">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#594F50] leading-none">Ballpark Estimate</div>
          <div className="font-display font-extrabold text-[17px] text-[#221113] tabular-nums leading-tight mt-0.5 truncate">
            {formatMoney(estimate.low, currency)} – {formatMoney(estimate.high, currency)}
          </div>
        </div>
        <button
          type="button"
          onClick={handleOpenLeadDrawer}
          className="px-4 py-2.5 text-[13px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md whitespace-nowrap shrink-0"
        >
          Request Quote
        </button>
      </div>

      {/* Footer */}
      {!embedMode ? (
        <footer className="border-t border-[#D7D6D0] bg-[#FFFFFF] mt-auto">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-[12.5px] text-[#594F50]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display font-bold text-[#221113]">CreativeTech.Studio</span>
              <span aria-hidden="true">·</span>
              <span>creativetech.studio</span>
              <span aria-hidden="true">·</span>
              <span>{config.license_note}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setEmbedMode(true)}
                className="inline-flex items-center gap-1.5 text-[#14505F] hover:text-[#0E3C47] font-medium transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Preview Embed Mode
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfigTab('leads');
                  setConfigDrawerOpen(true);
                }}
                className="text-[#221113] hover:text-[#14505F] font-medium transition-colors whitespace-nowrap tabular-nums"
              >
                Captured Leads ({leads.length})
              </button>
            </div>
          </div>
        </footer>
      ) : (
        <footer className="w-full px-4 sm:px-5 py-3 border-t border-[#D7D6D0] bg-[#FFFFFF] text-[11.5px] text-[#594F50] flex flex-wrap items-center justify-between gap-2">
          <span>{config.license_note}</span>
          <span>
            {licenseCheck.status === 'valid' ? config.business_name : 'Unlicensed Demo · Powered by CreativeTech.Studio'}
          </span>
        </footer>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* Lead-Capture Drawer                                                 */}
      {/* ------------------------------------------------------------------- */}
      {leadDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="lead-drawer-title">
          <div
            className="fixed inset-0 bg-[#221113]/45 transition-opacity"
            onClick={() => setLeadDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[460px] bg-[#FFFFFF] h-full overflow-y-auto border-l border-[#D7D6D0] flex flex-col">
            <div className="px-6 py-5 border-b border-[#D7D6D0] flex items-start justify-between gap-4">
              <div>
                <h2 id="lead-drawer-title" className="font-display font-bold text-[20px] text-[#221113]">
                  Lock In Your Estimate
                </h2>
                <p className="text-[13px] text-[#594F50] mt-0.5">{config.business_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setLeadDrawerOpen(false)}
                aria-label="Close lead capture drawer"
                className="p-1.5 rounded-md text-[#594F50] hover:text-[#221113] hover:bg-[#ECECE8] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex-1">
              {/* Estimate Recap Band */}
              <div className="bg-[#ECECE8]/70 border border-[#D7D6D0] rounded-md px-4 py-3.5 mb-6 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-medium text-[#594F50]">Ballpark Range (±{estimate.rangePct}%)</div>
                  <div className="font-display font-extrabold text-[22px] text-[#221113] tabular-nums leading-tight mt-0.5">
                    {formatMoney(estimate.low, currency)} – {formatMoney(estimate.high, currency)}
                  </div>
                </div>
                {estimate.hasUrgent && (
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-sm bg-[#E31C2F] text-[#FFFFFF] shrink-0">
                    Emergency
                  </span>
                )}
              </div>

              {!submittedPayload ? (
                <form onSubmit={handleLeadSubmit} noValidate className="space-y-4">
                  <div>
                    <label htmlFor="lead-name" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                      Full Name <span className="text-[#E31C2F]">*</span>
                    </label>
                    <input
                      ref={leadFirstInputRef}
                      id="lead-name"
                      type="text"
                      value={leadName}
                      onChange={(e) => {
                        setLeadName(e.target.value);
                        if (leadErrors.name) setLeadErrors((p) => ({ ...p, name: undefined }));
                      }}
                      placeholder="Jordan Miller"
                      className={`w-full px-3.5 py-2.5 text-[14px] text-[#221113] bg-[#FFFFFF] rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] ${
                        leadErrors.name ? 'border-[#E31C2F]' : 'border-[#D7D6D0] focus:border-[#14505F]'
                      }`}
                    />
                    {leadErrors.name && (
                      <p role="alert" className="mt-1 text-[12px] font-medium text-[#E31C2F]">
                        {leadErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="lead-phone" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                      Phone Number <span className="text-[#E31C2F]">*</span>
                    </label>
                    <input
                      id="lead-phone"
                      type="tel"
                      value={leadPhone}
                      onChange={(e) => {
                        setLeadPhone(e.target.value);
                        if (leadErrors.phone) setLeadErrors((p) => ({ ...p, phone: undefined }));
                      }}
                      placeholder="(555) 123-4567"
                      className={`w-full px-3.5 py-2.5 text-[14px] text-[#221113] bg-[#FFFFFF] rounded-md border tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] ${
                        leadErrors.phone ? 'border-[#E31C2F]' : 'border-[#D7D6D0] focus:border-[#14505F]'
                      }`}
                    />
                    {leadErrors.phone && (
                      <p role="alert" className="mt-1 text-[12px] font-medium text-[#E31C2F]">
                        {leadErrors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="lead-email" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                      Email Address <span className="text-[#E31C2F]">*</span>
                    </label>
                    <input
                      id="lead-email"
                      type="email"
                      value={leadEmail}
                      onChange={(e) => {
                        setLeadEmail(e.target.value);
                        if (leadErrors.email) setLeadErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder="jordan@example.com"
                      className={`w-full px-3.5 py-2.5 text-[14px] text-[#221113] bg-[#FFFFFF] rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] ${
                        leadErrors.email ? 'border-[#E31C2F]' : 'border-[#D7D6D0] focus:border-[#14505F]'
                      }`}
                    />
                    {leadErrors.email && (
                      <p role="alert" className="mt-1 text-[12px] font-medium text-[#E31C2F]">
                        {leadErrors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="lead-notes" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                      Project Notes <span className="text-[#594F50] font-normal">(optional)</span>
                    </label>
                    <textarea
                      id="lead-notes"
                      rows={3}
                      value={leadNotes}
                      onChange={(e) => setLeadNotes(e.target.value)}
                      placeholder="Gate codes, equipment model age, preferred call window..."
                      className="w-full px-3.5 py-2.5 text-[14px] text-[#221113] bg-[#FFFFFF] rounded-md border border-[#D7D6D0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] resize-y"
                    />
                  </div>

                  <p className="text-[12px] leading-[1.5] text-[#594F50]">
                    {isPlaceholderWebhook(config.webhook_url)
                      ? 'Demo Mode active: webhook_url is blank or a placeholder, so this submission will be previewed and logged to your browser localStorage.'
                      : `Submitting posts structured JSON to ${config.webhook_url}.`}
                  </p>

                  <button
                    type="submit"
                    disabled={submittingLead}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-[14px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] disabled:opacity-60 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
                  >
                    <span>{submittingLead ? 'Submitting...' : 'Submit Quote Request'}</span>
                    {!submittingLead && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="border border-[#14505F] bg-[#F4F8F9] rounded-md px-4 py-3.5 flex items-start gap-3">
                    <Check className="w-5 h-5 text-[#14505F] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-[13.5px]">
                      <p className="font-semibold text-[#221113]">
                        {submittedPayload.mode === 'live'
                          ? 'Quote request transmitted'
                          : 'Quote request captured (Demo Mode)'}
                      </p>
                      <p className="text-[#594F50] mt-0.5">
                        Saved to your local lead log under ID{' '}
                        <span className="font-mono text-[#221113]">{submittedPayload.id}</span>.
                      </p>
                    </div>
                  </div>

                  {webhookWarning && (
                    <div
                      role="alert"
                      className="border border-[#E31C2F] bg-[#FFFFFF] rounded-md px-4 py-3 text-[12.5px] text-[#E31C2F]"
                    >
                      {webhookWarning}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[12.5px] font-semibold text-[#221113]">
                        {submittedPayload.mode === 'live' ? 'Submitted JSON Payload' : 'Demo Mode Payload Preview'}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(JSON.stringify(submittedPayload, null, 2), 'payload')}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#14505F] hover:text-[#0E3C47]"
                      >
                        {copiedId === 'payload' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'payload' ? 'Copied' : 'Copy JSON'}</span>
                      </button>
                    </div>
                    <pre className="bg-[#ECECE8] border border-[#D7D6D0] rounded-md p-3.5 text-[11.5px] leading-[1.45] font-mono text-[#221113] overflow-x-auto max-h-[300px]">
                      {JSON.stringify(submittedPayload, null, 2)}
                    </pre>
                  </div>

                  <button
                    type="button"
                    onClick={handlePrintSummary}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13.5px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] focus-visible:ring-offset-2"
                  >
                    <Printer className="w-4 h-4" aria-hidden="true" />
                    <span>Print / Save Estimate Summary</span>
                  </button>

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    {!isUrlEmbed && (
                      <button
                        type="button"
                        onClick={() => {
                          setLeadDrawerOpen(false);
                          setConfigTab('leads');
                          setConfigDrawerOpen(true);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold text-[#FFFFFF] bg-[#14505F] hover:bg-[#0E3C47] rounded-md"
                      >
                        <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                        <span>View Lead Log &amp; CSV</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLeadDrawerOpen(false)}
                      className={`${isUrlEmbed ? 'w-full' : ''} px-4 py-2.5 text-[13px] font-medium text-[#221113] border border-[#D7D6D0] hover:border-[#221113] rounded-md`}
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* White-Label Config & License Drawer                                 */}
      {/* ------------------------------------------------------------------- */}
      {!isUrlEmbed && configDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="config-drawer-title"
        >
          <div
            className="fixed inset-0 bg-[#221113]/45 transition-opacity"
            onClick={() => setConfigDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[660px] bg-[#FFFFFF] h-full overflow-y-auto border-l border-[#D7D6D0] flex flex-col">
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-[#D7D6D0] flex items-start justify-between gap-4">
              <div>
                <h2 id="config-drawer-title" className="font-display font-bold text-[20px] text-[#221113]">
                  White-Label Config &amp; License
                </h2>
                <p className="text-[13px] text-[#594F50] mt-0.5">
                  Customize JSON presets, domain allowlists, captured leads, and embed snippets.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigDrawerOpen(false)}
                aria-label="Close config drawer"
                className="p-1.5 rounded-md text-[#594F50] hover:text-[#221113] hover:bg-[#ECECE8] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segmented Drawer Tabs */}
            <div className="px-6 py-3 border-b border-[#D7D6D0] bg-[#FAF9F7]">
              <div className="inline-flex items-center gap-1 p-1 bg-[#ECECE8] rounded-md" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={configTab === 'json'}
                  onClick={() => setConfigTab('json')}
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-[4px] whitespace-nowrap transition-colors ${
                    configTab === 'json'
                      ? 'bg-[#FFFFFF] text-[#221113] border border-[#D7D6D0]'
                      : 'text-[#594F50] hover:text-[#221113] border border-transparent'
                  }`}
                >
                  Live JSON Editor
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={configTab === 'license'}
                  onClick={() => setConfigTab('license')}
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-[4px] whitespace-nowrap transition-colors ${
                    configTab === 'license'
                      ? 'bg-[#FFFFFF] text-[#221113] border border-[#D7D6D0]'
                      : 'text-[#594F50] hover:text-[#221113] border border-transparent'
                  }`}
                >
                  License &amp; Domain
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={configTab === 'leads'}
                  onClick={() => setConfigTab('leads')}
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-[4px] whitespace-nowrap tabular-nums transition-colors ${
                    configTab === 'leads'
                      ? 'bg-[#FFFFFF] text-[#221113] border border-[#D7D6D0]'
                      : 'text-[#594F50] hover:text-[#221113] border border-transparent'
                  }`}
                >
                  Leads ({leads.length}) &amp; Embed
                </button>
              </div>
            </div>

            {/* Tab Panels */}
            <div className="p-6 flex-1 space-y-6">
              {/* Tab 1: Live JSON Editor */}
              {configTab === 'json' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] text-[#594F50]">
                      Active preset:{' '}
                      <span className="font-semibold text-[#221113]">{config.presetLabel || config.id}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleApplyJson}
                        className="px-3.5 py-1.5 text-[12.5px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md whitespace-nowrap"
                      >
                        Apply JSON
                      </button>
                      <button
                        type="button"
                        onClick={handleResetJson}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-[#221113] border border-[#D7D6D0] hover:border-[#221113] rounded-md whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadJson}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-[#14505F] border border-[#14505F] hover:bg-[#F4F8F9] rounded-md whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download JSON
                      </button>
                    </div>
                  </div>

                  {jsonError && (
                    <div
                      role="alert"
                      className="border border-[#E31C2F] bg-[#FFFFFF] rounded-md px-3.5 py-2.5 text-[12.5px] font-medium text-[#E31C2F]"
                    >
                      {jsonError}
                    </div>
                  )}

                  {jsonNotice && (
                    <div className="border border-[#14505F] bg-[#F4F8F9] rounded-md px-3.5 py-2.5 text-[12.5px] font-medium text-[#14505F]">
                      {jsonNotice}
                    </div>
                  )}

                  <textarea
                    aria-label="White-label JSON configuration editor"
                    spellCheck={false}
                    value={jsonDraft}
                    onChange={(e) => {
                      setJsonDraft(e.target.value);
                      if (jsonError) setJsonError(null);
                      if (jsonNotice) setJsonNotice(null);
                    }}
                    className="w-full h-[460px] p-4 font-mono text-[12px] leading-[1.5] text-[#221113] bg-[#FAF9F7] border border-[#D7D6D0] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F] resize-y"
                  />

                  <p className="text-[12px] text-[#594F50] leading-[1.5]">
                    Supports <code className="font-mono text-[#221113]">radio</code> and{' '}
                    <code className="font-mono text-[#221113]">select</code> questions with{' '}
                    <code className="font-mono text-[#221113]">base</code>,{' '}
                    <code className="font-mono text-[#221113]">add</code>, and{' '}
                    <code className="font-mono text-[#221113]">mult</code> modifiers. Set{' '}
                    <code className="font-mono text-[#221113]">webhook_url</code> to your CRM, Zapier, or Make endpoint
                    for live POST delivery.
                  </p>
                </div>
              )}

              {/* Tab 2: License & Domain Signature Verification */}
              {configTab === 'license' && (
                <div className="space-y-6">
                  <div
                    className={`rounded-md border px-4 py-3.5 flex items-start gap-3 ${
                      licenseCheck.status === 'invalid'
                        ? 'border-[#E31C2F] bg-[#FFFFFF]'
                        : 'border-[#14505F] bg-[#F4F8F9]'
                    }`}
                  >
                    {licenseCheck.status === 'invalid' ? (
                      <AlertTriangle className="w-5 h-5 text-[#E31C2F] shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="w-5 h-5 text-[#14505F] shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="text-[13px]">
                      <div
                        className={`font-semibold ${
                          licenseCheck.status === 'invalid' ? 'text-[#E31C2F]' : 'text-[#221113]'
                        }`}
                      >
                        {licenseCheck.label}
                      </div>
                      <p className="text-[#594F50] mt-0.5">{licenseCheck.detail}</p>
                      <div className="mt-2 text-[12px] text-[#594F50]">
                        Normalized hostname:{' '}
                        <code className="font-mono text-[#221113] font-medium">{licenseCheck.normalizedHost}</code>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label htmlFor="license-key-input" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                        Domain License Key
                      </label>
                      <input
                        id="license-key-input"
                        type="text"
                        value={licenseDraft}
                        onChange={(e) => setLicenseDraft(e.target.value)}
                        placeholder="CTS-XXXX-XXXX-XXXX"
                        className="w-full px-3.5 py-2.5 text-[14px] font-mono uppercase text-[#221113] bg-[#FFFFFF] border border-[#D7D6D0] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F]"
                      />
                      <p className="mt-1.5 text-[12px] text-[#594F50]">
                        Each key is deterministically paired with one normalized domain (strips{' '}
                        <code className="font-mono text-[#221113]">https://</code> and{' '}
                        <code className="font-mono text-[#221113]">www.</code>). Pass via{' '}
                        <code className="font-mono text-[#221113]">&amp;license=KEY</code> in embed URLs or set{' '}
                        <code className="font-mono text-[#221113]">license_key</code> in JSON config.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleSaveLicense}
                        className="px-4 py-2 text-[13px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md"
                      >
                        Verify &amp; Save Key
                      </button>
                      <button
                        type="button"
                        onClick={handleResetLicense}
                        className="px-4 py-2 text-[13px] font-medium text-[#221113] border border-[#D7D6D0] hover:border-[#221113] rounded-md"
                      >
                        Clear Key
                      </button>
                      {licenseSavedNotice && (
                        <span className="text-[12.5px] font-medium text-[#14505F]">{licenseSavedNotice}</span>
                      )}
                    </div>
                  </div>

                  {/* Owner-Only Buyer License Key Generator */}
                  {showOwnerGenerator && (
                    <section className="pt-6 border-t border-[#D7D6D0] space-y-4">
                      <div className="flex items-start gap-2.5">
                        <KeyRound className="w-4 h-4 text-[#14505F] shrink-0 mt-1" aria-hidden="true" />
                        <div>
                          <h3 className="font-display font-bold text-[16px] text-[#221113]">
                            Generate Buyer License Key
                          </h3>
                          <p className="text-[12.5px] text-[#594F50] mt-0.5">
                            Owner tool visible only on localhost, 127.0.0.1, ai.studio, and creativetech.studio.
                          </p>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="gen-domain-input" className="block text-[13px] font-medium text-[#221113] mb-1.5">
                          Client Domain
                        </label>
                        <input
                          id="gen-domain-input"
                          type="text"
                          value={genDomainInput}
                          onChange={(e) => setGenDomainInput(e.target.value)}
                          placeholder="https://www.apexclimate.com"
                          className="w-full px-3.5 py-2.5 text-[14px] font-mono text-[#221113] bg-[#FFFFFF] border border-[#D7D6D0] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14505F]"
                        />
                        {normalizedGenDomain && (
                          <p className="mt-1.5 text-[12px] text-[#594F50]">
                            Normalized domain:{' '}
                            <code className="font-mono text-[#221113] font-medium">{normalizedGenDomain}</code>
                          </p>
                        )}
                      </div>

                      {generatedKey && (
                        <div className="bg-[#FAF9F7] border border-[#D7D6D0] rounded-md p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-[11.5px] font-medium text-[#594F50]">Issued License Key</div>
                              <div className="font-mono font-semibold text-[18px] text-[#221113] tracking-wide tabular-nums mt-0.5">
                                {generatedKey}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(generatedKey, 'gen-key')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-[#FFFFFF] bg-[#14505F] hover:bg-[#0E3C47] rounded-md whitespace-nowrap"
                            >
                              {copiedId === 'gen-key' ? (
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{copiedId === 'gen-key' ? 'Copied Key' : 'Copy Key'}</span>
                            </button>
                          </div>

                          <div className="pt-2.5 border-t border-[#D7D6D0] flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                const clientEmbed = `<iframe\n  src="${baseOrigin}?preset=${encodeURIComponent(presetKey)}&embed=1&license=${generatedKey}"\n  title="${config.business_name} Instant Estimate"\n  style="width:100%;height:780px;border:0;display:block;background:#ECECE8;"\n  loading="lazy"\n></iframe>`;
                                copyText(clientEmbed, 'gen-embed');
                              }}
                              className="text-[12.5px] font-medium text-[#14505F] hover:text-[#0E3C47] underline underline-offset-4"
                            >
                              {copiedId === 'gen-embed'
                                ? 'Copied licensed iframe snippet'
                                : 'Copy licensed iframe embed snippet'}
                            </button>
                            {normalizedGenDomain === licenseCheck.normalizedHost && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLicenseDraft(generatedKey);
                                  setLicense({ licenseKey: generatedKey });
                                  try {
                                    window.localStorage.setItem(
                                      STORAGE_LICENSE_KEY,
                                      JSON.stringify({ licenseKey: generatedKey })
                                    );
                                  } catch {
                                    // ignore
                                  }
                                  setLicenseSavedNotice('Applied key for current host.');
                                  window.setTimeout(() => setLicenseSavedNotice(null), 2200);
                                }}
                                className="text-[12.5px] font-medium text-[#221113] hover:text-[#14505F] underline underline-offset-4"
                              >
                                Apply to this host
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )}

              {/* Tab 3: Captured Leads CSV + Embed Snippets */}
              {configTab === 'leads' && (
                <div className="space-y-8">
                  {/* Leads Log */}
                  <section>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <div>
                        <h3 className="font-display font-bold text-[16px] text-[#221113]">Captured Leads Log</h3>
                        <p className="text-[12.5px] text-[#594F50]">
                          Stored locally in browser storage for demo review and CSV export.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          disabled={leads.length === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-[#FFFFFF] bg-[#14505F] hover:bg-[#0E3C47] disabled:opacity-40 disabled:cursor-not-allowed rounded-md whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Export CSV
                        </button>
                        {leads.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearLeads}
                            aria-label="Clear captured leads log"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12.5px] font-medium text-[#E31C2F] border border-[#D7D6D0] hover:border-[#E31C2F] rounded-md whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {leads.length === 0 ? (
                      <div className="border border-[#D7D6D0] bg-[#FAF9F7] rounded-md px-4 py-8 text-center">
                        <p className="text-[13.5px] font-medium text-[#221113]">No leads captured yet</p>
                        <p className="text-[12.5px] text-[#594F50] mt-1">
                          Submit a test quote request from the calculator to preview the JSON payload and populate CSV
                          export.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setConfigDrawerOpen(false);
                            handleOpenLeadDrawer();
                          }}
                          className="mt-4 px-4 py-2 text-[12.5px] font-semibold text-[#FFFFFF] bg-[#221113] hover:bg-[#351B1E] rounded-md"
                        >
                          Open Quote Form
                        </button>
                      </div>
                    ) : (
                      <div className="border border-[#D7D6D0] rounded-md overflow-x-auto">
                        <table className="w-full text-left text-[12.5px] border-collapse">
                          <thead>
                            <tr className="bg-[#FAF9F7] border-b border-[#D7D6D0] text-[#594F50]">
                              <th className="py-2.5 px-3 font-medium">Contact</th>
                              <th className="py-2.5 px-3 font-medium">Preset</th>
                              <th className="py-2.5 px-3 font-medium text-right">Estimate Range</th>
                              <th className="py-2.5 px-3 font-medium">Mode</th>
                            </tr>
                          </thead>
                          <tbody>
                            {leads.map((lead) => (
                              <tr key={lead.id} className="border-b border-[#D7D6D0] last:border-b-0">
                                <td className="py-2.5 px-3 align-top">
                                  <div className="font-semibold text-[#221113]">{lead.contact.name}</div>
                                  <div className="text-[#594F50] tabular-nums">{lead.contact.phone}</div>
                                  <div className="text-[#594F50]">{lead.contact.email}</div>
                                </td>
                                <td className="py-2.5 px-3 align-top text-[#221113]">{lead.preset_id}</td>
                                <td className="py-2.5 px-3 align-top text-right font-semibold text-[#221113] tabular-nums whitespace-nowrap">
                                  {formatMoney(lead.estimate.low)} – {formatMoney(lead.estimate.high)}
                                </td>
                                <td className="py-2.5 px-3 align-top text-[#594F50]">
                                  {lead.mode === 'live' ? 'Live POST' : 'Demo Log'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  {/* Embed Snippets */}
                  <section className="pt-6 border-t border-[#D7D6D0] space-y-4">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-[#14505F]" aria-hidden="true" />
                      <h3 className="font-display font-bold text-[16px] text-[#221113]">
                        WordPress &amp; WooCommerce Embed Snippets
                      </h3>
                    </div>
                    <p className="text-[12.5px] text-[#594F50]">
                      Uses <code className="font-mono text-[#221113]">?preset={presetKey}&amp;embed=1</code> to strip
                      studio chrome inside product demos and client landing pages.
                    </p>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[12.5px] font-semibold text-[#221113]">Responsive iframe snippet</span>
                        <button
                          type="button"
                          onClick={() => copyText(iframeSnippet, 'iframe')}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#14505F] hover:text-[#0E3C47]"
                        >
                          {copiedId === 'iframe' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === 'iframe' ? 'Copied' : 'Copy iframe'}</span>
                        </button>
                      </div>
                      <pre className="p-3 bg-[#FAF9F7] border border-[#D7D6D0] rounded-md font-mono text-[11.5px] leading-[1.45] text-[#221113] overflow-x-auto">
                        {iframeSnippet}
                      </pre>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[12.5px] font-semibold text-[#221113]">Drop-in script loader</span>
                        <button
                          type="button"
                          onClick={() => copyText(scriptSnippet, 'script')}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#14505F] hover:text-[#0E3C47]"
                        >
                          {copiedId === 'script' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === 'script' ? 'Copied' : 'Copy script'}</span>
                        </button>
                      </div>
                      <pre className="p-3 bg-[#FAF9F7] border border-[#D7D6D0] rounded-md font-mono text-[11.5px] leading-[1.45] text-[#221113] overflow-x-auto">
                        {scriptSnippet}
                      </pre>
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfigDrawerOpen(false);
                          setEmbedMode(true);
                        }}
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#14505F] hover:text-[#0E3C47] underline underline-offset-4"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Preview this preset in embed mode</span>
                      </button>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* Print-Friendly Customer Estimate Summary Sheet                      */}
      {/* ------------------------------------------------------------------- */}
      <article className="hidden print:block bg-[#FFFFFF] text-[#221113] max-w-[780px] mx-auto font-sans">
        <header className="pb-5 border-b-2 border-[#221113] flex items-start justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold text-[#14505F] uppercase tracking-[0.08em]">
              {config.trade_category} · Estimate Summary
            </p>
            <h1 className="font-display font-extrabold text-[26px] leading-tight text-[#221113] mt-1">
              {submittedPayload?.business_name || config.business_name}
            </h1>
            <p className="text-[12.5px] text-[#594F50] mt-1">
              {config.service_area} · {config.phone_display}
            </p>
          </div>
          <div className="text-right text-[12px] text-[#594F50] shrink-0">
            <div className="font-semibold text-[#221113]">
              Date: {new Date(submittedPayload?.submitted_at || Date.now()).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </div>
            {submittedPayload && (
              <div className="font-mono text-[11px] mt-1 text-[#221113]">Ref: {submittedPayload.id}</div>
            )}
          </div>
        </header>

        {/* Ballpark Estimate Highlight Box */}
        <section className="mt-6 border border-[#D7D6D0] rounded-md p-5 bg-[#FAF9F7] flex items-center justify-between gap-6">
          <div>
            <div className="text-[11.5px] font-semibold text-[#14505F]">
              Ballpark Estimate Range (±{submittedPayload?.estimate.range_pct ?? estimate.rangePct}% · Rounded to Nearest {currency}25)
            </div>
            <div className="font-display font-extrabold text-[34px] leading-[1.1] text-[#221113] tabular-nums mt-1">
              {formatMoney(submittedPayload?.estimate.low ?? estimate.low, currency)} –{' '}
              {formatMoney(submittedPayload?.estimate.high ?? estimate.high, currency)}
            </div>
          </div>
          <div className="text-right text-[12px] text-[#594F50] tabular-nums shrink-0">
            <div>Planning Midpoint</div>
            <div className="font-semibold text-[16px] text-[#221113]">
              {formatMoney(submittedPayload?.estimate.midpoint ?? estimate.subtotal, currency)}
            </div>
          </div>
        </section>

        {/* Customer Contact Details */}
        {submittedPayload && (
          <section className="mt-6">
            <h2 className="font-display font-bold text-[13px] text-[#221113] pb-2 border-b border-[#D7D6D0]">
              Prepared For
            </h2>
            <div className="mt-3 grid grid-cols-3 gap-4 text-[12.5px]">
              <div>
                <div className="text-[#594F50]">Name</div>
                <div className="font-semibold text-[#221113] mt-0.5">{submittedPayload.contact.name}</div>
              </div>
              <div>
                <div className="text-[#594F50]">Phone</div>
                <div className="font-semibold text-[#221113] tabular-nums mt-0.5">{submittedPayload.contact.phone}</div>
              </div>
              <div>
                <div className="text-[#594F50]">Email</div>
                <div className="font-semibold text-[#221113] mt-0.5 break-all">{submittedPayload.contact.email}</div>
              </div>
            </div>
            {submittedPayload.contact.notes && (
              <div className="mt-3 text-[12.5px]">
                <div className="text-[#594F50]">Customer Notes</div>
                <p className="text-[#221113] mt-0.5 leading-[1.5]">{submittedPayload.contact.notes}</p>
              </div>
            )}
          </section>
        )}

        {/* Itemized Selections */}
        <section className="mt-6">
          <h2 className="font-display font-bold text-[13px] text-[#221113] pb-2 border-b border-[#D7D6D0]">
            Selected Project Specifications
          </h2>
          <table className="w-full text-left text-[12.5px] border-collapse mt-1">
            <thead>
              <tr className="border-b border-[#D7D6D0] text-[#594F50]">
                <th className="py-2 pr-3 font-medium w-10">#</th>
                <th className="py-2 pr-3 font-medium">Category</th>
                <th className="py-2 pr-3 font-medium">Selected Option</th>
                <th className="py-2 font-medium text-right whitespace-nowrap">Adjustment</th>
              </tr>
            </thead>
            <tbody>
              {(submittedPayload?.answers ||
                estimate.breakdown.map((b) => ({
                  question_id: b.questionId,
                  step: b.stepTitle,
                  label: b.optionLabel,
                  modifier: b.modifierLabel,
                }))
              ).map((item, idx) => (
                <tr key={item.question_id} className="border-b border-[#ECECE8]">
                  <td className="py-2.5 pr-3 text-[#594F50] tabular-nums">{String(idx + 1).padStart(2, '0')}</td>
                  <td className="py-2.5 pr-3 font-medium text-[#594F50] whitespace-nowrap">{item.step}</td>
                  <td className="py-2.5 pr-3 font-semibold text-[#221113]">{item.label}</td>
                  <td className="py-2.5 font-semibold text-[#221113] text-right tabular-nums whitespace-nowrap">
                    {item.modifier}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* On-Site Verification Disclaimer */}
        <section className="mt-6 border border-[#D7D6D0] rounded-md px-4 py-3.5 text-[11.5px] leading-[1.55] text-[#594F50]">
          <span className="font-semibold text-[#221113]">On-site verification disclaimer: </span>
          {config.disclaimer}
        </section>

        <footer className="mt-8 pt-3 border-t border-[#D7D6D0] flex items-center justify-between text-[11px] text-[#594F50]">
          <span>{config.license_note}</span>
          <span>
            {submittedPayload?.business_name || config.business_name} · {config.phone_display}
          </span>
        </footer>
      </article>
    </div>
  );
}
