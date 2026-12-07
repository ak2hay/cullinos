/** India GST preset tax groups for restaurants (idempotent ensure). */
export type PresetRate = { name: string; rate: number; type: string };

export type TaxPreset = {
  name: string;
  isInclusive: boolean;
  rates: PresetRate[];
};

export const RESTAURANT_TAX_PRESET_NAME = "Restaurant (5%)";

/** Business types whose food sales default to restaurant-service GST (5%). Bars (liquor is
 *  outside GST) and catering (own rate) must pick a default themselves. */
const RESTAURANT_SERVICE_TYPES = new Set(["restaurant", "cafe", "food_truck", "bakery", "qsr", "cloud_kitchen"]);

/** Preset name to use as the org default, or null when the owner must choose. */
export function defaultPresetNameFor(businessType: string | null | undefined): string | null {
  return RESTAURANT_SERVICE_TYPES.has(businessType ?? "restaurant") ? RESTAURANT_TAX_PRESET_NAME : null;
}

export const INDIA_TAX_PRESETS: TaxPreset[] = [
  {
    name: "Restaurant (5%)",
    isInclusive: false,
    rates: [
      { name: "CGST", rate: 2.5, type: "CGST" },
      { name: "SGST", rate: 2.5, type: "SGST" },
    ],
  },
  {
    name: "Hotel restaurant (room tariff ≥₹7,500) (18%)",
    isInclusive: false,
    rates: [
      { name: "CGST", rate: 9, type: "CGST" },
      { name: "SGST", rate: 9, type: "SGST" },
    ],
  },
  {
    name: "Packaged food (18%)",
    isInclusive: false,
    rates: [
      { name: "CGST", rate: 9, type: "CGST" },
      { name: "SGST", rate: 9, type: "SGST" },
    ],
  },
  {
    name: "Catering (18%)",
    isInclusive: false,
    rates: [
      { name: "CGST", rate: 9, type: "CGST" },
      { name: "SGST", rate: 9, type: "SGST" },
    ],
  },
  {
    name: "Nil / GST-exempt (0%)",
    isInclusive: false,
    rates: [
      { name: "CGST", rate: 0, type: "CGST" },
      { name: "SGST", rate: 0, type: "SGST" },
    ],
  },
  {
    name: "State Excise (alcohol)",
    isInclusive: false,
    rates: [{ name: "State Excise", rate: 0, type: "EXCISE" }],
  },
];

export const ALLOWED_TAX_RATE_TYPES = new Set([
  "CGST",
  "SGST",
  "IGST",
  "EXCISE",
]);
