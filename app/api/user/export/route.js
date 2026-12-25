import { route } from "@/lib/route";
import { exportStream } from "@/services/privacy.service";

export const maxDuration = 60;

export const GET = route(
  ({ user }) => new Response(exportStream(user), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="webpilot-data.json"',
      "Cache-Control": "no-store",
    },
  }),
  { rateLimit: { name: "export", limit: 5, windowSeconds: 3600 } },
);
