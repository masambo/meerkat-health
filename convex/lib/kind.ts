import { v } from "convex/values";

export const practiceKind = v.union(
  v.literal("clinic"),
  v.literal("pharmacy"),
  v.literal("dental"),
  v.literal("optometry"),
  v.literal("radiology"),
  v.literal("pathology"),
  v.literal("physio"),
  v.literal("specialist"),
  v.literal("hospital"),
  v.literal("other"),
);

export const diagnosisGroup = v.union(
  v.literal("dental"),
  v.literal("optometry"),
  v.literal("radiology"),
  v.literal("pathology"),
  v.literal("physio"),
  v.literal("specialist"),
);
