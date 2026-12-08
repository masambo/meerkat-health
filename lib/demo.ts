"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

/** True only when the deployment allows demo and sample data (ALLOW_DEMO). */
export function useDemoAllowed() {
  return useQuery(api.auth.mode, {})?.demo === true;
}
