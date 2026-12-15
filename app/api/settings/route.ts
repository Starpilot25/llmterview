import { apiViewer, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { DEFAULT_SETTINGS, sanitizeSettings } from "@/lib/settings";

export async function GET() {
  try {
    const v = await apiViewer();
    return Response.json({ ...DEFAULT_SETTINGS, ...(v.settings ?? {}) });
  } catch (e) {
    return jsonError(e);
  }
}

export async function POST(req: Request) {
  try {
    const v = await apiViewer();
    const body = await req.json().catch(() => ({}));
    const settings = sanitizeSettings({ ...DEFAULT_SETTINGS, ...(v.settings ?? {}), ...(body ?? {}) });
    await col.accounts().doc(v.uid).update({ settings });
    return Response.json(settings);
  } catch (e) {
    return jsonError(e);
  }
}
