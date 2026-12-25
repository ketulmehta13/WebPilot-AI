import { route } from "@/lib/route";
import { objectId } from "@/lib/validations/common";
import { getScreenshot } from "@/services/task.service";

export const GET = route(async ({ userId, params }) => {
  const { mime, bytes } = await getScreenshot(userId, objectId.parse(params.id), objectId.parse(params.screenshotId));
  return new Response(bytes, {
    headers: { "Content-Type": mime, "Cache-Control": "private, max-age=86400, immutable" },
  });
});
