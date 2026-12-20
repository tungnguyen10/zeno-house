// Module ownership map for the modular-monolith boundary checker.
// Task 4 fills in every module; this file only declares `property` for now.

export const modules = {
  property: {
    entry: 'server/modules/property/index.ts',
    owns: [
      'server/modules/property/**',
      'server/services/buildings/**',
      'server/services/rooms/**',
      'server/repositories/buildings/**',
      'server/repositories/rooms/**'
    ],
    apiRoots: ['server/api/buildings/**', 'server/api/rooms/**']
  }
}

export const SHARED = [
  'server/utils/**',
  'server/plugins/**',
  'server/middleware/**',
  'server/types/**',
  'server/assets/**',
  'app/types/**',
  'app/utils/**'
]

export const ADAPTERS = ['server/api/**', 'server/routes/**']
