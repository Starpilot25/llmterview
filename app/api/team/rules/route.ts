import { apiViewer, jsonError } from "@/lib/server/auth";
import { saveRules } from "@/lib/server/rules";
import { SPEC_RULES } from "@/lib/rules";

// Interview rules (Team and Instructor only). Applies to interviews started from now on.
export async function POST(req: Request) {
  try {
    const v = await apiViewer({ staff: true });
    const body = (await req.json().catch(() => ({}))) as { reset?: unknown; rules?: unknown };
    return Response.json(await saveRules(body.reset === true ? SPEC_RULES : body.rules, v.email));
  } catch (e) {
    return jsonError(e);
  }
}
