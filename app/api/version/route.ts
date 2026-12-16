import { apiViewer, jsonError } from "@/lib/server/auth";
import { versionInfo } from "@/lib/server/version";

export const dynamic = "force-dynamic";

// Team only: which commit the server is running. The Version page polls this to spot a new deploy.
export async function GET() {
  try {
    await apiViewer({ staff: true });
    return Response.json(versionInfo(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e);
  }
}
