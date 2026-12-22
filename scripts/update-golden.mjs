// Records the golden drives again: npm run test:golden
// Do this only after an intended change to the physics and review the diff.
process.env.UPDATE_GOLDEN = "1";
await import("../tests/golden.test.ts");
