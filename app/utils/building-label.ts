/** Plain-text building label for selects, where a badge cannot render. QA copies always say so. */
export function buildingOptionLabel(building: { name: string, isQa?: boolean | null }): string {
  return building.isQa && !building.name.includes('QA') ? `${building.name} · QA` : building.name
}
