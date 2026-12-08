/**
 * Demo and sample data are for local development and showcase deployments only.
 * A deployment serves them only when its ALLOW_DEMO environment variable is "true",
 * so a production deployment for real practices is locked down by default.
 */
export function demoAllowed() {
  return process.env.ALLOW_DEMO === "true";
}

export function assertDemoAllowed() {
  if (!demoAllowed()) throw new Error("Demo and sample data are switched off on this deployment.");
}
