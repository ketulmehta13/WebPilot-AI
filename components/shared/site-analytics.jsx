"use client";

import { Analytics } from "@vercel/analytics/next";

/** Reset and verification links carry their secret after the #, so only the page address is sent. */
const withoutSecrets = (event) => ({ ...event, url: event.url.split(/[?#]/)[0] });

export const SiteAnalytics = () => <Analytics beforeSend={withoutSecrets} />;
