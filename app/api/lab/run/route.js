// app/api/lab/run/route.js
// Called once an hour by .github/workflows/lab.yml with the secret in the x-lab-secret header. Runs one pass of the Lab.
import { runLab } from "../../../../lib/lab/run.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req) {
  const secret = process.env.LAB_SECRET;
  if (!secret || req.headers.get("x-lab-secret") !== secret) return Response.json({ error: "forbidden" }, { status: 403 });
  try {
    return Response.json(await runLab());
  } catch (e) {
    return Response.json({ error: String(e.message || e).slice(0, 200) }, { status: 500 });
  }
}
