export const runtime = "nodejs";

import { getCommentsProgress } from "@/lib/comments-progress";

export async function GET() {
  return Response.json(getCommentsProgress());
}
