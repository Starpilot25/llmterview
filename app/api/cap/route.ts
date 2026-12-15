import { apiViewer, jsonError } from "@/lib/server/auth";
import { capStatus, listOwnInterviews } from "@/lib/server/data";
import { isValidTimeZone } from "@/lib/time";

export async function GET(req: Request) {
  try {
    const v = await apiViewer();
    const tz = new URL(req.url).searchParams.get("tz");
    const zone = isValidTimeZone(tz) ? tz : "UTC";
    const list = await listOwnInterviews(v.uid);
    const c = capStatus(v, list, zone);
    return Response.json({ ...c, left: c.exempt ? null : c.left, role: v.role });
  } catch (e) {
    return jsonError(e);
  }
}
