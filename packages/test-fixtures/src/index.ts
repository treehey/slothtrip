export const FIXTURE_PATHS = [
  "valid/minimal-1.1.0.json",
  "valid/qingyuan-3d2n-1.1.0.json",
  "migrations/minimal-1.0.0.json",
  "recoverable/missing-coordinate.json",
  "recoverable/missing-budget.yaml",
  "recoverable/unknown-crs.json",
  "recoverable/incomplete-transport.json",
  "confirm-required/duplicate-id.json",
  "confirm-required/invalid-reference.json",
  "confirm-required/candidate-link-mismatch.json",
  "confirm-required/overnight-ambiguous.json",
  "fatal/invalid-json.json",
  "fatal/invalid-yaml.yaml",
  "fatal/unsupported-version.json",
  "fatal/missing-trip.json",
  "round-trip/extensions.json",
  "round-trip/booking-protection.json"
] as const;
