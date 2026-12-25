import { z } from "zod";

// Zod compiles schemas with eval where it can. The content security policy forbids that, and Firefox reports each try.
z.config({ jitless: true });

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;

/** Accepts "Example.com", "https://example.com/x" or "*.example.com"; stores "example.com". */
export const domain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/^https?:\/\//, "").replace(/^\*\./, "").replace(/[/?#:].*$/, ""))
  .refine((v) => HOSTNAME.test(v), "Enter a domain such as example.com");

export const domainList = z
  .array(domain)
  .max(50, "Use at most 50 domains")
  .transform((list) => [...new Set(list)]);

export const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    const url = URL.parse(v);
    return Boolean(url) && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  }, "Enter a full http(s) URL");

export const optionalUrl = z
  .union([z.literal("").transform(() => null), z.null(), httpUrl])
  .optional()
  .transform((v) => v ?? null);

export const objectId = z.string().regex(/^[a-f0-9]{24}$/, "Invalid id");

export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/** For text inputs: "a.com, b.com" becomes a validated list. */
export const domainsText = z
  .string()
  .transform((v) => v.split(/[\s,]+/).filter(Boolean))
  .pipe(domainList);
