import { apiViewer, jsonError } from "@/lib/server/auth";
import { col } from "@/lib/server/firebase";
import { patchSettings, sanitizeSettings } from "@/lib/settings";

export async function GET() {
  try {
    const v = await apiViewer();
    return Response.json(sanitizeSettings(v.settings));
  } catch (e) {
    return jsonError(e);
  }
}

export async function POST(req: Request) {
  try {
    const v = await apiViewer();
    const body = await req.json().catch(() => ({}));
    const settings = patchSettings(v.settings, body);
    await col.accounts().doc(v.uid).update({ settings });
    return Response.json(settings);
  } catch (e) {
    return jsonError(e);
  }
}
