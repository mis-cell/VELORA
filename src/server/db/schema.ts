/**
 * Disabled in native PostgreSQL architecture (tables pre-created in 'velora').
 * Schema creation/modification from application code is permanently disabled.
 */
export function initializeSchema(): void {
  // No-op: PostgreSQL tables are pre-created in database 'velora'.
}
