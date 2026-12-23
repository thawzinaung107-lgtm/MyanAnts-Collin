/**
 * MyanAnts Prepaid Package Catalog
 *
 * Canonical list of all package tiers (CLAUDE.md §2.3).
 * These are static constants — not stored in the DB services table.
 * The `package_name` field matches the customer_packages.package_name column.
 * The `service_type` is a catalog-level identifier that maps to tier+duration.
 *
 * Savings = discount vs single-booking rate per session.
 */

export const PACKAGE_CATALOG = [
  {
    id: 'std-3hr-10',
    package_name: 'Standard 3hr x 10',
    service_type: 'standard_3hr',
    sessions: 10,
    price: 420_000,
    per_visit: 42_000,
    validity_months: 4,
    savings_percent: 7,
  },
  {
    id: 'std-3hr-30',
    package_name: 'Standard 3hr x 30',
    service_type: 'standard_3hr',
    sessions: 30,
    price: 1_140_000,
    per_visit: 38_000,
    validity_months: 12,
    savings_percent: 16,
  },
  {
    id: 'vip-3hr-10',
    package_name: 'VIP 3hr x 10',
    service_type: 'vip_3hr',
    sessions: 10,
    price: 600_000,
    per_visit: 60_000,
    validity_months: 4,
    savings_percent: 8,
  },
  {
    id: 'vip-3hr-30',
    package_name: 'VIP 3hr x 30',
    service_type: 'vip_3hr',
    sessions: 30,
    price: 1_650_000,
    per_visit: 55_000,
    validity_months: 12,
    savings_percent: 15,
  },
  {
    id: 'allday-std-10',
    package_name: 'All-Day Standard x 10',
    service_type: 'standard_8hr',
    sessions: 10,
    price: 950_000,
    per_visit: 95_000,
    validity_months: 6,
    savings_percent: 5,
  },
  {
    id: 'allday-vip-10',
    package_name: 'All-Day VIP x 10',
    service_type: 'vip_8hr',
    sessions: 10,
    price: 1_300_000,
    per_visit: 130_000,
    validity_months: 6,
    savings_percent: 7,
  },
] as const

export type PackageCatalogItem = (typeof PACKAGE_CATALOG)[number]
export type PackageCatalogId = PackageCatalogItem['id']

/** Look up a catalog item by its stable id (e.g. 'vip-3hr-10'). */
export function getPackageById(id: string): PackageCatalogItem | undefined {
  return PACKAGE_CATALOG.find((p) => p.id === id)
}

/** Look up a catalog item by package_name (matches customer_packages.package_name). */
export function getPackageByName(name: string): PackageCatalogItem | undefined {
  return PACKAGE_CATALOG.find((p) => p.package_name === name)
}

/**
 * Flat cancellation fee per business rule (Apr 2026).
 */
export const CANCEL_FEE = 20_000

// Legacy alias for transition — remove after full sweep.
export const CANCEL_FEES = {
  standard: CANCEL_FEE,
  vip: CANCEL_FEE,
} as const
