import { z } from "zod";
import { domainList, optionalUrl } from "./common";

export const PLACEHOLDER = /\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g;

export const workflowSchema = z
  .object({
    name: z.string().trim().min(1, "Name the workflow").max(100),
    description: z.string().trim().max(500).default(""),
    promptTemplate: z.string().trim().min(10, "Describe the task in at least 10 characters").max(4000),
    startUrl: optionalUrl,
    allowedDomains: domainList.default([]),
    variables: z
      .array(
        z.object({
          name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Use lowercase letters, digits and underscores"),
          label: z.string().trim().min(1).max(80),
          defaultValue: z.string().max(500).default(""),
        }),
      )
      .max(10, "Use at most 10 variables")
      .default([]),
  })
  .superRefine((workflow, ctx) => {
    const declared = new Set(workflow.variables.map((v) => v.name));
    if (declared.size !== workflow.variables.length) {
      ctx.addIssue({ code: "custom", path: ["variables"], message: "Variable names must be unique" });
    }
    for (const [, name] of workflow.promptTemplate.matchAll(PLACEHOLDER)) {
      if (!declared.has(name)) {
        ctx.addIssue({ code: "custom", path: ["promptTemplate"], message: `{{${name}}} has no matching variable` });
      }
    }
  });

export const runWorkflowSchema = z.object({ variables: z.record(z.string(), z.string().trim().max(500)).default({}) });
